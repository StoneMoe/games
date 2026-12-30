import type { PackChoice } from '../workshop.ts'

export const decks = { mixed: '综合', animals: '动物', food: '美食', objects: '物品', jobs: '职业' }
export type Deck = keyof typeof decks
export type HistoryItem = {
  id: number; playerId: string; text: string
  result: 'correct' | 'wrong'
}

export type GameView = {
  phase: 'waiting' | 'playing' | 'finished'
  pack: PackChoice | null
  deck: Deck
  turn: string | null
  history: HistoryItem[]
  choices: string[] // 开局后给所有座位同一份完整词表，按原顺序选择。
  words: Record<string, string> // 仅包含当前座位可见的词卡。
  solved: string[]
}

export type GameAction =
  | { type: 'deck'; deck: Deck }
  | { type: 'start' | 'end' | 'reset' }
  | { type: 'guess'; index: number }
