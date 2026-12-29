import { createPhysics, STEP, RING_COUNT, type Physics, type Ring, type Peg } from './physics.ts'
import { createScene, type TankScene } from './scene.ts'
import { createEffects, type Effects } from './effects.ts'
import { createAudio } from './audio.ts'
import { createJetPulses } from './jets.ts'
import { Round, JACKPOT_POINTS } from './round.ts'

const bestKey = 'games.waterfever.best'
const idleHint = '按下任意喷水键开始'

function readBest() {
  try {
    const score = Number(localStorage.getItem(bestKey))
    if (Number.isSafeInteger(score) && score > 0) return score
  } catch { /* Storage is optional. */ }
  return 0
}

export type GameState = Pick<Round, 'score' | 'caught' | 'remaining' | 'combo' | 'multiplier' | 'energy' | 'feverRemaining'> & {
  phase: 'loading' | 'idle' | 'playing' | 'paused' | 'finished'
  best: number
  feedback: string
}

type GameOptions = {
  container: HTMLElement
  canvas: HTMLCanvasElement
  banner: HTMLElement
  tank: HTMLElement
  gravity: () => { x: number; y: number; z: number }
  onState: (state: GameState) => void
}

export function createGame({ container, canvas, banner, tank, gravity, onState }: GameOptions) {
  const audio = createAudio()
  const jets = createJetPulses()
  let physics: Physics
  let scene: TankScene
  let effects: Effects
  let disposed = false
  let raf: number | undefined
  let lastFrame = 0
  let visualTime = 0
  let accumulator = 0
  let nextUpdate = 0
  let celebration = 0
  let best = readBest()
  let round = new Round(RING_COUNT)
  let feedback = ''

  let phase: GameState['phase'] = 'loading'

  function publish() {
    if (disposed) return
    const { score, caught, remaining, combo, multiplier, energy, feverRemaining } = round
    onState({ phase, score, best, caught, remaining, combo, multiplier, energy, feverRemaining, feedback })
  }

  function scoreRing(ring: Ring, peg: Peg) {
    if (phase !== 'playing' || round.over) return
    const points = round.catchRing(peg.points)
    if (round.score > best) {
      best = Math.max(readBest(), round.score)
      try { localStorage.setItem(bestKey, String(best)) }
      catch { /* The current session still keeps its high score. */ }
    }
    const p = scene.project(ring.body.translation())
    effects.burst(p.x, p.y, points, `#${ring.color.toString(16).padStart(6, '0')}`)
    audio.score(round.combo)
    feedback = `${round.combo > 1 ? round.combo + ' 连击 · ' : ''}套中 +${points}`
    if (round.jackpot) {
      const center = scene.project({ x: 0, y: 3.2, z: 0 })
      feedback = `集齐全部圆环，奖励 ${JACKPOT_POINTS} 分`
      effects.announce('JACKPOT', feedback)
      effects.celebrate('jackpot')
      effects.burst(center.x, center.y, JACKPOT_POINTS, '#ffdc91', true)
      audio.jackpot()
      // Use the effects clock. Slow frames must not cut the final reel short.
      celebration = 4.5
    } else if (round.energy === 0) {
      effects.announce('FEVER TIME', '得分翻倍')
      effects.celebrate('fever')
      audio.jackpot()
    } else if (round.combo > 1) {
      effects.announce(`${round.combo} COMBO`, `连击加成 ×${round.multiplier}`)
    }
    nextUpdate = 0
  }

  function fire(side: number) {
    if (disposed || round.over || (side !== 0 && side !== 1)) return
    const starting = phase === 'idle'
    if (starting) {
      physics.reset()
      phase = 'playing'
      lastFrame = performance.now()
      feedback = '每按一次，喷出一股水流'
    }
    if (phase !== 'playing') return
    audio.unlock()
    jets.fire(side)
    audio.jet()
    if (starting) publish()
  }

  function pause() {
    if (disposed || phase !== 'playing') return
    phase = 'paused'
    audio.pause()
    publish()
  }

  function resume() {
    if (disposed || phase !== 'paused') return
    phase = 'playing'
    lastFrame = performance.now()
    audio.unlock()
    publish()
  }

  function restart() {
    if (disposed || phase === 'loading') return
    jets.clear()
    effects.reset()
    audio.reset()
    physics.reset(true)
    round = new Round(RING_COUNT)
    accumulator = 0
    celebration = 0
    phase = 'idle'
    feedback = idleHint
    publish()
  }

  function frame(now: number) {
    if (disposed) return
    const elapsed = Math.max(0, (now - lastFrame) / 1000)
    lastFrame = now
    // Limit catch-up work on low-power devices without slowing the 90-second clock.
    const dt = phase === 'paused' ? 0 : Math.min(elapsed, 0.05)
    visualTime += dt
    if (phase === 'playing' && !round.over) {
      round.advance(elapsed)
      accumulator += dt
      while (accumulator >= STEP && !round.over) {
        physics.setGravity(gravity())
        physics.step(jets)
        accumulator -= STEP
      }
      if (round.over) jets.clear()
    }

    const fever = round.feverRemaining > 0
    scene.render(visualTime, jets, fever, phase === 'idle')
    effects.render(dt, fever, scene.nearMissArea())
    if (phase === 'playing') {
      if (celebration > 0) celebration = Math.max(0, celebration - dt)
      if (round.over && !celebration) phase = 'finished'
      if (phase === 'finished' || now >= nextUpdate) {
        nextUpdate = now + 100
        publish()
      }
    }
    if (!disposed) raf = requestAnimationFrame(frame)
  }

  function dispose() {
    if (disposed) return
    disposed = true
    if (raf !== undefined) cancelAnimationFrame(raf)
    audio.dispose()
    effects?.dispose()
    scene?.dispose()
    physics?.world.free()
  }

  async function init() {
    try {
      publish()
      const simulation = await createPhysics(scoreRing, () => {
        if (!round.over) effects.nearMiss()
      })
      if (disposed) {
        simulation.world.free()
        return
      }
      physics = simulation
      effects = createEffects(canvas, banner, tank, audio.reelStop)
      scene = createScene(container, physics)
      phase = 'idle'
      feedback = idleHint
      lastFrame = performance.now()
      raf = requestAnimationFrame(frame)
      publish()
    } catch (error) {
      dispose()
      throw error
    }
  }

  function toggleSound() {
    if (disposed) return false
    const enabled = audio.toggle()
    if (enabled && phase === 'playing') audio.unlock()
    return enabled
  }

  return { ready: init(), fire, pause, resume, restart, toggleSound, dispose }
}
