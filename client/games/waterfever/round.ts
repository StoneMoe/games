export const JACKPOT_POINTS = 3000

// Only the physics engine reports catches. This clock advances during active play.
export class Round {
  score = 0
  caught = 0
  combo = 0
  elapsed = 0
  lastCatch = -Infinity
  feverUntil = 0

  readonly ringCount: number

  constructor(ringCount: number) {
    this.ringCount = ringCount
  }

  get remaining() { return 90 - this.elapsed }
  get energy() { return this.caught % 4 }
  get feverRemaining() { return Math.max(0, this.feverUntil - this.elapsed) }
  get multiplier() {
    return Math.min(4, Math.max(1, this.combo)) * (this.feverRemaining > 0 ? 2 : 1)
  }
  get jackpot() { return this.caught === this.ringCount }
  get over() { return this.remaining === 0 || this.jackpot }

  advance(seconds: number) {
    if (this.over) return
    this.elapsed = Math.min(90, this.elapsed + seconds)
    if (this.elapsed - this.lastCatch >= 8) this.combo = 0
  }

  catchRing(basePoints: number) {
    if (this.over) return 0
    this.combo++
    this.lastCatch = this.elapsed
    const points = basePoints * this.multiplier
    this.score += points
    this.caught++
    // A new FEVER applies to subsequent catches, never retroactively.
    if (this.jackpot) this.score += JACKPOT_POINTS
    else if (this.energy === 0) this.feverUntil = this.elapsed + 12
    return points
  }
}
