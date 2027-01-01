import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { type TestContext } from 'node:test'
import {
  CHAT_MAX_LENGTH, type ClientMessage, type Identity, type RoomAction, type RoomView, type ServerMessage,
} from '../shared/protocol.ts'
import type { PackDetail, PackInput, PackList, WorkshopSettings } from '../shared/workshop.ts'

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

test('房间聊天 · 仅已入座玩家收发，使用真实座位且不改变房间版本', { timeout: 15000 }, async t => {
  const owner = { name: '房主', avatar: 0, token: crypto.randomUUID() }
  const connect = await createTable(t, owner)
  const host = await connect(owner)
  const [joined, guest] = await Promise.all([
    nextState(host.socket), connect({ name: '朋友', avatar: 1, token: crypto.randomUUID() }),
  ])
  const visitor = new WebSocket(host.socket.url)
  t.after(() => visitor.close())
  await once(visitor, 'open', { signal: AbortSignal.timeout(8000) })

  const received = nextMessage(host.socket)
  const first = nextMessage(visitor)
  for (const text of ['  ', 123, '字'.repeat(CHAT_MAX_LENGTH + 1)]) {
    const reply = nextMessage(guest.socket)
    guest.socket.send(JSON.stringify({ type: 'chat', text }))
    assert.equal((await reply).type, 'chatError')
  }
  const echo = nextMessage(guest.socket)
  guest.socket.send(JSON.stringify({ type: 'chat', text: '  你好！ ', sender: joined.players[0] }))
  const sender = { id: guest.room.me, name: guest.identity.name, avatar: guest.identity.avatar }
  for (const message of await Promise.all([received, echo])) {
    assert.deepEqual(message, { type: 'chat', text: '你好！', sender })
  }

  // 未入座的连接收到的第一条消息应是入座提示，不能收到刚才的聊天。
  visitor.send(JSON.stringify({ type: 'chat', text: '有人吗？' }))
  assert.equal((await first).type, 'error')
  const update = nextState(host.socket)
  guest.socket.send(JSON.stringify({ type: 'leave', version: joined.version }))
  assert.equal((await update).version, joined.version + 1)
})

test('房间语音 · 仅当前语音连接可定向通信，重新加入前的信令失效', { timeout: 20000 }, async t => {
  const players = [0, 1, 2].map(avatar => ({ name: '玩家' + avatar, avatar, token: crypto.randomUUID() }))
  const connect = await createTable(t, players[0])
  const host = await connect(players[0])
  const [, guest] = await Promise.all([nextState(host.socket), connect(players[1])])
  const [, , observer] = await Promise.all([nextState(host.socket), nextState(guest.socket), connect(players[2])])
  assert.equal(observer.room.voice, 'room')

  async function roster(socket: WebSocket) {
    const message = await nextMessage(socket)
    assert.equal(message.type, 'voice')
    assert.equal(message.action, 'peers')
    return message
  }

  const first = nextMessage(observer.socket)
  const join = JSON.stringify({ type: 'voice', action: 'join', mode: 'room' } satisfies ClientMessage)
  const wrongMode = nextMessage(host.socket)
  host.socket.send(JSON.stringify({ type: 'voice', action: 'join', mode: 'team' } satisfies ClientMessage))
  assert.partialDeepStrictEqual(await wrongMode, { type: 'voice', action: 'error' })
  const initial = roster(host.socket)
  host.socket.send(join)
  const { self } = await initial
  async function joinGuest() {
    const updates = Promise.all([roster(host.socket), roster(guest.socket)])
    guest.socket.send(join)
    const [hostList, guestList] = await updates
    assert.deepEqual(hostList.peers, [{ id: guest.room.me, session: guestList.self }])
    assert.deepEqual(guestList.peers, [{ id: host.room.me, session: self }])
    return guestList.self
  }

  const previous = await joinGuest()
  const left = roster(host.socket)
  guest.socket.send(JSON.stringify({ type: 'voice', action: 'leave' } satisfies ClientMessage))
  assert.deepEqual((await left).peers, [])
  const current = await joinGuest()
  assert.notEqual(current, previous)

  const turn = { type: 'voice', action: 'turn', self, to: current } satisfies ClientMessage
  for (const socket of [observer.socket, host.socket]) {
    const reply = socket === observer.socket ? first : nextMessage(socket)
    socket.send(JSON.stringify(turn))
    assert.deepEqual(await reply, { ...turn, iceServers: null, ttl: 0 })
  }

  // 未加入语音的座位收不到名单，也不能向语音成员发信令。
  const guestUpdate = roster(guest.socket)
  const request = { type: 'voice', action: 'signal', to: current, signal: { type: 'offer', sdp: 'v=0' } } satisfies ClientMessage
  const denied = nextMessage(observer.socket)
  observer.socket.send(JSON.stringify(request))
  assert.partialDeepStrictEqual(await denied, { type: 'voice', action: 'error' })
  const rejected = nextMessage(host.socket)
  host.socket.send(JSON.stringify({ ...request, to: previous }))
  assert.partialDeepStrictEqual(await rejected, { type: 'voice', action: 'error' })

  // 第三人加入后，接下来的第一条消息应是朋友离座的房间状态。
  const joined = Promise.all([roster(host.socket), guestUpdate, roster(observer.socket)])
  observer.socket.send(join)
  await joined
  const received = nextMessage(guest.socket)
  const update = nextState(observer.socket)
  const signal = { type: 'offer', sdp: 'v=0\r\n' + 'a=sendrecv\r\n'.repeat(200) }
  host.socket.send(JSON.stringify({ ...request, from: current, signal }))
  assert.deepEqual(await received, { type: 'voice', action: 'signal', from: self, signal })
  guest.socket.send(JSON.stringify({ type: 'leave', version: observer.room.version }))
  assert.equal((await update).version, observer.room.version + 1)
})

