import assert from 'node:assert/strict'
import test from 'node:test'
import { act, createGame, syncGame, viewGame, type GameState } from '../server/games/holdem/index.ts'
import { NEXT_HAND_SECONDS, type Card, type GameAction } from '../shared/games/holdem.ts'
import type { Player } from '../shared/protocol.ts'

function players(n: number): Player[] {
  return Array.from('abcdefghi'.slice(0, n), (id, avatar) => ({
    id, name: '玩家' + id, online: true, avatar,
  }))
}

function start(n: number) {
  return act(createGame(), { type: 'start' }, 'a', 'a', players(n))
}

// Build a fresh hand whose first seat is the dealer and whose stacks differ.
function withStacks(...stacks: number[]) {
  const roster = players(stacks.length)
  const game = start(roster.length)
  game.phase = 'finished'
  game.dealer = roster.at(-1)!.id
  game.bb = null
  game.seats.forEach((s, i) => { s.stack = stacks[i] })
  return syncGame({ ...game, nextSyncAt: 0 }, roster)
}

function move(game: GameState, type: Exclude<GameAction['type'], 'raise'> | number, roster = players(game.seats.length)) {
  const action: GameAction = typeof type === 'number' ? { type: 'raise', to: type } : { type }
  const before = structuredClone(game)
  const after = act(game, action, game.turn!, 'a', roster)
  assert.deepEqual(game, before)
  assert.deepEqual(JSON.parse(JSON.stringify(after)), after)
  return after
}

function dealBoard(game: GameState, hand: Card[][], board: Card[]) {
  game.seats.forEach((s, i) => { s.cards = hand[i] })
  // One burn before the flop, turn and river.
  game.deck = ['2c', ...board.slice(0, 3), '3c', board[3], '4c', board[4]]
  assert.equal(new Set([...game.deck, ...hand.flat()]).size, 8 + hand.length * 2)
}

test('德扑 · 建桌人数、房主权限、在线状态和手牌阶段校验', () => {
  assert.throws(() => start(1))
  assert.throws(() => start(9))
  assert.throws(() => act(createGame(), { type: 'start' }, 'a', 'b', players(2)), /房主/)
  const offline = players(2)
  offline[1].online = false
  assert.throws(() => act(createGame(), { type: 'start' }, 'a', 'a', offline), /上线/)
  const game = start(2)
  for (const type of ['reset', 'start'] as const) assert.throws(() => move(game, type))
  assert.throws(() => act(game, { type: 'fold' }, 'b', 'a', players(2)), /轮到/)
  assert.throws(() => act(game, { type: 'ask' } as unknown as GameAction, 'a', 'a', players(2)), /无效/)
})

test('德扑 · 8 人盲注和每座私密视图，发牌与剩余牌无重复', () => {
  const game = start(8)
  assert.deepEqual([game.dealer, game.sb, game.bb, game.turn, game.pot], ['a', 'b', 'c', 'd', 15])
  assert.equal(new Set([...game.deck, ...game.seats.flatMap(s => s.cards)]).size, 52)
  for (const { id } of game.seats) {
    const view = viewGame(game, id)
    assert(!('deck' in view || 'actedAt' in view || 'names' in view))
    assert.equal(!!view.legal, id === game.turn)
    assert.deepEqual(view.seats.map(s => s.cards.length), game.seats.map(s => s.id === id ? 2 : 0))
  }
})

test('德扑 · 单挑庄家下小盲，翻前先出，翻后后出，过牌摊牌并轮庄', () => {
  let game = start(2)
  assert.deepEqual([game.dealer, game.sb, game.bb, game.turn], ['a', 'a', 'b', 'a'])
  assert.equal(viewGame(game, 'a').legal?.call, 5)
  assert.throws(() => move(game, 'check'))
  game = move(game, 'call')
  assert.equal(game.turn, 'b')
  assert.equal(viewGame(game, 'b').legal?.minRaiseTo, 20)
  assert.throws(() => move(game, 'call'))
  for (const [street, count] of [['flop', 3], ['turn', 4], ['river', 5]] as const) {
    game = move(game, 'check')
    assert.equal(game.street, street)
    assert.equal(game.board.length, count)
    assert.equal(game.turn, 'b')
    assert.equal(viewGame(game, 'b').legal?.minRaiseTo, 10)
    game = move(game, 'check')
    assert.equal(game.turn, 'a')
  }
  game = move(game, 'check')
  assert.equal(game.phase, 'finished')
  assert.equal(game.street, 'showdown')
  assert.equal(game.pot, 20)
  assert.equal(viewGame(game, 'a').seats[1].cards.length, 2)
  const next = syncGame({ ...game, nextSyncAt: 0 }, players(2))
  assert.equal(next.handNo, 2)
  assert.equal(next.dealer, 'b')
  assert.equal(next.seats[1].stack, game.seats[1].stack - 5)
  assert.deepEqual(next.results, [])
})

