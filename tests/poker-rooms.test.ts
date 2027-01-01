import assert from 'node:assert/strict'
import test from 'node:test'
import { BIG_BLIND, BUY_IN, SMALL_BLIND, type GameAction } from '../shared/games/holdem.ts'
import type { ClientMessage, Identity, RoomView, ServerMessage } from '../shared/protocol.ts'

const origin = new URL(process.env.ROOMS_URL || 'http://127.0.0.1:8787').origin
type View = RoomView<'holdem'>
type Peer = { identity: Identity; socket: WebSocket; view: View }

function update(socket: WebSocket, countdown = 0) {
  return new Promise<View>((resolve, reject) => {
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(() => fail('等待牌桌消息超时'), countdown + 8000)
    function clear() {
      controller.abort()
      clearTimeout(timer)
    }
    function fail(message: string) {
      clear()
      reject(new Error(message))
    }
    socket.addEventListener('error', () => fail('未能连接牌桌'), { signal })
    socket.addEventListener('close', e => fail('牌桌连接断开 ' + e.code), { signal })
    socket.addEventListener('message', e => {
      clear()
      try {
        const msg: ServerMessage = JSON.parse(String(e.data))
        if (msg.type !== 'state' || msg.room.gameId !== 'holdem') throw new Error(JSON.stringify(msg))
        resolve(msg.room)
      } catch (e) { reject(e) }
    }, { signal })
  })
}

