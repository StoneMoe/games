import type { Card } from '../../../shared/games/holdem.ts'

const ranks = '23456789TJQKA'
const suits = 'shdc'
const categories = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺']
type Hand = { score: number; name: string; best: Card[] }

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

const rank = (card: Card) => ranks.indexOf(card[0]) + 2

function five(best: Card[]): Hand {
  const counts = new Uint8Array(15)
  for (const card of best) counts[rank(card)]++
  // Put the most frequent groups first, then order equal-sized groups and kickers high to low.
  best.sort((a, b) => counts[rank(b)] - counts[rank(a)] || rank(b) - rank(a))
  const first = counts[rank(best[0])]
  const last = counts[rank(best[4])]
  let category: number
  if (first === 4) category = 7
  else if (first === 3) category = last === 2 ? 6 : 3
  else if (first === 2) category = counts[rank(best[2])] === 2 ? 2 : 1
  else {
    const flush = best.every(card => card[1] === best[0][1])
    const wheel = rank(best[0]) === 14 && rank(best[1]) === 5
    const straight = wheel || rank(best[0]) - rank(best[4]) === 4
    if (wheel) best.push(best.shift()!)
    category = straight ? (flush ? 8 : 4) : (flush ? 5 : 0)
  }
  // The five fixed-width base-15 digits encode all tie breakers, ignoring suits.
  const score = best.reduce((value, card) => value * 15 + rank(card), category)
  const name = category === 8 && rank(best[0]) === 14 ? '皇家同花顺' : categories[category]
  return { name, score, best }
}

export function evaluate(cards: Card[]): Hand {
  const n = cards.length
  if (n < 5 || n > 7 || new Set(cards).size !== n ||
      cards.some(c => typeof c !== 'string' || c.length !== 2 || !ranks.includes(c[0]) || !suits.includes(c[1]))) {
    throw new Error('评牌需要 5 到 7 张不重复的有效扑克牌')
  }
  // At showdown there are just 21 possible five-card hands, including playing the board.
  let winner: Hand | undefined
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++) {
            const candidate = five([cards[a], cards[b], cards[c], cards[d], cards[e]])
            if (!winner || candidate.score > winner.score) winner = candidate
          }
  return winner!
}
