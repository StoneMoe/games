import type { RankedGameId } from '../shared/catalog'
import type { Leaderboard } from '../shared/leaderboard'
import type { Profile } from './profile'
import { uuid } from './socket'

const key = 'games.leaderboard.player'
export class LeaderboardError extends Error {}

function credential(method: string) {
  try {
    const stored = localStorage.getItem(key)
    if (stored || method === 'GET') return stored
    if (method === 'POST') {
      const token = uuid()
      localStorage.setItem(key, token)
      return token
    }
  } catch {
    if (method === 'GET') return null
  }
  throw new LeaderboardError('无法使用排行榜凭据，请允许浏览器保存本站数据')
}

export async function requestBoard(gameId: RankedGameId, method: 'GET' | 'POST' | 'DELETE', data?: Profile & { result: unknown }): Promise<Leaderboard> {
  const token = credential(method)
  const headers = new Headers()
  if (token) headers.set('Authorization', 'Bearer ' + token)
  if (data) headers.set('Content-Type', 'application/json')
  const response = await fetch('/api/leaderboard?gameId=' + encodeURIComponent(gameId), {
    method, headers, body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(12000),
  })
  const value = await response.json()
  if (!response.ok) throw new LeaderboardError(value.message)
  return value
}
