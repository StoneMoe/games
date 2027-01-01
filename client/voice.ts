import { onBeforeUnmount, reactive, watch } from 'vue'
import type { VoicePeer } from '../shared/voice'
import { listenVoice, room, sendLive } from './socket'
import { createVoiceAudio, type VoiceAudio } from './voice/audio'
import { createPeer, type PeerStatus } from './voice/peer'
import { createTurnClient } from './voice/turn'

export function useVoice() {
  const voice = reactive({
    supported: !!(window.isSecureContext && window.RTCPeerConnection && window.AudioContext),
    joined: false,
    mic: 'off' as 'off' | 'requesting' | 'on',
    error: '',
    peers: new Map<string, PeerStatus>(),
    speaking: new Set<string>(),
    join, leave, toggleMic,
  })
  const connections = new Map<string, ReturnType<typeof createPeer>>()
  const turn = createTurnClient(sendLive)
  let audio: VoiceAudio | undefined
  let microphone: MediaStreamTrack | null = null
  let monitor: ReturnType<VoiceAudio['attach']> | undefined
  let confirmed = false

  function setMicrophone(track: MediaStreamTrack | null) {
    monitor?.detach()
    microphone?.stop()
    microphone = track
    monitor = track ? audio!.attach(room.value!.me, track, true) : undefined
    voice.mic = track ? 'on' : 'off'
    for (const peer of connections.values()) peer.setMicrophone(track)
  }

  async function toggleMic() {
    const current = audio
    if (!current || voice.mic === 'requesting') return
    if (microphone) return setMicrophone(null)
    voice.mic = 'requesting'
    voice.error = ''
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      const [track] = stream.getAudioTracks()
      // 授权框可能在退出语音或重新入座之后才关闭。
      if (current !== audio) return track.stop()
      track.onended = () => {
        if (microphone !== track) return
        setMicrophone(null)
        voice.error = '麦克风已断开，当前只听。'
      }
      setMicrophone(track)
    } catch {
      if (current !== audio) return
      setMicrophone(null)
      voice.error = '无法开麦，请检查麦克风和浏览器权限。当前只听。'
    }
  }

  function syncPeers(self: string, peers: VoicePeer[]) {
    for (const [session, connection] of connections) {
      if (peers.some(peer => peer.session === session)) continue
      connection.close()
      connections.delete(session)
      voice.peers.delete(connection.id)
    }
    for (const peer of peers) {
      const connection = connections.get(peer.session)
      if (connection) connection.move(peer.position)
      else connect(self, peer)
    }
  }

  function connect(self: string, peer: VoicePeer) {
    const { id, session } = peer
    voice.peers.set(id, 'connecting')
    try {
      connections.set(session, createPeer(self, peer, {
        audio: audio!, microphone,
        turn: () => turn.get(self, session),
        status: status => voice.peers.set(id, status),
        send: signal => sendLive({ type: 'voice', action: 'signal', to: session, signal }),
      }))
    } catch {
      voice.peers.set(id, 'failed')
    }
  }

  function join(mic: boolean) {
    if (!room.value?.voice || audio || !voice.supported) return
    voice.error = ''
    try {
      audio = createVoiceAudio(voice.speaking)
    } catch {
      voice.error = '无法播放语音，请检查音频设备。'
      return
    }
    const current = audio
    void audio.resume().catch(() => {
      if (current !== audio) return
      leave()
      voice.error = '无法播放语音，请重新加入。'
    })
    if (!sendLive({ type: 'voice', action: 'join', mode: room.value.voice })) return reset()
    voice.joined = true
    if (mic) void toggleMic()
  }

  function reset() {
    if (!audio) return
    for (const peer of connections.values()) peer.close()
    connections.clear()
    turn.reset()
    voice.peers.clear()
    setMicrophone(null)
    audio.close()
    audio = undefined
    confirmed = false
    voice.joined = false
    voice.error = ''
  }
  function leave() {
    if (voice.joined) sendLive({ type: 'voice', action: 'leave' })
    reset()
  }

  const unsubscribe = listenVoice(event => {
    if (!event) return reset()
    if (!audio) return
    if (event.action === 'turn') return turn.receive(event)
    if (event.action === 'error') {
      if (!confirmed) reset()
      voice.error = event.message
    } else if (event.action === 'peers') {
      confirmed = true
      syncPeers(event.self, event.peers)
    } else {
      connections.get(event.from)?.receive(event.signal)
    }
  })
  // 切换语音范围时，先让玩家确认新的听众，再重新加入。
  watch(() => room.value?.voice, reset, { flush: 'sync' })
  window.addEventListener('pagehide', leave)
  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', leave)
    unsubscribe()
    leave()
  })
  return voice
}
