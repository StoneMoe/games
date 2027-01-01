import type { Card } from '../../shared/games/holdem.ts'

const suits = {
  s: { label:'黑桃', glyph:'♠' },
  h: { label:'红桃', glyph:'♥' },
  d: { label:'方块', glyph:'♦' },
  c: { label:'梅花', glyph:'♣' },
}

export function suitOf(card: Card) {
  return suits[card[1] as keyof typeof suits]
}

export function rankLabel(card: Card) {
  return card[0] === 'T' ? '10' : card[0]
}
