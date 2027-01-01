import { DurableObject } from 'cloudflare:workers'
import { catalog, isWordPackGame, type RoomGameId } from '../shared/catalog.ts'
import { isAvatar, playerName } from '../shared/profile.ts'
import {
  CHAT_MAX_LENGTH, type ClientMessage, type Identity, type Player, type RoomView, type ServerMessage,
} from '../shared/protocol.ts'
import { uuid } from './http.ts'
import { gameFor, type GameState } from './registry.ts'
import { handleVoice, syncVoice, type VoiceEnv, type VoiceState } from './voice.ts'
import { loadPack } from './workshop.ts'

const GRACE = 30_000
const RESERVE_SEAT = 5 * 60_000
const EMPTY_TTL = 2 * 60 * 60_000
const IDLE_TTL = 24 * 60 * 60_000

export function identityOf(value: unknown): Identity | null {
  if (value == null || typeof value !== 'object') return null
  const { name, avatar, token } = value as Identity
  const cleaned = playerName(name)
  if (!cleaned || !isAvatar(avatar) || typeof token !== 'string' || !uuid.test(token)) return null
  return { token: token.toLowerCase(), name: cleaned, avatar }
}

type Seat = Identity & { id: string; offlineAt: number | null }
type Snapshot = {
  code: string; gameId: RoomGameId; host: string; seats: Seat[]
  game: GameState; version: number; expires: number; alarm: number
}
type SocketState = VoiceState & { id: string | null; at: number; credits: number }
type RoomEnv = VoiceEnv & { DB: D1Database }

// Only the public projection of seats can be used in messages or game rules.
function playersOf(room: Snapshot): Player[] {
  return room.seats.map(({ id, name, avatar, offlineAt }) => ({
    id, name, avatar, online: offlineAt === null,
  }))
}

// Only the rules engine sees disconnection grace. The UI still shows actual presence.
function gamePlayers(room: Snapshot): Player[] {
  const now = Date.now()
  return playersOf(room).map((player, i) => {
    const since = room.seats[i].offlineAt
    return since !== null && now - since < GRACE ? { ...player, grace: true } : player
  })
}

function send(ws: WebSocket, message: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message))
}

function reject(ws: WebSocket, message: string) {
  send(ws, { type: 'error', message, fatal: true })
  ws.serializeAttachment(null)
  ws.close(4000)
}

function parse(data: string | ArrayBuffer): ClientMessage | null {
  // 语音 SDP 最长 16 KiB，JSON 会转义其中的换行。
  if (typeof data !== 'string' || data.length > 32 * 1024) return null
  try {
    const value = JSON.parse(data)
    if (data.length > 2048 && value?.type !== 'voice') return null
    return typeof value?.type === 'string' ? value : null
  } catch {
    return null
  }
}

export class GameRoom extends DurableObject<RoomEnv> {
  private room?: Snapshot

