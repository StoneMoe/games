// 只在玩家操作后启用 Web Audio。用短促的噪声和衰减音模拟纸牌、木块与筹码。
export function createSounds() {
  let context: AudioContext | undefined
  function enable() {
    if (!window.AudioContext) return
    try {
      context ??= new AudioContext()
      if (context.state === 'suspended') void context.resume().catch(() => { })
    } catch { /* 无可用音频设备时仍可正常入座。 */ }
  }
  function mute() {
    void context?.close().catch(() => { })
    context = undefined
  }
  function play(effect: 'deal' | 'turn' | 'tap' | 'chips' | 'win') {
    const ctx = context
    if (!ctx) return
    const tick = (freq: number, delay: number, life: number) => {
      const at = ctx.currentTime + delay
      const gain = ctx.createGain()
      const tone = ctx.createOscillator()
      tone.frequency.setValueAtTime(freq, at)
      tone.frequency.exponentialRampToValueAtTime(freq * .89, at + life)
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(.062, at + .004)
      gain.gain.exponentialRampToValueAtTime(.0001, at + life)
      tone.connect(gain).connect(ctx.destination)
      tone.start(at)
      tone.stop(at + life)
    }
    if (effect === 'deal') {
      const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * .12), ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() - .5) * Math.sin(Math.PI * i / data.length) * .027
      for (const offset of [0, .09, .18]) {
        const noise = ctx.createBufferSource()
        noise.buffer = buffer
        noise.connect(ctx.destination)
        noise.start(ctx.currentTime + offset)
      }
    } else if (effect === 'chips') {
      tick(1270, 0, .085)
      tick(1880, .06, .09)
    } else if (effect === 'turn') tick(759, 0, .33)
    else if (effect === 'win') {
      tick(757, 0, .55)
      tick(1136, 0, .82)
    } else tick(460, 0, .087)
  }
  return { enable, play, mute, dispose: mute }
}
