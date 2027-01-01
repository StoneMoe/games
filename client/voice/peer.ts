import type { TurnLease, VoicePeer, VoiceSignal } from '../../shared/voice'
import type { VoiceAudio } from './audio'

export type PeerStatus = 'connecting' | 'relaying' | 'connected' | 'failed'

type PeerOptions = {
  audio: VoiceAudio
  microphone: MediaStreamTrack | null
  turn(): Promise<TurnLease | null>
  send(signal: VoiceSignal): void
  status(value: PeerStatus): void
}

const stun = { urls: 'stun:stun.cloudflare.com:3478' }

async function usesLocalRelay(pc: RTCPeerConnection) {
  const stats = await pc.getStats()
  for (const item of stats.values()) {
    if (item.type !== 'transport' || !item.selectedCandidatePairId) continue
    const pair = stats.get(item.selectedCandidatePairId)
    return stats.get(pair?.localCandidateId)?.candidateType === 'relay'
  }
  return false
}

export function createPeer(self: string, peer: VoicePeer, options: PeerOptions) {
  const pc = new RTCPeerConnection({ iceServers: [stun] })
  const connected = () => pc.connectionState === 'connected'
  // 双方按相同顺序比较会话标识，只有一方发起协商。
  const initiator = self < peer.session
  let microphone = options.microphone
  let sender: RTCRtpSender | undefined
  let position = peer.position
  let playback: ReturnType<VoiceAudio['attach']> | undefined
  let closed = false
  let retrying = false
  let retryTimer = 0, renewal = 0, timeout = window.setTimeout(fail, 20_000)

  function close() {
    closed = true
    window.clearTimeout(retryTimer)
    window.clearTimeout(renewal)
    window.clearTimeout(timeout)
    playback?.detach()
    playback = undefined
    pc.close()
  }
  function fail() {
    if (closed) return
    close()
    options.status('failed')
  }
  function checkConnection() {
    if (closed) return
    if (connected()) {
      window.clearTimeout(timeout)
      window.clearTimeout(retryTimer)
      timeout = retryTimer = 0
      retrying = false
      return options.status('connected')
    }
    if (!timeout) timeout = window.setTimeout(fail, 20_000)
    if (retrying || retryTimer || !pc.remoteDescription) return
    options.status('connecting')
    // 给短暂的网络抖动和仍在检查的直连候选留出时间。每次中断最多重试一次。
    if (initiator) retryTimer = window.setTimeout(restart, 5000)
  }
  pc.onconnectionstatechange = checkConnection
  pc.onicecandidate = ({ candidate }) => {
    if (!closed && candidate?.candidate) options.send({ type: 'ice', candidate: candidate.candidate })
  }
  pc.ontrack = ({ track }) => {
    if (closed || track.kind !== 'audio') return
    playback?.detach()
    playback = options.audio.attach(peer.id, track)
    playback.move(position)
  }

  async function renew() {
    // 两端的凭据可能先后到期。只有实际使用本地中继的一端负责触发续期。
    if (!await usesLocalRelay(pc) || closed) return
    if (initiator) restart()
    else options.send({ type: 'retry' })
  }
  async function configureTurn() {
    if (closed) return false
    const lease = await options.turn()
    if (closed || !lease) return false
    pc.setConfiguration({ iceServers: [stun, ...lease.iceServers] })
    window.clearTimeout(renewal)
    // 避免定时器取整后提前触发，又命中即将过期的缓存。
    renewal = window.setTimeout(renew, Math.ceil(lease.renewAt - performance.now()) + 100)
    return true
  }
  function restart() {
    if (closed || retrying || pc.signalingState !== 'stable') return
    retrying = true
    const recovering = !connected()
    if (recovering) options.status('relaying')
    pending = pending.then(async () => {
      if (!await configureTurn()) return checkConnection()
      if (recovering && connected()) return
      pc.restartIce()
      await describe()
    }).catch(checkConnection)
  }

  // 只听时也协商双向音频，之后开关麦只需替换本地音轨。
  async function describe() {
    if (!sender) {
      const audio = pc.getTransceivers()[0] ?? pc.addTransceiver('audio')
      audio.direction = 'sendrecv'
      sender = audio.sender
      await sender.replaceTrack(microphone)
    }
    await pc.setLocalDescription()
    if (closed) return
    const { type, sdp } = pc.localDescription!
    if (type === 'offer' || type === 'answer') options.send({ type, sdp })
  }
  async function answer(offer: RTCSessionDescriptionInit) {
    if (pc.remoteDescription) {
      retrying = true
      if (!connected()) options.status('relaying')
      // 只有对方拿到凭据时，也能通过对方的中继候选连通。
      await configureTurn()
    }
    if (closed) return
    await pc.setRemoteDescription(offer)
    if (!closed) await describe()
  }
  async function receiveDescription(signal: { type: 'offer' | 'answer'; sdp: string }) {
    if (signal.type !== (initiator ? 'answer' : 'offer')) return
    if (pc.signalingState !== (initiator ? 'have-local-offer' : 'stable')) return
    const media = signal.sdp.match(/^m=\S+/gm)
    if (media?.length !== 1 || media[0] !== 'm=audio') return fail()
    if (initiator) await pc.setRemoteDescription(signal)
    else await answer(signal)
    checkConnection()
  }
  async function receive(signal: VoiceSignal) {
    if (closed) return
    if (signal.type === 'retry') {
      // 对方选中的本地中继在本端可能显示为对端反射地址（prflx）。
      if (initiator && renewal) restart()
      return
    }
    if (signal.type !== 'ice') return receiveDescription(signal)
    // 重新协商时可能晚到上一轮的候选，丢弃该候选即可。
    await pc.addIceCandidate({ candidate: signal.candidate, sdpMLineIndex: 0 }).catch(() => {})
  }

  // 按 WebSocket 到达顺序处理，先应用远端描述再添加候选地址。
  let pending = initiator ? describe().catch(fail) : Promise.resolve()
  return {
    id: peer.id,
    receive(signal: VoiceSignal) {
      pending = pending.then(() => receive(signal)).catch(fail)
    },
    setMicrophone(track: MediaStreamTrack | null) {
      microphone = track
      if (!closed) void sender?.replaceTrack(track).catch(fail)
    },
    move(next: VoicePeer['position']) {
      position = next
      playback?.move(next)
    },
    close,
  }
}
