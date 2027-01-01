import {
  BIG_BLIND, BUY_IN, NEXT_HAND_SECONDS, SMALL_BLIND,
  type Card, type GameAction, type GameView, type Legal, type PokerSeat,
} from '../../../shared/games/holdem.ts'
import { evaluate } from '../../../shared/games/holdem-hands.ts'
import type { Player } from '../../../shared/protocol.ts'
import { createDeck } from './hands.ts'

export type GameState = Omit<GameView, 'legal' | 'nextHandInMs'> & {
  nextSyncAt: number | null
  deck: Card[]
  raiseSize: number
  actedAt: Record<string, number>
  names: Record<string, string>
}

export function createGame(): GameState {
  return {
    phase: 'waiting', handNo: 0, nextSyncAt: null, street: 'preflop', turn: null, dealer: null, sb: null, bb: null,
    board: [], seats: [], pot: 0, currentBet: 0, results: [], log: [],
    deck: [], raiseSize: BIG_BLIND, actedAt: {}, names: {},
  }
}

function inPot(s: PokerSeat) {
  return s.status === 'active' || s.status === 'allin'
}

function after(seats: PokerSeat[], id: string | null) {
  const start = seats.findIndex(s => s.id === id) + 1
  return seats.slice(start).concat(seats.slice(0, start))
}

function options(game: GameState, seat: PokerSeat): Legal {
  const { currentBet, raiseSize } = game
  const maxRaiseTo = seat.bet + seat.stack
  const minRaiseTo = currentBet + raiseSize
  const call = Math.min(seat.stack, currentBet - seat.bet)
  // A single short raise does not reopen action. Several short raises can
  // cumulatively reach a full raise relative to this particular player's last action.
  const last = game.actedAt[seat.id]
  const reopened = last === undefined || currentBet - last >= raiseSize
  const canIncrease = reopened && game.seats.some(s => s.status === 'active' && s.id !== seat.id)
  return {
    call, minRaiseTo, maxRaiseTo,
    canRaise: canIncrease && maxRaiseTo >= minRaiseTo,
    canAllIn: canIncrease || call === seat.stack,
  }
}

export function viewGame(game: GameState, me: string): GameView {
  const { phase, handNo, street, turn, dealer, sb, bb, board, pot, currentBet, results, log } = game
  const actor = game.seats.find(s => s.id === me && s.id === turn)
  const legal = actor ? options(game, actor) : null
  const seats = game.seats.map(s => ({
    ...s, cards: me === s.id || (street === 'showdown' && inPot(s)) ? s.cards : [],
  }))
  const nextHandInMs = game.nextSyncAt == null ? null : Math.max(0, game.nextSyncAt - Date.now())
  return { phase, handNo, nextHandInMs, street, turn, dealer, sb, bb, board, seats, pot, currentBet, legal, results, log }
}

function note(game: GameState, message: string) {
  game.log.push(message)
  if (game.log.length > 80) game.log.shift()
}

function record(game: GameState, seat: PokerSeat, action: string) {
  seat.lastAction = action
  note(game, game.names[seat.id] + ' · ' + action)
}

function commit(game: GameState, seat: PokerSeat, amount: number) {
  seat.stack -= amount
  seat.bet += amount
  seat.committed += amount
  game.pot += amount
  if (seat.stack === 0) seat.status = 'allin'
}

function nextHandAt(game: GameState, players: Player[]) {
  // 结算保留离座玩家的投入和结果，下一手只看仍在座且有筹码的玩家。
  const remaining = players.filter(p => game.seats.some(s => s.id === p.id && s.stack > 0))
  if (remaining.length < 2 || remaining.some(p => !p.online)) return null
  return game.nextSyncAt ?? Date.now() + NEXT_HAND_SECONDS * 1000
}

