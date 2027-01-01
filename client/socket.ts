import { ref, shallowRef } from 'vue'
import type { ChatMessage, ClientMessage, RoomAction, Identity, RoomView, ServerMessage } from '../shared/protocol'
import type { PackGameId, RoomGameId } from '../shared/catalog'
import type { VoiceEvent, VoiceRequest } from '../shared/voice'

export const toast = ref('')
let toastTimer = 0
export function notify(text: string) {
  window.clearTimeout(toastTimer)
  toast.value = text
  toastTimer = window.setTimeout(() => { toast.value = '' }, 3600)
}

export function uuid() {
  // Non-HTTPS LAN previews lack randomUUID(), but getRandomValues still works.
  if (crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  return [...bytes].map((v, i) => ([4,6,8,10].includes(i) ? '-' : '') + v.toString(16).padStart(2,'0')).join('')
}

export function shareLink(key: 'room' | 'pack', value: string, game?: PackGameId) {
  const link = new URL('/', location.origin)
  link.searchParams.set(key, value)
  if (key === 'room' && room.value) link.searchParams.set('game',room.value.gameId)
  if (key === 'pack' && game) link.searchParams.set('game', game)
  return link.href
}

export async function copyLink(link: string) {
  try {
    await navigator.clipboard.writeText(link)
    notify('链接已复制，发给朋友吧！')
  } catch {
    window.prompt('复制下面的链接发给朋友', link)
  }
}


export const room = shallowRef<RoomView>()
export const chatMessages = shallowRef<(ChatMessage & { seq: number })[]>([])
let chatSequence = 0
export const connecting = ref(false)
export const sending = ref(false)
export const invite = ref(new URL(location.href).searchParams.get('room')?.match(/^\d{6}$/)?.[0] ?? '')
let socket: WebSocket | undefined
let timeout = 0, retry = 0, pulse = 0, failures = 0
let selectedPack: string | undefined
let session: { code: string; player: Identity } | undefined
let voiceHandler: ((event?: VoiceEvent) => void) | undefined

// 重连时桌面仍然挂载。旧连接结束时立即通知语音组件释放麦克风。
export function listenVoice(handler: (event?: VoiceEvent) => void) {
  voiceHandler = handler
  return () => { voiceHandler = undefined }
}

function stop() {
  window.clearTimeout(timeout)
  window.clearTimeout(retry)
  window.clearInterval(pulse)
  const old = socket
  socket = undefined
  old?.close()
  voiceHandler?.()
  sending.value = false
}
function clearRoom() {
  const wasSeated = !!room.value
  stop()
  room.value = undefined
  chatMessages.value = []
  session = undefined
  selectedPack = undefined
  failures = 0
  connecting.value = false
  sessionStorage.removeItem('table')
  if (wasSeated) history.replaceState(null, '', '/')
}

export function sendLive(message: VoiceRequest | { type: 'chat'; text: string }) {
  if (!room.value || connecting.value || socket?.readyState !== WebSocket.OPEN) return false
  socket.send(JSON.stringify(message))
  return true
}

export function sendChat(text: string) {
  return sendLive({ type: 'chat', text })
}

export function send(action: RoomAction) {
  if (action.type === 'leave' && (connecting.value || !room.value)) {
    clearRoom()
    return
  }
  if (!room.value || !socket || socket.readyState !== WebSocket.OPEN || sending.value || connecting.value) return
  if (action.type === 'leave') voiceHandler?.()
  socket.send(JSON.stringify({ ...action, version: room.value.version }))
  sending.value = true
  window.clearTimeout(timeout)
  timeout = window.setTimeout(() => socket?.close(), 12_000)
}

function connect() {
  stop()
  if (!session) return
  connecting.value = true
  const { code, player } = session
  const url = new URL('/api/rooms/' + code + '/ws', location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = new WebSocket(url)
  socket = ws
  let lastSeen = Date.now()
  timeout = window.setTimeout(() => ws.close(), 12_000)
  ws.onopen = () => {
    if (ws !== socket) return
    ws.send(JSON.stringify({ type: 'join', ...player }))
    pulse = window.setInterval(() => {
      if (Date.now() - lastSeen > 90_000) ws.close()
      else if (ws.readyState === WebSocket.OPEN) ws.send('ping')
    }, 35_000)
  }
  ws.onmessage = ({ data }) => {
    if (ws !== socket) return
    lastSeen = Date.now()
    if (data === 'pong') return
    const event: ServerMessage = JSON.parse(data)
    // 聊天和语音消息不代表正在提交的游戏操作已完成。
    if (event.type === 'voice') return voiceHandler?.(event)
    if (event.type === 'chatError') return notify(event.message)
    if (event.type === 'chat') {
      chatMessages.value = [...chatMessages.value, { ...event, seq: ++chatSequence }].slice(-100)
      return
    }
    window.clearTimeout(timeout)
    sending.value = false
    if (event.type === 'error') {
      notify(event.message)
      if (event.fatal) clearRoom()
      return
    }
    if (event.type === 'left') return clearRoom()
    failures = 0
    const first = !room.value
    room.value = event.room
    connecting.value = false
    if (first) {
      invite.value = ''
      sessionStorage.setItem('table', JSON.stringify(session))
      history.replaceState(null, '', shareLink('room', code))
      if (selectedPack && event.room.me === event.room.host) send({ type: 'pack', id: selectedPack })
      selectedPack = undefined
    }
  }
  ws.onclose = event => {
    if (ws !== socket) return
    stop()
    if ([4000,4001].includes(event.code) || (!room.value && failures >= 2)) {
      notify('未能连接房间，请检查房间号或网络后重试')
      return clearRoom()
    }
    connecting.value = true
    retry = window.setTimeout(connect, Math.min(1000 * 2 ** failures++, 12_000))
  }
}

export function resume() {
  if (!invite.value) return
  let saved
  try {
    saved = JSON.parse(sessionStorage.getItem('table') || 'null')
  } catch {
    return
  }
  if (saved?.code === invite.value && saved.player?.token) {
    session = saved
    connect()
  }
}
export async function enter(gameId: RoomGameId, name: string, avatar: number, code?: string, pack?: string) {
  if (!name.trim()) return notify('先起个昵称吧')
  if (connecting.value) return
  const player = { name: name.trim(), avatar, token: uuid() }
  connecting.value = true
  try {
    if (!code) {
      const response = await fetch('/api/rooms', {
        method: 'POST', body: JSON.stringify({ ...player, gameId }),
        headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(12_000),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message)
      code = data.code as string
      selectedPack = pack
    }
    session = { player, code }
    connect()
  } catch (e) {
    clearRoom()
    notify(e instanceof Error && /[\u4e00-\u9fa5]/.test(e.message) ? e.message : '无法连接服务器，请稍后再试')
  }
}
window.addEventListener('online', () => {
  if (session && connecting.value) connect()
})
window.addEventListener('pageshow', event => {
  if (event.persisted && session) connect()
})