  constructor(ctx: DurableObjectState, env: RoomEnv) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    this.room = ctx.storage.kv.get<Snapshot>('room')
    // Hibernation retains socket attachments. A process restart can drop all sockets.
    const connected = new Set(ctx.getWebSockets().map(ws => ws.deserializeAttachment()?.id))
    const missing = this.room?.seats.filter(s => s.offlineAt === null && !connected.has(s.id))
    if (this.room && this.room.expires > Date.now() && missing?.length) {
      this.disconnect(this.room, missing)
    }
  }

  // Called via the internal binding only. The synchronous test and reservation
  // share a single turn, so two requests cannot claim the same number.
  create(code: string, gameId: RoomGameId, owner: Identity): boolean {
    if (this.room) return false
    const host = crypto.randomUUID()
    this.room = {
      code, gameId, host, game: gameFor(gameId).createGame(),
      seats: [{ ...owner, id: host, offlineAt: Date.now() }],
      version: 0, alarm: 0, expires: 0,
    }
    this.save(this.room)
    return true
  }

  fetch(request: Request) {
    const sockets = this.ctx.getWebSockets()
    const now = Date.now()
    // Bound the number of unauthenticated sockets without a timer per handshake.
    for (const ws of sockets) {
      const state: SocketState | null = ws.deserializeAttachment()
      if (state && !state.id && now - state.at > 15_000) reject(ws, '加入超时，请重新进入')
    }
    if (sockets.filter(ws => ws.readyState === WebSocket.OPEN).length >= 24) {
      return new Response('连接过多，请稍后重试', { status: 429 })
    }
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    const turnSource = request.headers.get('CF-Connecting-IP') || 'local'
    server.serializeAttachment({ id: null, at: now, credits: 24, turnSource } satisfies SocketState)
    return new Response(null, { status: 101, webSocket: client })
  }

  private project(room: Snapshot, ws: WebSocket, me: string, scope = gameFor(room.gameId).voiceScope(room.game)) {
    const { code, gameId, host, version } = room
    send(ws, {
      type: 'state',
      // Both halves use the same registry key. Spreading a union loses that correlation in TS.
      room: {
        ...gameFor(gameId).viewGame(room.game, me),
        code, gameId, me, host, version, players: playersOf(room), voice: scope?.mode ?? null,
      } as RoomView,
    })
  }

  private forEachOnline(room: Snapshot, deliver: (ws: WebSocket, id: string) => void) {
    for (const ws of this.ctx.getWebSockets()) {
      const id = ws.deserializeAttachment()?.id
      if (id && room.seats.some(s => s.id === id && s.offlineAt === null)) deliver(ws, id)
    }
  }

  private chat(room: Snapshot, ws: WebSocket, id: string, input: unknown) {
    const text = typeof input === 'string' ? input.trim() : ''
    if (!text || text.length > CHAT_MAX_LENGTH) {
      return send(ws, { type: 'chatError', message: `请输入 1 至 ${CHAT_MAX_LENGTH} 个字符` })
    }
    const seat = room.seats.find(s => s.id === id && s.offlineAt === null)
    if (!seat) return reject(ws, '请先加入房间')
    const sender = { id, name: seat.name, avatar: seat.avatar }
    // 聊天只实时转发，避免让同桌正在提交的操作因版本变化而失效。
    this.forEachOnline(room, peer => send(peer, { type: 'chat', sender, text }))
  }

  // 房间共用一个 Alarm。只提前唤醒时间，旧 Alarm 触发时再核对当前期限。
  private scheduleAlarm(room: Snapshot, now: number, occupied: boolean) {
    let next = room.expires
    if (occupied) {
      if (room.game.nextSyncAt != null) next = Math.min(next, room.game.nextSyncAt)
      for (const { offlineAt } of room.seats) {
        if (offlineAt === null) continue
        const grace = offlineAt + GRACE
        const removal = offlineAt + (room.game.phase === 'playing' ? RESERVE_SEAT : GRACE)
        next = Math.min(next, grace > now ? grace : removal)
      }
    }
    if (!room.alarm || room.alarm > next) {
      room.alarm = next
      this.ctx.waitUntil(this.ctx.storage.setAlarm(next))
    }
  }

  private save(room: Snapshot, activity = true) {
    const now = Date.now()
    const occupied = room.seats.some(s => s.offlineAt === null)
    if (activity) room.expires = now + (occupied ? IDLE_TTL : EMPTY_TTL)
    this.scheduleAlarm(room, now, occupied)
    room.version++
    this.ctx.storage.kv.put('room', room)
    const scope = gameFor(room.gameId).voiceScope(room.game)
    this.forEachOnline(room, (ws, id) => this.project(room, ws, id, scope))
    syncVoice(scope, this.ctx.getWebSockets())
  }

  private sync(room: Snapshot) {
    const now = Date.now()
    const online = room.seats.find(s => s.offlineAt === null)
    const host = room.seats.find(s => s.id === room.host)
    if (!host || (online && host.offlineAt !== null && now - host.offlineAt >= GRACE)) {
      room.host = (online ?? room.seats[0]).id
    }
    room.game = gameFor(room.gameId).syncGame(room.game, gamePlayers(room))
  }

  private join(ws: WebSocket, state: SocketState, room: Snapshot, input: unknown) {
    const identity = identityOf(input)
    if (!identity) return reject(ws, '请检查昵称、头像和登录信息')
    let seat = room.seats.find(s => s.token === identity.token)
    if (!seat) {
      if (room.game.phase !== 'waiting') return reject(ws, '本局已开始，请等房主返回等待室')
      if (room.seats.length >= catalog[room.gameId].maxPlayers) return reject(ws, '房间已满')
      if (room.seats.some(s => s.name === identity.name)) return reject(ws, '昵称已被使用，请换一个')
      seat = { ...identity, id: crypto.randomUUID(), offlineAt: Date.now() }
      room.seats.push(seat)
    }
    if (room.seats.every(s => s.offlineAt !== null)) {
      // The table was paused. Give the others time to reconnect too.
      for (const other of room.seats) other.offlineAt = Date.now()
    }
    for (const other of this.ctx.getWebSockets()) {
      if (other.deserializeAttachment()?.id === seat.id) reject(other, '你已在其他页面进入房间')
    }
    seat.offlineAt = null
    ws.serializeAttachment({ ...state, id: seat.id })
    this.sync(room)
    this.save(room)
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const state: SocketState | null = ws.deserializeAttachment()
    if (!state || ws.readyState !== WebSocket.OPEN) return
    const room = this.room
    if (!room || room.expires <= Date.now()) return reject(ws, '房间不存在或已过期')
    const message = parse(data)
    if (!state.id) {
      if (message?.type !== 'join') return reject(ws, '请先加入房间')
      return this.join(ws, state, room, message)
    }
    if (message?.type === 'voice') {
      const scope = gameFor(room.gameId).voiceScope(room.game)
      return handleVoice(ws, state, message, scope, this.ctx.getWebSockets(), this.env)
    }
    const now = Date.now()
    state.credits = Math.min(24, state.credits + (now - state.at) / 250)
    if (state.credits < 1) {
      const type = message?.type === 'chat' ? 'chatError' : 'error'
      return send(ws, { type, message: '操作太快，请稍等' })
    }
    ws.serializeAttachment({ ...state, credits: state.credits - 1, at: now })
    const id = state.id
    if (!message || message.type === 'join') return send(ws, { type: 'error', message: '无效操作' })
    if (message.type === 'chat') return this.chat(room, ws, id, message.text)
    if (message.type === 'leave') {
      ws.serializeAttachment(null)
      send(ws, { type: 'left' })
      ws.close(4001)
      room.seats = room.seats.filter(s => s.id !== id)
      if (!room.seats.length) return this.destroy()
      this.sync(room)
      return this.save(room)
    }
    const conflict = () => {
      send(ws, { type: 'error', message: '房间状态已更新，请重试' })
      this.project(room, ws, id)
    }
    if (message.version !== room.version) return conflict()
    const engine = gameFor(room.gameId)
    try {
      if (message.type === 'pack') {
        if (!engine.selectPack || !isWordPackGame(room.gameId)) throw new Error('这个游戏不支持词包')
        if (room.host !== id || room.game.phase !== 'waiting') throw new Error('仅房主可在等待室选择词包')
        const pack = await loadPack(this.env.DB, message.id, room.gameId).catch(() => {
          throw new Error('暂时无法读取工坊，请稍后再试')
        })
        // D1 yields control to other room events. Never apply a stale selection.
        if (this.room !== room || ws.deserializeAttachment()?.id !== id) return
        if (message.version !== room.version) return conflict()
        if (!pack) throw new Error('词包不存在或暂未公开，请重新选择')
        room.game = engine.selectPack(room.game, pack, id, room.host)
      } else {
        room.game = engine.act(room.game, message, id, room.host, gamePlayers(room))
      }
    } catch (error) {
      return send(ws, { type: 'error', message: error instanceof Error ? error.message : '操作失败' })
    }
    this.save(room)
  }

  private disconnect(room: Snapshot, seats: Seat[]) {
    for (const seat of seats) seat.offlineAt = Date.now()
    // 倒计时可能要求参与者全部在线，断线时就要重新判断。
    if (room.game.nextSyncAt != null) this.sync(room)
    this.save(room)
  }

  webSocketClose(ws: WebSocket) {
    const room = this.room
    const id = ws.deserializeAttachment()?.id
    ws.close()
    const seat = room?.seats.find(s => s.id === id)
    if (room && seat && seat.offlineAt === null) this.disconnect(room, [seat])
  }

  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws)
  }

  private async destroy() {
    this.room = undefined
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState === WebSocket.OPEN) reject(ws, '房间已关闭')
    }
    await this.ctx.storage.deleteAll()
  }

  alarm() {
    const room = this.room
    if (!room) return
    const now = Date.now()
    if (now >= room.expires) return this.destroy()
    room.alarm = 0
    const hasOnline = room.seats.some(s => s.offlineAt === null)
    const gameDue = room.game.nextSyncAt != null && room.game.nextSyncAt <= now
    const graceExpired = room.seats.some(s => s.offlineAt !== null && now - s.offlineAt >= GRACE)
    // 重连或重置可能取消了原来的计时。空唤醒不应让玩家的操作因版本变化而失效。
    if (!hasOnline || (!gameDue && !graceExpired)) {
      this.scheduleAlarm(room, now, hasOnline)
      this.ctx.storage.kv.put('room', room)
      return
    }
    const timeout = room.game.phase === 'playing' ? RESERVE_SEAT : GRACE
    room.seats = room.seats.filter(s => s.offlineAt === null || now - s.offlineAt < timeout)
    this.sync(room)
    this.save(room, false)
  }
}