function settle(game: GameState, players: Player[]) {
  // Return the unmatched portion of a bet before constructing any pots.
  const [high, second] = game.seats.slice().sort((a, b) => b.committed - a.committed)
  const refund = high.committed - second.committed
  if (refund > 0 && inPot(high)) {
    high.stack += refund
    high.committed -= refund
    game.pot -= refund
    note(game, game.names[high.id] + ' · 退回未跟注的 ' + refund)
  }

  game.phase = 'finished'
  game.turn = null
  game.currentBet = 0
  game.deck = []
  for (const s of game.seats) s.bet = 0

  // Left of the button wins the first odd chip. No rabbit hunting or hole-card
  // disclosure when the hand ends without a showdown.
  const live = after(game.seats, game.dealer).filter(inPot)
  const hands = new Map<string, ReturnType<typeof evaluate>>()
  if (live.length > 1) {
    game.street = 'showdown'
    for (const s of live) hands.set(s.id, evaluate([...s.cards, ...game.board]))
  }

  // Only surviving players create side-pot boundaries. A departed or folded
  // player's dead money contributes to the pots without making them eligible.
  const levels = [...new Set(live.map(s => s.committed))].sort((a, b) => a - b)
  let previous = 0
  for (const level of levels) {
    const cap = level === levels.at(-1) ? Infinity : level
    const amount = game.seats.reduce((sum, s) =>
      sum + Math.max(0, Math.min(s.committed, cap) - previous), 0)
    previous = level
    if (!amount) continue
    const eligible = live.filter(s => s.committed >= level)
    const score = (s: PokerSeat) => hands.get(s.id)?.score ?? 0
    const top = Math.max(...eligible.map(score))
    const tied = eligible.filter(s => score(s) === top)
    const winners = tied.map((s, i) => {
      const share = Math.floor(amount / tied.length) + Number(i < amount % tied.length)
      const rank = hands.get(s.id)
      s.stack += share
      return { id: s.id, amount: share, hand: rank?.name ?? '其余玩家弃牌', best: rank?.best ?? [] }
    })
    const label = game.results.length ? '边池 ' + game.results.length : '主池'
    note(game, label + ' · ' + winners.map(w => game.names[w.id] + ' +' + w.amount).join('、'))
    game.results.push({ amount, winners })
  }
  game.nextSyncAt = nextHandAt(game, players)
}

function nextStreet(game: GameState) {
  for (const s of game.seats) {
    s.bet = 0
    if (s.status === 'active') delete s.lastAction
  }
  game.actedAt = {}
  game.currentBet = 0
  game.raiseSize = BIG_BLIND
  game.deck.shift() // Burn one card before each street.
  const count = game.street === 'preflop' ? 3 : 1
  game.street = game.street === 'preflop' ? 'flop' : game.street === 'flop' ? 'turn' : 'river'
  game.board.push(...game.deck.splice(0, count))
  note(game, ({ flop: '翻牌', turn: '转牌', river: '河牌' })[game.street])
}

// Continue until a connected player must choose, or the hand settles. When
// opponents are all in, the last bettor may only match the actual live wager.
function advance(game: GameState, previous: string, players: Player[]) {
  for (;;) {
    const live = game.seats.filter(inPot)
    if (live.length === 1) return settle(game, players)
    const active = live.filter(s => s.status === 'active')
    if (active.length <= 1) game.currentBet = Math.max(...live.map(s => s.bet))
    const actor = after(game.seats, previous).find(s => s.status === 'active' &&
      (s.bet < game.currentBet || (active.length > 1 && game.actedAt[s.id] === undefined)))
    if (actor) {
      game.turn = actor.id
      const player = players.find(p => p.id === actor.id)
      if (player?.online || player?.grace || !players.some(p => p.online)) return
      if (actor.bet < game.currentBet) {
        actor.status = 'folded'
        record(game, actor, '掉线弃牌')
      } else {
        game.actedAt[actor.id] = game.currentBet
        record(game, actor, '掉线过牌')
      }
      previous = actor.id
      continue
    }
    if (game.street === 'river') return settle(game, players)
    nextStreet(game)
    previous = game.dealer!
  }
}

