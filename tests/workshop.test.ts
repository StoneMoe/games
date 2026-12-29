import assert from 'node:assert/strict'
import { timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import test, { type TestContext } from 'node:test'
import { URL } from 'node:url'
import { loadPack, workshop } from '../server/workshop.ts'
import { catalog } from '../shared/catalog.ts'
import type { PackDetail, PackInput, PackList, WorkshopSettings } from '../shared/workshop.ts'

// Cloudflare extends WebCrypto with the built-in constant-time comparison.
Object.assign(crypto.subtle, { timingSafeEqual })
const endpoint = 'https://test.local/api/workshop'
const draft: PackInput = {
  gameId: 'headwords', kind: 'word-pack', title: '花园侦探', author: '种花人', description: '春天的故事',
  words: ['百合', '满天星', '向日葵', '风信子', '蝴蝶兰', '樱花', '郁金香', '蒲公英'],
}

// Run the application SQL and migrations against a fresh SQLite database. Only D1's API is adapted.
function fixture(t: TestContext) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  for (const name of ['0001_workshop', '0002_collections']) {
    db.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'))
  }
  const DB = {
    prepare(sql: string) {
      const statement = db.prepare(sql)
      return {
        first: async () => statement.get() ?? null,
        bind(...values: SQLInputValue[]) {
          return {
            first: async () => statement.get(...values) ?? null,
            all: async () => ({ results: statement.all(...values) }),
          }
        },
      }
    },
    batch: (statements: { all: () => Promise<unknown> }[]) => Promise.all(statements.map(s => s.all())),
  } as unknown as Parameters<typeof loadPack>[0]

  const secret = crypto.randomUUID()
  const env: Parameters<typeof workshop>[1] = { DB, WORKSHOP_ADMIN_TOKEN: secret }
  async function request<T>(method: string, suffix: string, headers: Record<string, string>, body?: unknown, status = 200): Promise<T> {
    const request = new Request(endpoint + suffix, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const response = await workshop(request, env)
    const text = await response.text()
    assert.equal(response.status, status, text)
    if (status >= 400) assert.ok(JSON.parse(text).message)
    assert.ok(!text.includes('ownerHash') && !text.includes('owner_hash'))
    if (headers.Authorization) assert.ok(!text.includes(headers.Authorization.slice(7)))
    assert.ok(!text.includes(secret))
    return JSON.parse(text)
  }
  function client(gameId: string) {
    const scoped = (path: string) => path + (path.includes('?') ? '&' : '?') + 'gameId=' + gameId
    function api<T = PackDetail>(method: string, suffix: string, token?: string, body?: unknown, status = 200) {
      return request<T>(method, scoped('/packs' + suffix), token ? { Authorization: `Bearer ${token}` } : {}, body, status)
    }
    function admin<T = PackDetail>(method: string, suffix: string, body?: unknown, status = 200) {
      return request<T>(method, scoped('/admin' + suffix), { 'X-Workshop-Admin': secret }, body, status)
    }
    function policy(accepting: boolean, autoApprove: boolean) {
      return admin<WorkshopSettings>('PUT', '/settings', { accepting, autoApprove })
    }
    const settings = () => request<WorkshopSettings>('GET', scoped('/settings'), {})
    return { api, admin, policy, settings }
  }
  return { DB, db, request, secret, env, client, ...client(draft.gameId) }
}

// Supply a second word-pack game for one test without adding it to the real lobby.
function secondGame(t: TestContext) {
  const gameId = 'testwords'
  Object.assign(catalog, { [gameId]: { ...catalog.headwords, title: '测试猜词' } })
  t.after(() => { Reflect.deleteProperty(catalog, gameId) })
  return { ...draft, gameId }
}

test('工坊列表只显示摘要，三个预设包都能载入对局', async t => {
  const { DB, api } = fixture(t)
  const list = await api<PackList>('GET', '?kind=word-pack')
  assert.equal(list.total, 3)
  for (const item of list.items) {
    assert.equal(item.author, 'games')
    assert.equal(item.mine, false)
    assert.equal('words' in item, false)
    assert.equal('payload' in item, false)
    const pack = await loadPack(DB, item.id, item.gameId)
    assert.ok(pack)
    assert.equal(pack.words.length, item.count)
    assert.equal(new Set(pack.words).size, 24)
  }
  const page = await api<PackList>('GET', '?page=2&limit=1')
  assert.equal(page.total, 3)
  assert.deepEqual(page.items, [list.items[1]])
  const empty = await api<PackList>('GET', '?page=4&limit=1')
  assert.deepEqual(empty, { total: 3, items: [] })
})

test('不同游戏的收稿与自动批准设置相互独立，初始接收新作并手审', async t => {
  const { client, settings, admin, api, policy } = fixture(t)
  await policy(false, true)
  assert.deepEqual(await settings(), { accepting: false, autoApprove: true })
  assert.deepEqual(await admin('GET', '/settings'), { accepting: false, autoApprove: true })
  const owner = crypto.randomUUID()
  await api('POST', '', owner, draft, 403)

  const other = secondGame(t)
  const second = client(other.gameId)
  assert.deepEqual(await second.settings(), { accepting: true, autoApprove: false })
  const created = await second.api('POST', '', owner, other, 201)
  assert.equal(created.status, 'pending')
  assert.equal((await second.api('PUT', '/' + created.id, owner, { ...other, revision: 1 })).status, 'pending')
  await second.policy(false, true)
  await policy(true, false)
  assert.deepEqual(await second.settings(), { accepting: false, autoApprove: true })
  await second.api('POST', '', owner, other, 403)
  assert.equal((await second.api('PUT', '/' + created.id, owner, { ...other, revision: 2 })).status, 'published')
  assert.equal((await api('POST', '', owner, draft, 201)).status, 'pending')
})

test('公开版、我的作品、审核、修改删除和房间选包不能跨游戏分区', async t => {
  const { admin, api, DB, client } = fixture(t)
  const other = secondGame(t)
  const second = client(other.gameId)
  const owner = crypto.randomUUID()
  const { id } = await second.api('POST', '', owner, other, 201)
  const item = '/' + id
  assert.equal((await admin<PackList>('GET', '/packs?status=pending')).total, 0)
  assert.equal((await second.admin<PackList>('GET', '/packs?status=pending')).total, 1)
  await admin('GET', '/packs' + item, undefined, 404)
  await admin('POST', '/packs' + item, { action: 'approve', revision: 1 }, 404)
  await second.admin('POST', '/packs' + item, { action: 'approve', revision: 1 })
  assert.equal((await second.api('GET', item)).gameId, other.gameId)
  assert.equal((await api<PackList>('GET', '?q=花园')).total, 0)
  assert.equal((await second.api<PackList>('GET', '?q=花园')).total, 1)
  assert.equal((await api<PackList>('GET', '?mine=1', owner)).total, 0)
  assert.equal((await second.api<PackList>('GET', '?mine=1', owner)).total, 1)
  assert.equal(await loadPack(DB, id, 'headwords'), null)
  await api('GET', item, owner, undefined, 404)
  await api('GET', item + '?mine=1', owner, undefined, 404)
  await second.api('POST', '', owner, draft, 400)
  await second.api('PUT', item, owner, { ...draft, revision: 2 }, 400)
  await api('PUT', item, owner, { ...draft, revision: 2 }, 404)
  await api('DELETE', item + '?revision=2', owner, undefined, 404)
  await second.api('PUT', item, owner, { ...other, revision: 2, title: '新词包' })
  assert.equal((await second.admin('GET', '/packs' + item)).title, '新词包')
  assert.equal((await second.api('GET', item)).title, other.title)
  await second.admin('POST', '/packs' + item, { action: 'approve', revision: 2 }, 409)
  await second.api('DELETE', item + '?revision=3', owner)
  await second.api('GET', item, undefined, undefined, 404)
})

test('所有工坊入口拒绝缺失、不支持或重复的游戏标识', async t => {
  const { request, api, admin, secret } = fixture(t)
  const owner = crypto.randomUUID()
  const item = '/packs/' + (await api('POST', '', owner, draft, 201)).id
  const moderator = { 'X-Workshop-Admin': secret }
  const author = { Authorization: 'Bearer ' + owner }
  for (const query of ['', '?gameId=', '?gameId=waterfever', '?gameId=holdem', '?gameId=headwords&gameId=headwords']) {
    const next = query ? '&' : '?'
    await request('GET', '/settings' + query, {}, undefined, 400)
    await request('GET', '/admin/settings' + query, moderator, undefined, 400)
    await request('PUT', '/admin/settings' + query, moderator, { accepting: false, autoApprove: true }, 400)
    await request('GET', '/admin/packs' + query, moderator, undefined, 400)
    await request('GET', '/admin' + item + query, moderator, undefined, 400)
    await request('POST', '/admin' + item + query, moderator, { action: 'approve', revision: 1 }, 400)
    await request('GET', '/packs' + query, {}, undefined, 400)
    await request('GET', item + query, {}, undefined, 400)
    await request('GET', item + query + next + 'mine=1', author, undefined, 400)
    await request('POST', '/packs' + query, author, draft, 400)
    await request('PUT', item + query, author, { ...draft, revision: 1 }, 400)
    await request('DELETE', item + query + next + 'revision=1', author, undefined, 400)
  }
  assert.equal((await admin('GET', item)).status, 'pending')
})

test('免登录发布、作者筛选、公开详情与搜索', async t => {
  const { api, db, policy } = fixture(t)
  await policy(true, true)
  const owner = crypto.randomUUID()
  const created = await api('POST', '', owner, draft, 201)
  assert.equal(created.mine, true)
  assert.equal(created.count, draft.words.length)
  assert.equal(created.revision, 1)
  assert.deepEqual(created.words, draft.words)
  const stored = db.prepare('SELECT * FROM workshop_items WHERE id = ?').get(created.id)
  assert.ok(stored)
  assert.match(String(stored.owner_hash), /^[0-9a-f]{64}$/)
  assert.ok(!JSON.stringify(stored).includes(owner))

  const visible = await api('GET', '/' + created.id)
  const { status, reason, publishedRevision, ...publicFields } = created
  assert.equal(status, 'published')
  assert.equal(publishedRevision, created.revision)
  assert.equal(reason, '')
  assert.deepEqual(visible, { ...publicFields, mine: false })
  assert.equal((await api('GET', '/' + created.id, owner)).mine, true)
  const other = await api<PackList>('GET', '?mine=1', crypto.randomUUID())
  assert.deepEqual(other, { total: 0, items: [] })
  for (const query of ['mine=1', 'q=春天', 'q=花园', 'q=种花']) {
    const list = await api<PackList>('GET', '?' + query, owner)
    assert.equal(list.total, 1)
    assert.equal(list.items[0].id, created.id)
    assert.equal(list.items[0].mine, true)
  }
})

test('修改与删除只接受作者及当前版本，删除后不能再加载', async t => {
  const { DB, api, policy } = fixture(t)
  await policy(true, true)
  const owner = crypto.randomUUID()
  const other = crypto.randomUUID()
  const { id } = await api('POST', '', owner, draft, 201)
  const changes = { ...draft, title: '花园新篇', revision: 1 }
  const item = '/' + id
  await api('PUT', item, other, changes, 403)
  await api('DELETE', item + '?revision=1', other, undefined, 403)
  const saved = await api('PUT', item, owner, changes)
  assert.equal(saved.revision, 2)
  assert.equal(saved.title, changes.title)
  await api('PUT', item, owner, changes, 409)
  await api('DELETE', item + '?revision=1', owner, undefined, 409)
  assert.equal((await loadPack(DB, id, draft.gameId))?.title, changes.title)
  await api('DELETE', item + '?revision=2', owner)
  await api('GET', item, owner, undefined, 404)
  assert.equal(await loadPack(DB, id, draft.gameId), null)
})

test('工坊发布校验游戏、内容类型、作者与归一化后的词条', async t => {
  const { api } = fixture(t)
  const owner = crypto.randomUUID()
  await api('POST', '', undefined, draft, 401)
  for (const bad of [
    { gameId: 'unknown' }, { gameId: 'holdem' }, { kind: 'unknown' }, { author: ' ' },
    { words: draft.words.slice(0, 7) }, { words: [...draft.words, ' 向日葵 '] },
    { words: [...draft.words, 'FOO', 'ｆoo'] }, { words: [...draft.words, '甲'.repeat(17)] },
  ]) await api('POST', '', owner, { ...draft, ...bad }, 400)
  await api('GET', '?page=0', owner, undefined, 400)
  await api('GET', '?limit=500', owner, undefined, 400)
  const mine = await api<PackList>('GET', '?mine=1', owner)
  assert.equal(mine.total, 0)
})

test('管理接口只使用独立口令，未配置时关闭，错误限速不影响有效管理员', async t => {
  const { request, env, secret, admin } = fixture(t)
  const settings = '/admin/settings?gameId=headwords'
  let failures = 0
  env.ADMIN_LIMIT = { limit: async () => ({ success: ++failures < 3 }) }
  await request('GET', settings, {}, undefined, 401)
  await request('GET', settings, { Authorization: 'Bearer ' + secret }, undefined, 401)
  await request('GET', settings, { 'X-Workshop-Admin': crypto.randomUUID() }, undefined, 429)
  await request('GET', settings, { 'X-Workshop-Admin': secret, Origin: 'https://other.test' }, undefined, 403)
  await request('GET', '/packs?gameId=headwords', { 'X-Workshop-Admin': secret }, undefined, 400)
  await admin('GET', '/settings')
  assert.equal(failures, 3)
  env.WORKSHOP_ADMIN_TOKEN = undefined
  await admin('GET', '/settings', undefined, 503)
  env.WORKSHOP_ADMIN_TOKEN = 'short'
  await admin('GET', '/settings', undefined, 503)
})

test('投稿默认待审，只有作者与管理员可看，开关变化不追溯，关闭收稿仍可修改删除', async t => {
  const { settings, admin, api, policy, DB } = fixture(t)
  const owner = crypto.randomUUID()
  const defaults = { accepting: true, autoApprove: false }
  assert.deepEqual(await settings(), defaults)
  assert.deepEqual(await admin('GET', '/settings'), defaults)
  await admin('PUT', '/settings', { accepting: true }, 400)
  const pack = await api('POST', '', owner, { ...draft, status: 'published', publishedRevision: 1 }, 201)
  const item = '/' + pack.id
  assert.equal(pack.status, 'pending')
  assert.equal(pack.publishedRevision, null)
  assert.deepEqual(await api('GET', item + '?mine=1', owner), pack)
  assert.deepEqual((await api<PackList>('GET', '?mine=1', owner)).items.map(p => p.id), [pack.id])
  assert.equal(await loadPack(DB, pack.id, draft.gameId), null)
  await api('GET', item, owner, undefined, 404)
  await api('GET', item + '?mine=1', crypto.randomUUID(), undefined, 404)
  await api('GET', item + '?mine=1', undefined, undefined, 401)
  assert.equal((await api<PackList>('GET', '?q=花园')).total, 0)
  assert.deepEqual(await admin('GET', '/packs' + item), { ...pack, mine: false })
  const queue = await admin<PackList>('GET', '/packs?status=pending&limit=1&page=1&q=花园')
  assert.equal(queue.total, 1)
  assert.equal(queue.items[0].id, pack.id)
  assert.equal('words' in queue.items[0], false)
  assert.equal((await admin<PackList>('GET', '/packs?status=published')).total, 3)
  assert.equal((await admin<PackList>('GET', '/packs?status=all')).total, 4)
  await admin('GET', '/packs?status=oops', undefined, 400)
  assert.deepEqual(await policy(false, true), { accepting: false, autoApprove: true })
  await api('POST', '', owner, draft, 403)
  assert.equal((await api('GET', item + '?mine=1', owner)).status, 'pending')
  const edited = await api('PUT', item, owner, { ...draft, title: '新花园', revision: 1 })
  assert.equal(edited.status, 'published')
  await api('DELETE', item + '?revision=2', owner)
  assert.equal(await loadPack(DB, pack.id, draft.gameId), null)
})

test('已发布词包修改、重复送审及退回期间只公开旧版本，批准时原子替换', async t => {
  const { api, admin, DB } = fixture(t)
  const owner = crypto.randomUUID()
  const { id } = await api('POST', '', owner, draft, 201)
  const item = '/' + id
  const route = '/packs/' + id
  const first = await admin('POST', route, { action: 'approve', revision: 1 })
  assert.equal(first.status, 'published')
  assert.equal(first.revision, 2)
  assert.equal(first.publishedRevision, 2)
  const publicCopy = await api('GET', item)
  const changes = { ...draft, title: '温室风景', author: '新作者', words: [...draft.words, '水仙'] }
  const edited = await api('PUT', item, owner, { ...changes, revision: 2 })
  assert.equal(edited.status, 'pending')
  assert.equal(edited.publishedRevision, 2)
  assert.deepEqual(await api('GET', item), publicCopy)
  assert.deepEqual(await loadPack(DB, id, draft.gameId), publicCopy)
  assert.equal((await api<PackList>('GET', '?q=新作者')).total, 0)
  assert.equal((await api<PackList>('GET', '?q=花园')).items[0].count, draft.words.length)
  assert.equal((await admin('GET', route)).title, changes.title)
  await admin('POST', route, { action: 'approve', revision: 2 }, 409)
  const rejected = await admin('POST', route, { action: 'reject', reason: '请修改', revision: 3 })
  assert.equal(rejected.status, 'rejected')
  assert.equal(rejected.publishedRevision, 2)
  assert.equal((await api('GET', item + '?mine=1', owner)).reason, '请修改')
  assert.deepEqual(await loadPack(DB, id, draft.gameId), publicCopy)
  await api('PUT', item, owner, { ...changes, revision: 4 })
  assert.deepEqual(await api('GET', item), publicCopy)
  await admin('POST', route, { action: 'reject', revision: 5 })
  const approved = await admin('POST', route, { action: 'approve', revision: 6 })
  assert.equal(approved.publishedRevision, 7)
  assert.deepEqual((await loadPack(DB, id, draft.gameId))?.words, changes.words)
  assert.equal((await api<PackList>('GET', '?q=新作者')).total, 1)
})

test('下架撤走在审旧版，后续修改始终手审，管理员可重新上架', async t => {
  const { api, admin, DB, policy } = fixture(t)
  const owner = crypto.randomUUID()
  const { id } = await api('POST', '', owner, draft, 201)
  const route = '/packs/' + id
  await admin('POST', route, { action: 'hide', revision: 1 }, 409)
  await admin('POST', route, { action: 'approve', revision: 1 })
  await api('PUT', '/' + id, owner, { ...draft, revision: 2 })
  await admin('POST', route, { action: 'hide', revision: 3, reason: '字'.repeat(121) }, 400)
  const hidden = await admin('POST', route, { action: 'hide', revision: 3, reason: '暂时下架' })
  assert.equal(hidden.status, 'hidden')
  assert.equal(hidden.manualOnly, true)
  assert.equal(hidden.publishedRevision, null)
  assert.equal(await loadPack(DB, id, draft.gameId), null)
  await policy(true, true)
  for (const revision of [4, 5]) {
    const updated = await api('PUT', '/' + id, owner, { ...draft, revision })
    assert.equal(updated.status, 'pending')
    assert.equal(updated.manualOnly, true)
    assert.equal(await loadPack(DB, id, draft.gameId), null)
  }
  await admin('POST', route, { action: 'approve', revision: 6 })
  await admin('POST', route, { action: 'hide', revision: 7 })
  await api('GET', '/' + id, undefined, undefined, 404)
  const live = await admin('POST', route, { action: 'approve', revision: 8 })
  assert.equal(live.status, 'published')
  assert.equal(live.manualOnly, undefined)
  assert.equal((await loadPack(DB, id, draft.gameId))?.revision, 9)
})