test('德扑 · 房主输光后离线不影响计时，有筹码的玩家重连后重新倒计时', t => {
  let now = 100_000
  t.mock.method(Date, 'now', () => now)
  let game = withStacks(10, 100, 100)
  dealBoard(game, [['Kh', 'Ks'], ['Qh', 'Qs'], ['Ah', 'As']], ['2s', '3h', '5d', '7h', '9c'])
  game = move(move(game, 'call'), 'call')
  game = move(move(game, 'check'), 'fold')
  assert.equal(game.seats[0].stack, 0)
  const delay = NEXT_HAND_SECONDS * 1000
  assert.equal(viewGame(game, 'b').nextHandInMs, delay)
  const roster = players(3)
  assert.throws(() => act(game, { type: 'next' } as unknown as GameAction, 'a', 'a', roster))
  roster[0].online = false
  now += 1000
  game = syncGame(game, roster)
  assert.equal(viewGame(game, 'c').nextHandInMs, delay - 1000)
  roster[1].online = false
  game = syncGame(game, roster)
  assert.equal(game.nextSyncAt, null)
  roster[1].online = true
  game = syncGame(game, roster)
  assert.equal(viewGame(game, 'b').nextHandInMs, delay)
  now += delay - 1
  assert.equal(syncGame(game, roster).phase, 'finished')
  now++
  const next = syncGame(game, roster)
  assert.equal(next.handNo, game.handNo + 1)
  assert.equal(next.dealer, 'c')
  assert.equal(next.seats[0].status, 'out')
  assert.equal(next.nextSyncAt, null)
  assert.deepEqual(syncGame(next, roster), next)
})

test('德扑 · 加注为到达额，非整数、越界与不足完整加注被拒绝', () => {
  let game = start(3)
  for (const to of [-1, 19, 20.5, 1001, NaN, Infinity]) assert.throws(() => move(game, to))
  game = move(game, 45)
  assert.equal(game.pot, 60)
  assert.deepEqual(viewGame(game, 'b').legal, { call: 40, minRaiseTo: 80, maxRaiseTo: 1000, canRaise: true, canAllIn: true })
  game = move(game, 80)
  assert.equal(game.seats[1].bet, 80)
  assert.equal(game.seats[1].stack, 920)
  assert.equal(game.currentBet, 80)
  assert.equal(viewGame(game, 'c').legal?.minRaiseTo, 115)
  game = move(move(game, 'call'), 'call')
  assert.equal(game.street, 'flop')
  assert.equal(game.pot, 240)
  assert(game.seats.every(s => s.committed === 80 && s.bet === 0))
})

test('德扑 · 所有人弃牌时退还未被跟注部分且不公开赢家牌', () => {
  const game = move(move(move(start(3), 200), 'fold'), 'fold')
  assert.equal(game.phase, 'finished')
  assert.equal(game.turn, null)
  assert.equal(game.board.length, 0)
  assert.equal(game.pot, 25)
  assert.equal(game.results[0].amount, 25)
  assert.deepEqual(game.seats.map(s => s.stack), [1015, 995, 990])
  assert.deepEqual(game.results[0].winners[0].best, [])
  assert.deepEqual(viewGame(game, 'b').seats.map(s => s.cards.length), [0, 2, 0])
  assert.deepEqual(act(game, { type: 'reset' }, 'a', 'a', players(3)), createGame())
})

test('德扑 · 单次短码全下不重开，累计补足一次完整加注才重开', () => {
  let game = move(withStacks(55, 1000, 1000, 1000), 40)
  assert.equal(viewGame(game, 'a').legal?.canRaise, false)
  assert.equal(viewGame(game, 'a').legal?.canAllIn, true)
  game = move(game, 'allin')
  assert.equal(viewGame(game, 'b').legal?.minRaiseTo, 85)
  game = move(move(game, 'call'), 'call')
  assert.equal(game.turn, 'd')
  assert.deepEqual(viewGame(game, 'd').legal, { call: 15, minRaiseTo: 85, maxRaiseTo: 1000, canRaise: false, canAllIn: false })
  assert.throws(() => move(game, 85))
  assert.throws(() => move(game, 'allin'))
  assert.equal(move(game, 'call').street, 'flop')

  game = move(withStacks(70, 1000, 1000, 1000, 55), 40)
  game = move(move(move(move(game, 'allin'), 'allin'), 'call'), 'call')
  assert.equal(game.turn, 'd')
  assert.deepEqual(viewGame(game, 'd').legal, { call: 30, minRaiseTo: 100, maxRaiseTo: 1000, canRaise: true, canAllIn: true })
  assert.equal(move(game, 100).turn, 'b')
})