const workshop = `${origin}/api/workshop`

// Never follow redirects with credentials. Keep failures independent of headers and response bodies.
async function request<T>(path: string, init: RequestInit = {}, expected = 200): Promise<T> {
  const url = new URL(workshop + path)
  url.searchParams.set('gameId', 'headwords')
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) })
  assert.equal(response.status, expected, `${init.method ?? 'GET'} ${path} 返回 HTTP ${response.status}`)
  return await response.json() as T
}

async function chooseWorkshopPack(
  t: TestContext,
  select: (pack: PackDetail) => Promise<void>,
  unavailable?: (id: string) => Promise<void>,
): Promise<PackDetail | undefined> {
  const policy = await request<WorkshopSettings>('/settings')
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname)
  const token = process.env.TEST_WORKSHOP_ADMIN_TOKEN
  const usePublic = async () => {
    const { items } = await request<PackList>('/packs?limit=1')
    if (!items.length) {
      t.skip(local && policy.accepting
        ? '工坊暂无公开词包，请设置 TEST_WORKSHOP_ADMIN_TOKEN 批准临时词包，或先发布一个词包'
        : '工坊暂无公开词包，请先发布一个词包')
      return
    }
    const pack = await request<PackDetail>('/packs/' + items[0].id)
    await select(pack)
    return pack
  }
  // 远程和暂停投稿的工坊只读。三人局不检查审核流程，无权批准时直接使用公开词包。
  if (!local || !policy.accepting || (!unavailable && !policy.autoApprove && !token)) return usePublic()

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
      await unavailable?.(current.id)
      if (!token) {
        t.diagnostic('手审模式，已验证待审词包不可用，改用工坊公开词包')
        return await usePublic()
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
    if (!unavailable) return release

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
    await unavailable?.(current.id)
  }
}

