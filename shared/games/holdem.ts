export const BUY_IN = 1000
export const SMALL_BLIND = 5
export const BIG_BLIND = 10
export const NEXT_HAND_SECONDS = 8
export type Card = `${'2'|'3'|'4'|'5'|'6'|'7'|'8'|'9'|'T'|'J'|'Q'|'K'|'A'}${'s'|'h'|'d'|'c'}`
export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown'
export type GameAction =
  | { type: 'start' | 'reset' | 'fold' | 'check' | 'call' | 'allin' }
  | { type: 'raise'; to: number }
export type PokerSeat = {
  id: string
  stack: number
  bet: number
  committed: number
  status: 'active' | 'folded' | 'allin' | 'out'
  cards: Card[]
  lastAction?: string
}
export type Legal = {
  call: number
  minRaiseTo: number
  maxRaiseTo: number
  canRaise: boolean
  canAllIn: boolean
}
export type PotResult = {
  amount: number
  winners: { id:string; amount:number; hand:string; best:Card[] }[]
}
export type GameView = {
  phase: 'waiting' | 'playing' | 'finished'
  handNo: number
  nextHandInMs: number | null
  street: Street
  turn: string | null
  dealer: string | null
  sb: string | null
  bb: string | null
  board: Card[]
  seats: PokerSeat[]
  pot: number
  currentBet: number
  legal: Legal | null
  results: PotResult[]
  log: string[]
}
