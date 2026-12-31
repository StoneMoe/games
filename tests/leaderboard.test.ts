import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { leaderboard, scorers } from '../server/leaderboard.ts'
import { catalog } from '../shared/catalog.ts'
import type { Leaderboard } from '../shared/leaderboard.ts'
import { database } from './db.ts'

function fixture(t: TestContext) {
  const { DB } = database(t)
  return function client(gameId: string) {
    const url = new URL('https://test.local/api/leaderboard')
    if (gameId) url.searchParams.set('gameId', gameId)
    return async (method: string, token?: string, body?: unknown, status = 200): Promise<Leaderboard> => {
      const headers = new Headers({ 'Content-Type': 'application/json' })
      if (token) headers.set('Authorization', 'Bearer ' + token)
      const request = new Request(url, { method, headers, body: JSON.stringify(body) })
      const response = await leaderboard(request, { DB })
      const text = await response.text()
      assert.equal(response.status, status, text)
      if (token) assert.ok(!text.includes(token))
      return JSON.parse(text)
    }
  }
}

function round(name: string, points: number) {
  return { name, avatar: 2, result: { elapsed: 90, catches: [{ at: 8, points }] } }
}

test('排行榜按凭据保留最好成绩，同分并列，撤下只影响本人', async t => {
  const api = fixture(t)('waterfever')
  const mine = crypto.randomUUID()
  const other = crypto.randomUUID()
  let now = Date.now()
  t.mock.method(Date, 'now', () => ++now)
  await api('POST', mine, round('小熊', 100))
  await api('POST', other, round('小熊', 150))
  await api('POST', mine, round('小猫', 150))
  await api('POST', crypto.randomUUID(), round('小狗', 100))
  await api('POST', other, round('小熊', 150))
  const board = await api('POST', mine, round('小猫', 100))
  assert.deepEqual(board.entries.map(e => [e.name, e.score, e.rank, e.mine]), [
    ['小熊', 150, 1, false], ['小猫', 150, 1, true], ['小狗', 100, 3, false],
  ])
  assert.deepEqual(board.me, board.entries[1])
  const publicBoard = await api('GET')
  assert.equal(publicBoard.me, null)
  assert.deepEqual(publicBoard.entries[0], { name: '小熊', avatar: 2, score: 150, rank: 1, mine: false })
  assert.ok(publicBoard.entries.every(e => !e.mine))
  const after = await api('DELETE', mine)
  assert.equal(after.me, null)
  assert.deepEqual(after.entries.map(e => [e.name, e.rank]), [['小熊', 1], ['小狗', 2]])
})

test('排行榜拒绝未开榜的游戏、无凭据写入和无效成绩', async t => {
  const client = fixture(t)
  const api = client('waterfever')
  const token = crypto.randomUUID()
  for (const id of ['', 'holdem']) await client(id)('GET', undefined, undefined, 400)
  await api('POST', undefined, round('小猫', 100), 401)
  await api('DELETE', undefined, undefined, 401)
  await api('POST', token, { name: '小猫', avatar: 2, score: 50000 }, 400)
  await api('POST', token, round('小猫', 50000), 400)
  await api('POST', token, round(' ', 100), 400)
  assert.deepEqual(await api('GET', token), { entries: [], me: null })
})

test('同一玩家在不同游戏独立上榜，计时榜用时越短越好，榜外也有个人名次', async t => {
  const client = fixture(t)
  const water = client('waterfever')
  const race = client('race')
  Object.assign(catalog, { race: { ...catalog.waterfever, leaderboard: { order: 'asc', unit: '秒' } } })
  Object.assign(scorers, { race: (seconds: number) => seconds })
  t.after(() => {
    Reflect.deleteProperty(scorers, 'race')
    Reflect.deleteProperty(catalog, 'race')
  })
  const mine = crypto.randomUUID()
  const time = (result: number) => ({ name: '小熊', avatar: 0, result })
  await water('POST', mine, round('小熊', 250))
  await race('POST', mine, time(55))
  for (let i = 1; i <= 50; i++) await race('POST', crypto.randomUUID(), time(i))
  const board = await race('GET', mine)
  assert.equal(board.entries.length, 50)
  assert.equal(board.entries[0].score, 1)
  assert.equal(board.me?.rank, 51)
  assert.equal((await race('POST', mine, time(2))).me?.rank, 2)
  assert.equal((await race('POST', mine, time(55))).me?.score, 2)
  await race('DELETE', mine)
  const saved = await water('GET', mine)
  assert.equal(saved.entries.length, 1)
  assert.equal(saved.me?.score, 250)
})
