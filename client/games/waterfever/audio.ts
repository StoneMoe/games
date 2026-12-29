import type { CelebrationKind } from './effects.ts'

export function createAudio() {
  let context: AudioContext | undefined;
  let enabled = true;
  let lastJet = -Infinity;

  function unlock() {
    if (!enabled || !globalThis.AudioContext) return;
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') context.resume().catch(() => {});
    } catch { /* Web Audio may be unavailable even when WebGL works. */ }
  }

  function pause() {
    if (context?.state === 'running') context.suspend().catch(() => {});
  }

  function reset() {
    // Also stop sounds scheduled in advance by a previous round.
    context?.close().catch(() => {});
    context = undefined;
    lastJet = -Infinity;
  }

  function toggle() {
    enabled = !enabled;
    if (!enabled) reset();
    return enabled;
  }

  function tone(frequency: number, when: number, duration: number, type: OscillatorType = 'sine', volume = 0.05) {
    if (!enabled || !context) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, when);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(volume, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, when + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(when);
    oscillator.stop(when + duration + 0.02);
  }

  function score(combo = 1) {
    if (!context) return;
    const start = context.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => tone(n * (1 + Math.min(combo, 5) * 0.06), start + i * 0.07, 0.3));
  }

  function jackpot() {
    if (!context) return;
    const start = context.currentTime;
    [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((n, i) => tone(n, start + i * 0.12, 0.45, 'triangle', 0.07));
  }

  function jet() {
    if (!context || context.currentTime - lastJet < 0.1) return;
    lastJet = context.currentTime;
    tone(120 + Math.random() * 170, context.currentTime, 0.12, 'sine', 0.025);
  }
  function reelStop(index: number, kind: CelebrationKind) {
    if (!context) return;
    const now = context.currentTime;
    tone(70 + index * 18, now, 0.3, 'sine', 0.16);
    tone(440 * 2 ** (index / 3), now, 0.2, 'triangle', 0.09);
    if (index !== 2) return;
    const root = kind === 'jackpot' ? 523 : 440;
    [1, 1.25, 1.5, 2].forEach(ratio => tone(root * ratio, now, 0.8, 'triangle', 0.035));
    jackpot();
  }
  return { unlock, score, jackpot, reelStop, jet, toggle, pause, reset, dispose: reset };
}