test('德扑 · 4 人短码逐层全下，自动发满公共牌，主池与两个边池分别结算', () => {
  let game = withStacks(100, 200, 300, 500)
  dealBoard(game, [['Ah', 'As'], ['Kh', 'Ks'], ['Qh', 'Qs'], ['Jh', 'Js']], ['2s', '3h', '5d', '7h', '9c'])
  game = move(game, 'allin')
  assert.equal(viewGame(game, 'a').legal?.call, 100)
  game = move(move(move(game, 'call'), 'allin'), 'call')
  assert.equal(game.street, 'showdown')
  assert.equal(game.board.length, 5)
  assert.equal(game.pot, 900)
  assert.deepEqual(game.results.map(r => [r.amount, r.winners[0].id]), [[400, 'a'], [300, 'b'], [200, 'c']])
  assert.deepEqual(game.seats.map(s => s.stack), [400, 300, 200, 200])
  assert(game.results.every(r => r.winners[0].best.length === 5))
})

test('德扑 · 公共牌平分，奇数筹码从庄家左侧开始，弃牌不亮底牌', () => {
  let game = withStacks(15, 1000, 1000)
  dealBoard(game, [['Ah', 'Ad'], ['Kh', 'Kd'], ['Qh', 'Qd']], ['Ts', 'Js', 'Qs', 'Ks', 'As'])
  game = move(move(move(game, 'allin'), 'call'), 'call')
  assert.equal(game.turn, 'b')
  game = move(game, 'fold')
  assert.equal(game.pot, 45)
  assert.deepEqual(game.results[0].winners.map(w => [w.id, w.amount]), [['c', 23], ['a', 22]])
  assert.deepEqual(viewGame(game, 'c').seats.map(s => s.cards.length), [2, 0, 2])
})

test('德扑 · 盲注不足时可自动摊牌，禁止向已全下者继续加注，清零后旁观', () => {
  const headsUp = withStacks(1000, 2)
  assert.equal(headsUp.phase, 'finished')
  assert.equal(headsUp.pot, 4)
  let game = withStacks(1000, 100)
  game = move(move(game, 'call'), 'allin')
  assert.deepEqual(viewGame(game, 'a').legal, { call: 90, minRaiseTo: 190, maxRaiseTo: 1000, canRaise: false, canAllIn: false })
  assert.throws(() => move(game, 'allin'))
  assert.throws(() => move(game, 200))
  assert.equal(move(game, 'call').pot, 200)
  game = withStacks(0, 1000, 2000)
  assert.deepEqual(game.seats[0], { id: 'a', stack: 0, bet: 0, committed: 0, status: 'out', cards: [] })
  assert.notEqual(game.turn, 'a')
  const finished = withStacks(0, 0, 3000)
  assert.equal(finished.phase, 'finished')
  assert.equal(finished.nextSyncAt, null)
})

test('德扑 · 离线宽限后免费过牌，需要跟注则弃牌，主动离座保留已投入筹码', () => {
  let game = start(3)
  const roster = players(3)
  roster[0].online = false
  roster[0].grace = true
  assert.deepEqual(syncGame(game, roster), game)
  delete roster[0].grace
  const skipped = syncGame(game, roster)
  assert.equal(skipped.turn, 'b')
  assert.equal(skipped.seats[0].status, 'folded')
  game = move(move(game, 'call'), 'call')
  roster[0].online = true
  roster[2].online = false
  game = syncGame(game, roster)
  assert.equal(game.street, 'flop')
  assert.equal(game.turn, 'b')
  assert.equal(game.seats[2].status, 'active')
  const left = syncGame(game, roster.slice(0, 2))
  assert.equal(left.pot, 30)
  assert.equal(left.seats[2].status, 'folded')
  assert.equal(left.seats[2].committed, 10)
  const last = syncGame(left, roster.slice(0, 1))
  assert.equal(last.phase, 'finished')
  assert.equal(last.nextSyncAt, null)
  assert.equal(last.seats[0].stack, 1020)
})
