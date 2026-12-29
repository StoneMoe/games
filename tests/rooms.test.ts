import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { ClientMessage, Identity, RoomView, ServerMessage } from '../shared/protocol.ts'
import type { GameAction } from '../shared/games/headwords.ts'
import type { PackDetail, PackInput, WorkshopSettings } from '../shared/workshop.ts'

const origin = new URL(process.env.ROOMS_URL || 'http://127.0.0.1:8787').origin

test('未指定游戏或选择单机水中套圈时不分配联机房间', async () => {
  for (const gameId of [undefined, 'waterfever']) {
    const response = await fetch(origin + '/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ gameId, name: '玩家', avatar: 0, token: crypto.randomUUID() }),
      signal: AbortSignal.timeout(8000),
    })
    assert.equal(response.status, 400)
    assert.equal((await response.json()).code, undefined)
  }
})

// Register the listeners before sending each action, including actions on the other socket.
function nextMessage(socket: WebSocket, timeoutMs = 8000): Promise<ServerMessage> {
  return new Promise((resolve, reject) => {
    const controller = new AbortController()
    const { signal } = controller
    const timeout = setTimeout(() => fail('等待房间状态超时'), timeoutMs)
    function finish() {
      clearTimeout(timeout)
      controller.abort()
    }
    function fail(reason: string) {
      finish()
      reject(new Error(reason))
    }
    socket.addEventListener('close', event => fail(`连接断开 ${event.code} ${event.reason}`), { signal })
    socket.addEventListener('error', () => fail('连接失败'), { signal })
    socket.addEventListener('message', event => {
      finish()
      try {
        resolve(JSON.parse(String(event.data)))
      } catch (error) {
        reject(error)
      }
    }, { signal })
  })
}

async function nextState(socket: WebSocket, timeoutMs?: number): Promise<RoomView<'headwords'>> {
  const message = await nextMessage(socket, timeoutMs)
  if (message.type !== 'state' || message.room.gameId !== 'headwords') throw new Error(JSON.stringify(message))
  return message.room
}

async function createTable(t: TestContext, owner: Identity) {
  const response = await fetch(`${origin}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ ...owner, gameId: 'headwords' }),
    signal: AbortSignal.timeout(8000),
  })
  const payload = await response.text()
  assert.ok(response.ok, payload)
  const { code } = JSON.parse(payload)
  assert.match(code, /^\d{6}$/)

  return async function connect(identity: Identity) {
    const socket = new WebSocket(`${origin.replace(/^http/, 'ws')}/api/rooms/${code}/ws`)
    t.after(() => socket.close())
    socket.onopen = () => socket.send(JSON.stringify({ type: 'join', ...identity } satisfies ClientMessage))
    const room = await nextState(socket)
    assert.equal(room.code, code)
    return { socket, room, identity }
  }
}

const workshop = `${origin}/api/workshop`

// Never follow redirects with credentials. Keep failures independent of headers and response bodies.
async function request<T>(path: string, init: RequestInit = {}, expected = 200): Promise<T> {
  const url = new URL(workshop + path)
  url.searchParams.set('gameId', 'headwords')
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) })
  assert.equal(response.status, expected, `${init.method ?? 'GET'} ${path} 返回 HTTP ${response.status}`)
  return await response.json() as T
}

async function builtInPack(): Promise<PackDetail> {
  // A site may have taken an individual seed pack down.
  for (const index of [1, 2, 3]) {
    const id = '00000000-0000-4000-8000-00000000000' + index
    const response = await fetch(`${workshop}/packs/${id}?gameId=headwords`, { signal: AbortSignal.timeout(8000) })
    if (response.status === 404) continue
    assert.equal(response.status, 200)
    return await response.json() as PackDetail
  }
  throw new Error('没有可用于联机测试的内置公开词包')
}

async function chooseWorkshopPack(
  t: TestContext,
  select: (pack: PackDetail) => Promise<void>,
  unavailable: (id: string) => Promise<void>,
): Promise<PackDetail> {
  const policy = await request<WorkshopSettings>('/settings')
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname)
  const useBuiltIn = async () => {
    const pack = await builtInPack()
    await select(pack)
    return pack
  }
  // Remote and paused workshops are read-only to the test. Never change moderation policy.
  if (!local || !policy.accepting) {
    t.diagnostic('远程或暂停投稿模式，使用内置公开词包')
    return useBuiltIn()
  }

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${crypto.randomUUID()}` }
  const draft: PackInput = {
    gameId: 'headwords', kind: 'word-pack', author: '联机测试', title: '临时词包', description: '',
    words: ['纽扣', '风铃', '烛台', '渔网', '靠垫', '花瓶', '帐篷', '露珠'],
  }
  let current = await request<PackDetail>('/packs', { method: 'POST', headers, body: JSON.stringify(draft) }, 201)
  const path = '/packs/' + current.id
  try {
    assert.equal(current.status, policy.autoApprove ? 'published' : 'pending')
    if (current.status === 'pending') {
      await request(path, {}, 404)
      await unavailable(current.id)
      const token = process.env.TEST_WORKSHOP_ADMIN_TOKEN
      if (!token) {
        t.diagnostic('手审模式，已验证待审词包不可用，改用内置公开词包')
        return await useBuiltIn()
      }
      if (!/^[!-~]{32,}$/.test(token)) throw new Error('本地测试管理口令格式无效')
      current = await request<PackDetail>('/admin' + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Workshop-Admin': token },
        body: JSON.stringify({ action: 'approve', revision: current.revision }),
      })
      assert.equal(current.status, 'published')
    }
    const release = await request<PackDetail>(path)
    assert.deepEqual(release.words, draft.words)
    await select(release)

    // Use completely different words to catch accidental reads of a newer or unapproved revision.
    const update = { ...draft, title: '临时修订', revision: current.revision, words: draft.words.map(w => '新' + w) }
    current = await request<PackDetail>(path, { method: 'PUT', headers, body: JSON.stringify(update) })
    const visible = await request<PackDetail>(path)
    if (policy.autoApprove) {
      assert.equal(current.status, 'published')
      assert.deepEqual(visible.words, update.words)
      t.diagnostic('自动发布模式，已选词包保持修订前的快照')
    } else {
      assert.equal(current.status, 'pending')
      assert.deepEqual(visible, release)
      await select(release)
      t.diagnostic('手审模式，房间重新选择词包时仍取上个已发布版本')
    }
    return release
  } finally {
    await request(`${path}?revision=${current.revision}`, { method: 'DELETE', headers })
    await unavailable(current.id)
  }
}

