import type { Card } from '../../../shared/games/holdem.ts'
import { ranks, suits } from '../../../shared/games/holdem-hands.ts'

export function createDeck(): Card[] {
  const deck = [...suits].flatMap(suit => [...ranks].map(rank => (rank + suit) as Card))
  const random = new Uint32Array(deck.length - 1)
  let cursor = random.length
  for (let n = deck.length; n > 1; n--) {
    // Reject the incomplete interval at the top of the range before taking a remainder.
    const limit = Math.floor(2 ** 32 / n) * n
    let value: number
    do {
      if (cursor === random.length) {
        crypto.getRandomValues(random)
        cursor = 0
      }
      value = random[cursor++]
    } while (value >= limit)
    const j = value % n
    ;[deck[n - 1], deck[j]] = [deck[j], deck[n - 1]]
  }
  return deck
}
