import { catalog, isRankedGame, type RankedGameId } from '../shared/catalog.ts'
import { leaderboardSize, type Entry, type Leaderboard, type RankingOrder } from '../shared/leaderboard.ts'
import { isAvatar, playerName } from '../shared/profile.ts'
import { scoreResult } from './games/waterfever/index.ts'
import { json, readBody, RequestError, tokenHash } from './http.ts'

type Env = { DB: D1Database; SCORE_LIMIT?: RateLimit }
type Scorer = (result: unknown) => number | null
export const scorers: Record<RankedGameId, Scorer> = { waterfever: scoreResult }

const sorting = {
  asc: { direction: 'ASC', better: '<' },
  desc: { direction: 'DESC', better: '>' },
} satisfies Record<RankingOrder, { direction: 'ASC' | 'DESC'; better: '<' | '>' }>

async function change(request: Request, env: Env, gameId: RankedGameId, hash: string | null) {
  if (!hash) throw new RequestError(401, '请使用此浏览器的排行榜凭据')
  const key = request.headers.get('CF-Connecting-IP') || 'local'
  if (env.SCORE_LIMIT && !(await env.SCORE_LIMIT.limit({ key })).success) {
    throw new RequestError(429, '操作太频繁，请稍后再试')
  }
  if (request.method === 'DELETE') {
    return env.DB.prepare('DELETE FROM leaderboard WHERE game_id = ? AND player_hash = ?').bind(gameId, hash)
  }
  return submit(env.DB, gameId, hash, await readBody(request, 4096))
}

function submit(db: D1Database, gameId: RankedGameId, hash: string, body: Record<string, unknown>) {
  const name = playerName(body.name)
  if (!name || !isAvatar(body.avatar)) throw new RequestError(400, '请检查昵称和头像')
  const score = scorers[gameId](body.result)
  if (score === null || !Number.isSafeInteger(score)) throw new RequestError(400, '本局成绩无效，请完成一局后再提交')
  const { better } = sorting[catalog[gameId].leaderboard.order]
  // 在写入时比较，避免迟到的请求覆盖更好的纪录，或改变同分先后顺序。
  return db.prepare(`INSERT INTO leaderboard (game_id, player_hash, name, avatar, score, achieved_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(game_id, player_hash) DO UPDATE SET
      name = excluded.name, avatar = excluded.avatar, score = excluded.score, achieved_at = excluded.achieved_at
    WHERE excluded.score ${better} leaderboard.score`)
    .bind(gameId, hash, name, body.avatar, score, Date.now())
}

type Row = Omit<Entry, 'mine' | 'rank'> & { mine: number | null }

function ranked(rows: Row[]): Entry[] {
  let rank = 0
  return rows.map((row, index) => {
    if (row.score !== rows[index - 1]?.score) rank = index + 1
    return { ...row, rank, mine: !!row.mine }
  })
}

async function readBoard(db: D1Database, gameId: RankedGameId, hash: string | null, write?: D1PreparedStatement): Promise<Leaderboard> {
  const { direction, better } = sorting[catalog[gameId].leaderboard.order]
  const list = db.prepare(`SELECT name, avatar, score, player_hash = ? AS mine FROM leaderboard
    WHERE game_id = ? ORDER BY score ${direction}, achieved_at, rowid LIMIT ?`).bind(hash, gameId, leaderboardSize)
  const queries = write ? [write, list] : [list]
  if (hash) {
    // 本人可能在榜外。只统计严格领先的记录，同分玩家并列。
    queries.push(db.prepare(`SELECT name, avatar, score,
      1 + (SELECT count(*) FROM leaderboard WHERE game_id = self.game_id AND score ${better} self.score) AS rank
      FROM leaderboard AS self WHERE game_id = ? AND player_hash = ?`).bind(gameId, hash))
  }
  const results = await db.batch(queries)
  const first = write ? 1 : 0
  const entries = ranked(results[first].results as Row[])
  const own = results[first + 1]?.results[0] as Omit<Entry, 'mine'> | undefined
  return { entries, me: own ? { ...own, mine: true } : null }
}

export async function leaderboard(request: Request, env: Env) {
  const games = new URL(request.url).searchParams.getAll('gameId')
  const gameId = games[0]
  if (games.length !== 1 || !isRankedGame(gameId)) return json({ message: '请选择已开放排行榜的游戏' }, 400)
  if (!['GET', 'POST', 'DELETE'].includes(request.method)) return json({ message: '不支持此操作' }, 405)
  try {
    const hash = await tokenHash(request)
    const write = request.method === 'GET' ? undefined : await change(request, env, gameId, hash)
    return json(await readBoard(env.DB, gameId, hash, write))
  } catch (error) {
    if (error instanceof RequestError) return json({ message: error.message }, error.status)
    console.error('排行榜请求失败', error instanceof Error ? error.name : 'unknown')
    return json({ message: '排行榜暂时无法访问，请稍后再试' }, 503)
  }
}
