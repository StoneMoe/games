import type { VoiceEvent, VoiceMode, VoicePeer, VoiceRequest, VoiceSignal } from '../shared/voice.ts'
import { issueTurn, TURN_TTL, type TurnEnv } from './turn.ts'

type Pose = {
  x: number; y: number; z: number
  yaw: number // 从正前方 -Z 向右 +X 转过的弧度。
}

export type VoiceScope =
  | null
  | { mode: 'room' }
  | { mode: 'team'; teams: Record<string, string> }
  | { mode: 'nearby'; radius: number; positions: Record<string, Pose> }

export type VoiceEnv = TurnEnv & { TURN_LIMIT: RateLimit }

export type VoiceState = {
  voice?: {
    session: string
    mode: VoiceMode
    peers?: VoicePeer[]
    described: string[] // 已向哪些语音会话发过协商描述。通话范围改变时清除失效的记录。
    renewAfter?: number
  }
  voiceRate?: { at: number; credits: number }
  turnSource: string // 仅作为该连接的签发限流键，不进入座位视图或房间快照。
  nextTurnAt?: number
}

function relativePosition(listener: Pose, speaker: Pose, radius: number) {
  const x = speaker.x - listener.x
  const y = speaker.y - listener.y
  const z = speaker.z - listener.z
  if (Math.hypot(x, y, z) >= radius) return
  // 将声源转到听者的坐标系。客户端只需要相对方位和距离。
  const cos = Math.cos(listener.yaw), sin = Math.sin(listener.yaw)
  return { x: (x * cos + z * sin) / radius, y: y / radius, z: (z * cos - x * sin) / radius }
}

function peerFor(scope: NonNullable<VoiceScope>, me: string, { id, session }: VoicePeer): VoicePeer | undefined {
  if (scope.mode === 'room') return { id, session }
  if (scope.mode === 'team') {
    const team = scope.teams[me]
    if (team !== undefined && team === scope.teams[id]) return { id, session }
    return
  }
  const listener = scope.positions[me], speaker = scope.positions[id]
  if (!listener || !speaker) return
  const position = relativePosition(listener, speaker, scope.radius)
  if (position) return { id, session, position }
}

export function voicePeers(scope: VoiceScope, me: string, members: VoicePeer[]): VoicePeer[] {
  if (!scope) return []
  const peers = []
  for (const member of members) {
    if (member.id === me) continue
    const peer = peerFor(scope, me, member)
    if (peer) peers.push(peer)
  }
  return peers
}

function send(ws: WebSocket, event: VoiceEvent) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(event))
}

function fail(ws: WebSocket, message: string) {
  send(ws, { type: 'voice', action: 'error', message })
}

function participants(scope: VoiceScope, sockets: WebSocket[]) {
  const members = []
  for (const ws of sockets) {
    const state: (VoiceState & { id: string | null }) | null = ws.deserializeAttachment()
    if (!state?.voice || !state.id || ws.readyState !== WebSocket.OPEN) continue
    if (state.voice.mode !== scope?.mode) {
      // 玩家只同意过原来的通话范围。模式改变后需要重新加入。
      delete state.voice
      ws.serializeAttachment(state)
      continue
    }
    members.push({ id: state.id, session: state.voice.session, ws, state, voice: state.voice })
  }
  return members
}

// 名单和语音身份随连接休眠。座位、游戏规则或参与者变化时同步更新，信令按此名单转发。
export function syncVoice(scope: VoiceScope, sockets: WebSocket[]) {
  const members = participants(scope, sockets)
  for (const { id, session, ws, state, voice } of members) {
    const peers = voicePeers(scope, id, members)
    if (JSON.stringify(peers) === JSON.stringify(voice.peers)) continue
    voice.peers = peers
    voice.described = voice.described.filter(session => peers.some(peer => peer.session === session))
    ws.serializeAttachment(state)
    send(ws, { type: 'voice', action: 'peers', self: session, peers })
  }
}

function readSignal(signal: VoiceSignal): VoiceSignal | undefined {
  if (signal?.type === 'retry') return { type: 'retry' }
  if (signal?.type === 'ice') {
    const { candidate } = signal
    if (typeof candidate === 'string' && candidate && candidate.length <= 2048) return { type: 'ice', candidate }
  }
  if (signal?.type === 'offer' || signal?.type === 'answer') {
    const { type, sdp } = signal
    if (typeof sdp === 'string' && sdp && new TextEncoder().encode(sdp).length <= 16 * 1024) return { type, sdp }
  }
}