test('双人联机 · 私密发词、提问时重连、轮换、猜词、结算与工坊词包重开', { timeout: 45000 }, async t => {
  const owner = { name: '玩家甲', avatar: 0, token: crypto.randomUUID() }
  const friend = { name: '玩家乙', avatar: 1, token: crypto.randomUUID() }
  const connect = await createTable(t, owner)
  const host = await connect(owner)
  assert.equal(host.room.me, host.room.host)
  const [joined, guest] = await Promise.all([nextState(host.socket), connect(friend)])
  host.room = joined
  assert.equal(joined.phase, 'waiting')
  assert.equal(joined.players.length, 2)
  assert.notEqual(host.room.me, guest.room.me)
  const peers = [host, guest]

  async function play(actor: typeof host, action: GameAction | { type: 'pack'; id: string }) {
    const version = actor.room.version
    const updates = peers.map(peer => nextState(peer.socket))
    actor.socket.send(JSON.stringify({ ...action, version } satisfies ClientMessage))
    const rooms = await Promise.all(updates)
    for (const [index, room] of rooms.entries()) {
      assert.equal(room.me, peers[index].room.me)
      assert.equal(room.version, rooms[0].version)
      assert.ok(room.version > version)
      assert.equal(room.turn, rooms[0].turn)
      assert.deepEqual(room.pending, rooms[0].pending)
      assert.deepEqual(room.history, rooms[0].history)
      peers[index].room = room
    }
  }

  await play(host, { type: 'deck', deck: 'animals' })
  assert.equal(guest.room.deck, 'animals')
  await play(host, { type: 'start' })
  const [first, second] = host.room.turn === host.room.me ? [host, guest] : [guest, host]
  assert.equal(first.room.turn, first.room.me)
  const firstWord = second.room.words[first.room.me]
  const secondWord = first.room.words[second.room.me]
  assert.ok(firstWord && secondWord)
  assert.notEqual(firstWord, secondWord)
  for (const [peer, hiddenWord] of [[first, firstWord], [second, secondWord]] as const) {
    assert.equal(peer.room.phase, 'playing')
    assert.equal(Object.keys(peer.room.words).length, 1)
    // A visible word may contain the hidden one, e.g. 猫头鹰 and 猫.
    assert.equal(JSON.stringify(peer.room).includes(JSON.stringify(hiddenWord)), false)
  }

  const question = '我生活在陆地上吗？'
  await play(first, { type: 'ask', text: question })
  assert.equal(second.room.pending?.text, question)
  const firstId = first.room.me
  const offline = nextState(second.socket)
  first.socket.close()
  second.room = await offline
  assert.equal(second.room.players.find(p => p.id === firstId)?.online, false)
  const [online, rejoined] = await Promise.all([nextState(second.socket), connect(first.identity)])
  second.room = online
  Object.assign(first, rejoined)
  assert.equal(first.room.me, firstId)
  assert.equal(first.room.pending?.text, question)
  assert.equal(first.room.turn, firstId)
  assert.equal(first.room.words[firstId], undefined)
  assert.equal(second.room.words[firstId], firstWord)
  assert.ok(online.players.every(p => p.online))

  await play(second, { type: 'answer', answer: 'yes' })
  assert.equal(first.room.pending, null)
  assert.equal(first.room.history.at(-1)?.result, 'yes')
  assert.equal(first.room.turn, firstId)
  await play(first, { type: 'guess', text: '这不是词库里的词' })
  assert.equal(second.room.history.at(-1)?.result, 'wrong')
  assert.equal(second.room.turn, second.room.me)
  await play(second, { type: 'guess', text: secondWord })
  assert.deepEqual(first.room.solved, [second.room.me])
  assert.equal(first.room.turn, firstId)
  assert.equal(first.room.words[firstId], undefined)
  await play(first, { type: 'guess', text: firstWord })
  for (const peer of peers) {
    assert.equal(peer.room.phase, 'finished')
    assert.equal(peer.room.words[firstId], firstWord)
    assert.equal(peer.room.words[second.room.me], secondWord)
    assert.deepEqual(peer.room.solved, [second.room.me, firstId])
  }

  await play(host, { type: 'reset' })
  assert.equal(guest.room.phase, 'waiting')

  async function denied(actor: typeof host, id: string, reason: RegExp) {
    const update = nextMessage(actor.socket)
    actor.socket.send(JSON.stringify({ type: 'pack', id, version: actor.room.version } satisfies ClientMessage))
    const message = await update
    assert.equal(message.type, 'error')
    assert.ok(!message.fatal)
    assert.match(message.message, reason)
  }

  const pack = await chooseWorkshopPack(t, async ({ id, title, author, count }) => {
    await denied(guest, id, /房主/)
    await play(host, { type: 'pack', id })
    for (const peer of peers) {
      assert.deepEqual(peer.room.pack, { id, title, author, count })
      assert.equal('packWords' in peer.room, false)
    }
  }, id => denied(host, id, /不存在|已删除|下架|未发布/))

  // The room owns its snapshot even after the temporary listing is deleted.
  await play(host, { type: 'start' })
  await denied(host, pack.id, /等待室/)
  for (const peer of peers) {
    assert.equal(peer.room.phase, 'playing')
    assert.equal(peer.room.pack?.id, pack.id)
    assert.equal(peer.room.words[peer.room.me], undefined)
    assert.equal(Object.keys(peer.room.words).length, 1)
    assert.ok(pack.words.includes(Object.values(peer.room.words)[0]))
    assert.deepEqual(peer.room.history, [])
    assert.deepEqual(peer.room.solved, [])
  }
  await play(host, { type: 'end' })
  assert.equal(guest.room.phase, 'finished')
})

