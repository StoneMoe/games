import { isRoomGame } from '../shared/catalog.ts'
import { GameRoom, identityOf } from './room.ts'
import { workshop } from './workshop.ts'
import { leaderboard } from './leaderboard.ts'
import { readBody, RequestError } from './http.ts'

export { GameRoom }

type Env = {
  ASSETS: Fetcher
  ROOMS: DurableObjectNamespace<GameRoom>
  CREATE_LIMIT: RateLimit
  JOIN_LIMIT: RateLimit
  DB: D1Database
  SCORE_LIMIT: RateLimit
  PUBLISH_LIMIT?: RateLimit
  ADMIN_LIMIT?: RateLimit
  WORKSHOP_ADMIN_TOKEN?: string
}

function error(message: string, status = 400) {
  return Response.json({ message }, { status })
}

async function createRoom(request: Request, env: Env, key: string) {
  if (!(await env.CREATE_LIMIT.limit({ key })).success) return error('建房太频繁，请稍后再试', 429)

  let input: Record<string, unknown>
  try {
    input = await readBody(request, 2048)
  } catch (cause) {
    if (cause instanceof RequestError) return error(cause.message, cause.status)
    return error('无法读取建房信息')
  }
  const owner = identityOf(input)
  if (!owner) return error('请填写 1 到 10 个字的昵称并选择头像')
  const { gameId } = input
  if (!isRoomGame(gameId)) return error('该游戏不支持联机房间')

  // Reserve both the number and host seat in one DO operation. Only retry collisions.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000)
    if (await env.ROOMS.getByName(code).create(code, gameId, owner)) {
      return Response.json({ code }, { status: 201 })
    }
  }
  return error('暂时无法分配房间号，请重试', 503)
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    const origin = request.headers.get('Origin')
    if (origin && origin !== url.origin) return error('请在本站打开游戏', 403)
    const key = request.headers.get('CF-Connecting-IP') || 'local'
    if (url.pathname === '/api/leaderboard') return leaderboard(request, env)
    if (url.pathname === '/api/workshop' || url.pathname.startsWith('/api/workshop/')) {
      return workshop(request, env)
    }
    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      return createRoom(request, env, key)
    }
    const room = /^\/api\/rooms\/(\d{6})\/ws$/.exec(url.pathname)
    if (room && request.method === 'GET') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return error('此地址需要 WebSocket 连接', 426)
      }
      if (!(await env.JOIN_LIMIT.limit({ key })).success) return error('连接太频繁，请稍后重试', 429)
      return env.ROOMS.getByName(room[1]).fetch(request)
    }
    return error('地址不存在', 404)
  },
} satisfies ExportedHandler<Env>