function deal(old: GameState, players: Player[]): GameState {
  const game = createGame()
  game.handNo = old.handNo + 1
  game.phase = 'playing'
  game.seats = players.map(({ id, name }) => {
    game.names[id] = name
    const stack = old.phase === 'waiting' ? BUY_IN : (old.seats.find(s => s.id === id)?.stack ?? 0)
    return { id, stack, bet: 0, committed: 0, status: stack ? 'active' : 'out', cards: [] }
  })
  const active = game.seats.filter(inPot)
  const nextDealer = after(old.seats, old.dealer).find(s => active.some(a => a.id === s.id))
  game.dealer = nextDealer?.id ?? active[0].id
  // When transitioning to heads-up, avoid posting the big blind twice in a row.
  if (active.length === 2 && old.bb && active.some(s => s.id === old.bb)) game.dealer = old.bb
  const order = after(active, game.dealer)
  const small = active.length === 2 ? order[1] : order[0]
  const big = active.length === 2 ? order[0] : order[1]
  game.sb = small.id
  game.bb = big.id
  game.deck = createDeck()
  for (let i = 0; i < 2; i++) {
    for (const s of order) s.cards.push(game.deck.shift()!)
  }
  for (const [s, blind, label] of [[small, SMALL_BLIND, '小盲'], [big, BIG_BLIND, '大盲']] as const) {
    commit(game, s, Math.min(blind, s.stack))
    record(game, s, label + ' ' + s.bet + (s.stack === 0 ? '（全下）' : ''))
  }
  game.currentBet = BIG_BLIND
  advance(game, big.id, players)
  return game
}

export function syncGame(game: GameState, players: Player[]): GameState {
  if (game.phase === 'finished') {
    const nextSyncAt = nextHandAt(game, players)
    if (nextSyncAt !== null && nextSyncAt <= Date.now()) return deal(game, players)
    return { ...game, nextSyncAt }
  }
  if (game.phase !== 'playing') return game
  const next = structuredClone(game)
  for (const s of next.seats) {
    if (s.status === 'active' && !players.some(p => p.id === s.id) && next.seats.filter(inPot).length > 1) {
      s.status = 'folded'
      record(next, s, '离开弃牌')
    }
  }
  const index = next.seats.findIndex(s => s.id === next.turn)
  advance(next, next.seats.at(index - 1)!.id, players)
  return next
}

function start(game: GameState, players: Player[]) {
  if (game.phase !== 'waiting') throw new Error('请先回到等待室')
  if (players.length < 2 || players.length > 8) throw new Error('需要 2 到 8 位玩家')
  if (players.some(p => !p.online)) throw new Error('请等待所有玩家上线')
  return deal(game, players)
}

export function act(game: GameState, action: GameAction, actorId: string, host: string, players: Player[]): GameState {
  if (!players.some(p => p.id === actorId && p.online)) throw new Error('请重新加入房间')
  if (!action || typeof action.type !== 'string') throw new Error('无效操作')
  if (action.type === 'start' || action.type === 'reset') {
    if (actorId !== host) throw new Error('只有房主可以这样做')
    if (action.type === 'start') return start(game, players)
    if (game.phase !== 'finished') throw new Error('请先结束本手牌')
    return createGame()
  }
  if (game.phase !== 'playing') throw new Error('当前没有进行中的牌局')
  if (game.turn !== actorId) throw new Error('还没轮到你')

  const next = structuredClone(game)
  const seat = next.seats.find(s => s.id === actorId)!
  const legal = options(next, seat)
  if (action.type === 'fold') {
    seat.status = 'folded'
    record(next, seat, '弃牌')
  } else if (action.type === 'check') {
    if (legal.call) throw new Error('需要跟注，不能过牌')
    record(next, seat, '过牌')
  } else if (action.type === 'call') {
    if (!legal.call) throw new Error('无需跟注，可以过牌')
    commit(next, seat, legal.call)
    record(next, seat, (seat.stack ? '跟注 ' : '全下跟注 ') + legal.call)
  } else if (action.type === 'raise' || action.type === 'allin') {
    const all = action.type === 'allin'
    const to = action.type === 'raise' ? action.to : legal.maxRaiseTo
    if (all && !legal.canAllIn) throw new Error('当前不能全下')
    if (!all && (!legal.canRaise || !Number.isSafeInteger(to) || to < legal.minRaiseTo || to > legal.maxRaiseTo)) {
      throw new Error('加注额不在可选范围内')
    }
    const previous = next.currentBet
    commit(next, seat, to - seat.bet)
    if (to > previous) {
      next.raiseSize = Math.max(next.raiseSize, to - previous)
      next.currentBet = to
    }
    const verb = seat.stack === 0 ? '全下到 ' : previous ? '加注到 ' : '下注 '
    record(next, seat, verb + to)
  } else {
    throw new Error('无效操作')
  }
  next.actedAt[actorId] = next.currentBet
  advance(next, actorId, players)
  return next
}
