import type { PackChoice } from '../workshop.ts'

export const decks = { mixed: '综合', animals: '动物', food: '美食', objects: '物品', jobs: '职业' }
export type Deck = keyof typeof decks
export type Answer = 'yes' | 'no' | 'unsure'
export type HistoryItem = {
  id: number; playerId: string; text: string
  kind: 'ask' | 'guess' | 'pass'
  result?: Answer | 'correct' | 'wrong' | 'skipped'
  by?: string
}

// Only the visible cards for this seat belong on the wire.
export type GameView = {
  phase: 'waiting' | 'playing' | 'finished'
  pack: PackChoice | null
  deck: Deck
  turn: string | null
  pending: HistoryItem | null
  history: HistoryItem[]
  words: Record<string, string>
  solved: string[]
}

export type GameAction =
  | { type: 'deck'; deck: Deck }
  | { type: 'start' | 'pass' | 'end' | 'reset' }
  | { type: 'ask' | 'guess'; text: string }
  | { type: 'answer'; answer: Answer }
