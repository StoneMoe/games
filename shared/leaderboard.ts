export type Entry = {
  rank: number
  name: string
  avatar: number
  score: number
  mine: boolean
}

export type Leaderboard = { entries: Entry[]; me: Entry | null }
export const leaderboardSize = 50

export type RankingOrder = 'asc' | 'desc'
export function better(order: RankingOrder, score: number, best: number) {
  return order === 'asc' ? score < best : score > best
}