test('德州三人联机 · 私密底牌、原位重连、完整摊牌、自动发牌轮庄、弃牌与重置', { timeout: 45000 }, async t => {
  const identities = [0,1,2].map(avatar => ({ avatar, token: crypto.randomUUID(), name: '牌友' + avatar }))
  const response = await fetch(origin + '/api/rooms', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ ...identities[0], gameId: 'holdem' }), signal: AbortSignal.timeout(8000),
  })
  const payload = await response.text()
  assert.ok(response.ok, payload)
  const { code } = JSON.parse(payload)
  assert.match(code, /^\d{6}$/)
  const peers: Peer[] = []
  const view = () => peers[0].view
  const ownCards = (p: Peer) => p.view.seats.find(s => s.id === p.view.me)!.cards
  const listen = (listeners: Peer[], countdown = 0) => Promise.all(listeners.map(async p => {
    const state = await update(p.socket, countdown)
    assert.equal(state.me, p.view.me)
    assert.ok(state.version > p.view.version)
    p.view = state
  }))
  async function join(identity: Identity): Promise<Peer> {
    const socket = new WebSocket(origin.replace(/^http/, 'ws') + '/api/rooms/' + code + '/ws')
    t.after(() => socket.close())
    socket.onopen = () => socket.send(JSON.stringify({ type: 'join', ...identity } satisfies ClientMessage))
    const state = await update(socket)
    assert.equal(state.code, code)
    return { socket, view: state, identity }
  }
  for (const identity of identities) {
    const [, peer] = await Promise.all([listen(peers), join(identity)])
    peers.push(peer)
  }
  const [dealer, sb, bb] = peers.map(p => p.view.me)
  assert.equal(view().host, dealer)
  assert.equal(view().phase, 'waiting')
  assert.equal(view().nextHandInMs, null)

  async function play(index: number, action: GameAction) {
    const actor = peers[index]
    if (action.type !== 'start' && action.type !== 'reset') {
      assert.equal(view().turn, actor.view.me)
      assert.ok(actor.view.legal)
    }
    const pending = listen(peers)
    actor.socket.send(JSON.stringify({ ...action, version: actor.view.version } satisfies ClientMessage<'holdem'>))
    await pending
    checkTable()
  }
  function checkTable() {
    for (const { view: current } of peers) {
      assert.equal(current.version, view().version)
      assert.equal(current.turn, view().turn)
      assert.equal(current.phase, view().phase)
      assert.equal(current.handNo, view().handNo)
      if (current.phase === 'finished') assert.ok((current.nextHandInMs ?? 0) > 0)
      else assert.equal(current.nextHandInMs, null)
      assert.deepEqual(current.board, view().board)
      assert.deepEqual(current.results, view().results)
      assert.ok(!('deck' in current))
    }
    if (view().phase === 'playing') checkPrivacy()
  }
  function checkPrivacy() {
    const privateCards = peers.map(ownCards)
    assert.equal(new Set([...privateCards.flat(), ...view().board]).size, 6 + view().board.length)
    for (const [i, peer] of peers.entries()) {
      assert.equal(privateCards[i].length, 2)
      const wire = JSON.stringify(peer.view)
      for (const [j, other] of peers.entries()) {
        if (i === j) continue
        assert.deepEqual(peer.view.seats.find(s => s.id === other.view.me)?.cards, [])
        for (const card of privateCards[j]) assert.ok(!wire.includes(JSON.stringify(card)))
        assert.ok(!wire.includes(other.identity.token))
      }
    }
  }
  async function reconnectHost() {
    const others = peers.slice(1)
    const offline = listen(others)
    peers[0].socket.close()
    await offline
    for (const peer of others) {
      assert.equal(peer.view.players.find(p => p.id === dealer)?.online, false)
      assert.equal(peer.view.nextHandInMs, null)
    }
    const [, rejoined] = await Promise.all([listen(others), join(identities[0])])
    peers[0] = rejoined
    assert.equal(view().me, dealer)
    checkTable()
  }

  await play(0, { type: 'start' })
  assert.equal(view().handNo, 1)
  assert.deepEqual([view().dealer, view().sb, view().bb], [dealer, sb, bb])
  assert.equal(view().pot, SMALL_BLIND + BIG_BLIND)
  const firstCards = peers.map(ownCards)
  await reconnectHost()
  assert.equal(view().turn, dealer)
  assert.deepEqual(peers.map(ownCards), firstCards)

  await play(0, { type: 'call' })
  await play(1, { type: 'call' })
  await play(2, { type: 'check' })
  for (const [street, size] of [['flop', 3], ['turn', 4], ['river', 5]] as const) {
    assert.equal(view().street, street)
    assert.equal(view().board.length, size)
    assert.equal(view().pot, 3 * BIG_BLIND)
    for (const index of [1, 2, 0]) await play(index, { type: 'check' })
  }
  assert.equal(view().phase, 'finished')
  assert.equal(view().street, 'showdown')
  for (const peer of peers) {
    assert.deepEqual(peer.view.seats.map(s => s.cards), firstCards)
  }
  const payouts = view().results.flatMap(pot => pot.winners)
  assert.equal(payouts.reduce((sum, w) => sum + w.amount, 0), 3 * BIG_BLIND)
  assert.ok(payouts.every(w => w.hand && w.best.length === 5))
  const stacks = view().seats.map(s => s.stack)
  assert.equal(stacks.reduce((a,b) => a+b, 0), 3 * BUY_IN)

  // 重连会让首次结算安排的 Alarm 提前触发，牌桌仍须按新的倒计时发牌。
  await reconnectHost()
  const countdown = view().nextHandInMs
  assert.ok(countdown)
  await listen(peers, countdown)
  checkTable()
  assert.equal(view().phase, 'playing')
  assert.equal(view().handNo, 2)
  assert.deepEqual([view().dealer, view().sb, view().bb], [sb, bb, dealer])
  assert.deepEqual(view().seats.map(s => s.stack + s.committed), stacks)
  assert.deepEqual(view().board, [])
  assert.deepEqual(view().results, [])
  await play(1, { type: 'fold' })
  await play(2, { type: 'fold' })
  assert.equal(view().phase, 'finished')
  checkPrivacy()
  assert.equal(view().seats[0].stack, stacks[0] + SMALL_BLIND)
  assert.deepEqual(view().seats.slice(1).map(s => s.stack), [stacks[1], stacks[2] - SMALL_BLIND])
  await play(0, { type: 'reset' })
  assert.equal(view().phase, 'waiting')
  assert.deepEqual(view().results, [])
  assert.deepEqual(view().board, [])
  await play(0, { type: 'start' })
  assert.equal(view().handNo, 1)
  assert.ok(view().seats.every(s => s.stack + s.committed === BUY_IN))
})