function relay(ws: WebSocket, state: VoiceState, sockets: WebSocket[], to: string, input: VoiceSignal) {
  const signal = readSignal(input)
  if (!signal) return fail(ws, '语音连接信息无效')
  if (!state.voice?.peers?.some(peer => peer.session === to)) return fail(ws, '对方不在通话范围内')
  const target = sockets.find(peer => peer.deserializeAttachment()?.voice?.session === to)
  if (!target) return fail(ws, '对方已离开语音')
  // 与浏览器约定相同的发起方，防止两次单向 offer 被当作已交换过连接描述。
  const expected = state.voice.session < to ? 'offer' : 'answer'
  if (signal.type === expected && /^m=audio /m.test(signal.sdp) && !state.voice.described.includes(to)) {
    state.voice.described.push(to)
    ws.serializeAttachment(state)
  }
  send(target, { type: 'voice', action: 'signal', from: state.voice.session, signal })
}

type TurnRequest = Extract<VoiceRequest, { action: 'turn' }>

function exchanged(ws: WebSocket, self: string, to: string) {
  if (ws.readyState !== WebSocket.OPEN) return false
  const state: VoiceState | null = ws.deserializeAttachment()
  return !!state?.voice && state.voice.session === self && state.voice.described.includes(to)
}

async function requestTurn(ws: WebSocket, state: VoiceState, request: TurnRequest, sockets: WebSocket[], env: VoiceEnv) {
  const { self, to } = request
  const deny = () => send(ws, { type: 'voice', action: 'turn', self, to, iceServers: null, ttl: 0 })
  const next = Math.max(state.voice?.renewAfter ?? 0, state.nextTurnAt ?? 0)
  if (!exchanged(ws, self, to) || Date.now() < next) return deny()
  const target = sockets.find(other => exchanged(other, to, self))
  if (!target) return deny()

  // 在异步调用前占用本连接的签发次数，反复退出再加入语音也不能重置。
  state.nextTurnAt = Date.now() + 30_000
  ws.serializeAttachment(state)
  const allowed = await env.TURN_LIMIT.limit({ key: state.turnSource }).catch(() => null)
  if (!allowed?.success) return deny()
  const iceServers = await issueTurn(env, self)
  // 查询用量和签发期间，玩家可能已换队、离开或被另一个页面接管。
  if (!iceServers || !exchanged(ws, self, to) || !exchanged(target, to, self)) return deny()
  const latest: VoiceState = ws.deserializeAttachment()
  latest.voice!.renewAfter = Date.now() + (TURN_TTL - 180) * 1000
  ws.serializeAttachment(latest)
  send(ws, { type: 'voice', action: 'turn', self, to, iceServers, ttl: TURN_TTL })
}

function allowVoice(state: VoiceState, action: VoiceRequest['action']) {
  // 满桌时要同时向七人发送描述和多个 ICE 候选。反复加入会让其他成员重建连接。
  const now = Date.now()
  const rate = state.voiceRate ?? { at: now, credits: 128 }
  const credits = Math.min(128, rate.credits + (now - rate.at) / 100)
  const cost = action === 'join' ? 12 : 1
  if (credits < cost) return false
  state.voiceRate = { at: now, credits: credits - cost }
  return true
}

export function handleVoice(ws: WebSocket, state: VoiceState, request: VoiceRequest, scope: VoiceScope, sockets: WebSocket[], env: VoiceEnv) {
  if (request.action === 'leave') {
    if (!state.voice) return
    delete state.voice
    ws.serializeAttachment(state)
    return syncVoice(scope, sockets)
  }
  if (!allowVoice(state, request.action)) return fail(ws, '语音操作太快，请稍等')
  // 游戏可能在点击加入与请求到达之间切换通话范围。
  if (request.action === 'join' && scope && request.mode === scope.mode) {
    state.voice = { session: crypto.randomUUID(), mode: scope.mode, described: [] }
    ws.serializeAttachment(state)
    return syncVoice(scope, sockets)
  }
  ws.serializeAttachment(state)
  if (request.action === 'turn') return requestTurn(ws, state, request, sockets, env)
  if (request.action === 'signal') return relay(ws, state, sockets, request.to, request.signal)
  fail(ws, '当前无法加入语音')
}