test('三人联机 · 重连与房主交接，剩一人回等待室', { timeout: 60000 }, async t => {
  const players = [0, 1, 2].map(avatar => ({ name: '玩家' + avatar, avatar, token: crypto.randomUUID() }))
  const connect = await createTable(t, players[0])
  const first = await connect(players[0])
  const second = await connect(players[1])
  const observer = await connect(players[2])
  const waitForGrace = process.env.TEST_GRACE === '1'

  // The third seat stays online throughout, so it sees every transition.
  async function play(actor: typeof first, action: GameAction | { type: 'leave' }) {
    const update = nextState(observer.socket)
    actor.socket.send(JSON.stringify({ ...action, version: observer.room.version } satisfies ClientMessage))
    observer.room = await update
  }

  await play(first, { type: 'start' })
  await play(first, { type: 'ask', text: '我会飞吗？' })
  const word = observer.room.words[first.room.me]
  const offline = nextState(observer.socket)
  first.socket.close()
  observer.room = await offline
  assert.equal(observer.room.players[0].online, false)
  assert.equal(observer.room.host, first.room.me)
  if (waitForGrace) {
    observer.room = await nextState(observer.socket, 45000)
    assert.equal(observer.room.host, second.room.me)
    assert.equal(observer.room.turn, second.room.me)
    assert.equal(observer.room.pending, null)
  }
  const [online, back] = await Promise.all([nextState(observer.socket), connect(first.identity)])
  observer.room = online
  assert.equal(back.room.me, first.room.me)
  assert.equal(back.room.words[first.room.me], undefined)
  assert.equal(online.words[first.room.me], word)
  const [host, successor] = waitForGrace ? [second, back] : [back, second]
  assert.equal(back.room.host, host.room.me)
  assert.equal(back.room.turn, host.room.me)
  await play(host, { type: 'leave' })
  assert.equal(observer.room.host, successor.room.me)
  assert.equal(observer.room.phase, 'playing')
  await play(successor, { type: 'leave' })
  assert.equal(observer.room.phase, 'waiting')
  assert.equal(observer.room.host, observer.room.me)
})
