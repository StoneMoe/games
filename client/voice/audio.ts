import type { VoicePeer } from '../../shared/voice'

export function createVoiceAudio(speaking: Set<string>) {
  const context = new AudioContext({ latencyHint: 'interactive' })
  const meters = new Map<string, { analyser: AnalyserNode; lastHeard: number }>()
  const samples = new Float32Array(1024)

  // 在本机判断谁在说话，避免通过房间连接持续广播音量。
  const timer = window.setInterval(() => {
    const now = performance.now()
    for (const [id, meter] of meters) {
      meter.analyser.getFloatTimeDomainData(samples)
      let energy = 0
      for (const sample of samples) energy += sample * sample
      if (energy / samples.length > 0.0001) meter.lastHeard = now
      if (now - meter.lastHeard < 300) speaking.add(id)
      else speaking.delete(id)
    }
  }, 100)

  function attach(id: string, track: MediaStreamTrack, local = false) {
    const stream = new MediaStream([track])
    const source = context.createMediaStreamSource(stream)
    const analyser = context.createAnalyser()
    analyser.fftSize = samples.length
    source.connect(analyser)
    meters.set(id, { analyser, lastHeard: -Infinity })
    // Chromium 需要媒体元素驱动远端音轨解码。只经 Web Audio 播放，避免重音和本地回声。
    let receiver: HTMLAudioElement | undefined
    if (!local) {
      receiver = new Audio()
      receiver.muted = true
      receiver.autoplay = true
      receiver.srcObject = stream
      analyser.connect(context.destination)
    }
    let panner: PannerNode | undefined

    function move(position: VoicePeer['position']) {
      if (!position) return
      if (!panner) {
        panner = new PannerNode(context, {
          panningModel: 'HRTF', distanceModel: 'linear', refDistance: 0, maxDistance: 1,
        })
        analyser.disconnect()
        analyser.connect(panner).connect(context.destination)
      }
      panner.positionX.value = position.x
      panner.positionY.value = position.y
      panner.positionZ.value = position.z
    }

    function detach() {
      if (receiver) receiver.srcObject = null
      meters.delete(id)
      speaking.delete(id)
      source.disconnect()
      analyser.disconnect()
      panner?.disconnect()
    }
    return { move, detach }
  }

  function close() {
    window.clearInterval(timer)
    speaking.clear()
    void context.close()
  }
  return { attach, close, resume: () => context.resume() }
}

export type VoiceAudio = ReturnType<typeof createVoiceAudio>
