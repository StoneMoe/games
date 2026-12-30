import type { PackChoice } from '../workshop.ts'

export const decks = { mixed: '综合', animals: '动物', food: '美食', objects: '物品', jobs: '职业' }
export type Deck = keyof typeof decks

export type GameView = {
  phase: 'waiting' | 'playing' | 'finished'
  pack: PackChoice | null
  deck: Deck
  turn: string | null
  lastGuess: { id: number; playerId: string; correct: boolean } | null // 同一人连续猜错时，用本局提交序号区分每次反馈。
  choices: string[] // 开局后给所有座位同一份完整词表，按原顺序选择。
  words: Record<string, string> // 仅包含当前座位可见的词卡。
  solved: string[] // 按猜中顺序保留座位 ID，直到下一局开局。
}

export type GameAction =
  | { type: 'deck'; deck: Deck }
  | { type: 'start' | 'end' | 'reset' }
  | { type: 'guess'; index: number }
