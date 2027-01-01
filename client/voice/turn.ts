import type { TurnLease, VoiceEvent, VoiceRequest } from '../../shared/voice'

type TurnReply = Extract<VoiceEvent, { action: 'turn' }>

// 同一玩家可能同时与七人协商。所有连接共用本次加入语音的短期凭据。
export function createTurnClient(send: (message: VoiceRequest) => boolean) {
  let lease: TurnLease | null = null
  let pending: {
    self: string; to: string; started: number; timer: number
    result: Promise<TurnLease | null>
    resolve: (value: TurnLease | null) => void
  } | undefined

  function reset() {
    lease = null
    if (!pending) return
    window.clearTimeout(pending.timer)
    pending.resolve(null)
    pending = undefined
  }

  async function get(self: string, to: string) {
    const started = performance.now()
    if (lease && started < lease.renewAt) return lease
    if (pending) return pending.result
    if (!send({ type: 'voice', action: 'turn', self, to })) return null
    let resolve!: (value: TurnLease | null) => void
    const result = new Promise<TurnLease | null>(done => { resolve = done })
    const timer = window.setTimeout(reset, 10_000)
    pending = { self, to, started, timer, result, resolve }
    return result
  }

  function receive({ self, to, iceServers, ttl }: TurnReply) {
    if (!pending || pending.self !== self || pending.to !== to) return
    window.clearTimeout(pending.timer)
    const renewAt = pending.started + (ttl - 120) * 1000
    lease = iceServers ? { iceServers, renewAt } : null
    pending.resolve(lease)
    pending = undefined
  }
  return { get, receive, reset }
}