test('双人联机 · 私密发词、重连保留选项、轮换、点选猜词、结算与工坊词包重开', { timeout: 45000 }, async t => {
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

  async function play(actor: typeof host, action: RoomAction<'headwords'>) {
    const version = actor.room.version
    const updates = peers.map(peer => nextState(peer.socket))
    actor.socket.send(JSON.stringify({ ...action, version } satisfies ClientMessage))
    const rooms = await Promise.all(updates)
    for (const [index, room] of rooms.entries()) {
      assert.equal(room.me, peers[index].room.me)
      assert.equal(room.version, rooms[0].version)
      assert.ok(room.version > version)
      assert.equal(room.turn, rooms[0].turn)
      assert.deepEqual(room.choices, rooms[0].choices)
      assert.deepEqual(room.lastGuess, rooms[0].lastGuess)
      assert.deepEqual(room.solved, rooms[0].solved)
      peers[index].room = room
    }
  }

  async function denied(actor: typeof host, action: RoomAction<'headwords'>, reason: RegExp) {
    const update = nextMessage(actor.socket)
    actor.socket.send(JSON.stringify({ ...action, version: actor.room.version } satisfies ClientMessage))
    const message = await update
    assert.equal(message.type, 'error')
    assert.ok(!message.fatal)
    assert.match(message.message, reason)
  }

  assert.equal(joined.pack, null)
  await denied(host, { type: 'start' }, /词包/)
  const pack = await chooseWorkshopPack(t, async ({ id, title, author, count }) => {
    await denied(guest, { type: 'pack', id }, /房主/)
    await play(host, { type: 'pack', id })
    for (const peer of peers) {
      assert.deepEqual(peer.room.pack, { id, title, author, count })
      assert.deepEqual(peer.room.choices, [])
    }
  }, id => denied(host, { type: 'pack', id }, /不存在|已删除|下架|未发布/))
  if (!pack) return

  // 临时词包删除后，房间仍可用已选版本开局和重开。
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
    assert.equal(peer.room.words[peer.room.me], undefined)
    assert.deepEqual(peer.room.choices, pack.words)
    assert.ok(peer.room.choices.includes(hiddenWord))
  }

  const choices = first.room.choices
  const firstId = first.room.me
  const offline = nextState(second.socket)
  first.socket.close()
  second.room = await offline
  assert.equal(second.room.players.find(p => p.id === firstId)?.online, false)
  const [online, rejoined] = await Promise.all([nextState(second.socket), connect(first.identity)])
  second.room = online
  Object.assign(first, rejoined)
  assert.equal(first.room.me, firstId)
  assert.deepEqual(first.room.choices, choices)
  assert.equal(first.room.turn, firstId)
  assert.equal(first.room.words[firstId], undefined)
  assert.equal(second.room.words[firstId], firstWord)
  assert.ok(online.players.every(p => p.online))

  await play(first, { type: 'guess', index: choices.indexOf(secondWord) })
  assert.deepEqual(second.room.lastGuess, { id: 1, playerId: firstId, correct: false })
  assert.equal(second.room.turn, second.room.me)
  await play(second, { type: 'guess', index: choices.indexOf(secondWord) })
  assert.deepEqual(first.room.solved, [second.room.me])
  assert.equal(first.room.turn, firstId)
  assert.equal(first.room.words[firstId], undefined)
  await play(first, { type: 'guess', index: choices.indexOf(firstWord) })
  for (const peer of peers) {
    assert.equal(peer.room.phase, 'finished')
    assert.equal(peer.room.words[firstId], firstWord)
    assert.equal(peer.room.words[second.room.me], secondWord)
    assert.deepEqual(peer.room.solved, [second.room.me, firstId])
  }

  await play(host, { type: 'reset' })
  assert.equal(guest.room.phase, 'waiting')
  assert.deepEqual(guest.room.solved, [second.room.me, firstId])
  assert.equal(guest.room.lastGuess, null)

  await play(host, { type: 'start' })
  await denied(host, { type: 'pack', id: pack.id }, /等待室/)
  for (const peer of peers) {
    assert.equal(peer.room.phase, 'playing')
    assert.equal(peer.room.pack?.id, pack.id)
    assert.deepEqual(peer.room.choices, pack.words)
    assert.equal(peer.room.words[peer.room.me], undefined)
    assert.equal(Object.keys(peer.room.words).length, 1)
    assert.ok(pack.words.includes(Object.values(peer.room.words)[0]))
    assert.equal(peer.room.lastGuess, null)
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
  async function play(actor: typeof first, action: RoomAction<'headwords'>) {
    const update = nextState(observer.socket)
    actor.socket.send(JSON.stringify({ ...action, version: observer.room.version } satisfies ClientMessage))
    observer.room = await update
  }

  const pack = await chooseWorkshopPack(t, ({ id }) => play(first, { type: 'pack', id }))
  if (!pack) return
  await play(first, { type: 'start' })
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
