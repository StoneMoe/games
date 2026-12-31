export const ROUND_SECONDS = 90
export const RING_COUNT = 12
export const CONTACT_SECONDS = 0.12
export const PEG_POINTS = [100, 250, 150] // 从左到右
export const JACKPOT_POINTS = 3000
export const COMBO_SECONDS = 8
export const FEVER_SECONDS = 12

export type WaterfeverResult = {
  elapsed: number // 从首次喷水开始计算的秒数，不含暂停和庆祝动画
  catches: { at: number; points: number }[] // 每次套中的时刻和立柱基础分
}

export class Round {
  score = 0
  readonly catches: WaterfeverResult['catches'] = []
  combo = 0
  elapsed = 0
  lastCatch = -Infinity
  feverUntil = 0

  get caught() { return this.catches.length }
  get remaining() { return ROUND_SECONDS - this.elapsed }
  get energy() { return this.caught % 4 }
  get comboRemaining() { return Math.max(0, COMBO_SECONDS - (this.elapsed - this.lastCatch)) }
  get comboMultiplier() { return Math.min(4, Math.max(1, this.combo)) }
  get feverRemaining() { return Math.max(0, this.feverUntil - this.elapsed) }
  get multiplier() {
    return this.comboMultiplier * (this.feverRemaining > 0 ? 2 : 1)
  }
  get jackpot() { return this.caught === RING_COUNT }
  get over() { return this.remaining === 0 || this.jackpot }

  advance(seconds: number) {
    this.advanceTo(this.elapsed + seconds)
  }

  // 服务端直接使用每次套中的时刻，避免用差值累加时的舍入误差改变连击判定。
  advanceTo(elapsed: number) {
    if (this.over) return
    this.elapsed = Math.min(ROUND_SECONDS, elapsed)
    if (this.comboRemaining === 0) this.combo = 0
  }

  catchRing(basePoints: number) {
    if (this.over) return 0
    this.combo++
    this.lastCatch = this.elapsed
    const points = basePoints * this.multiplier
    this.score += points
    this.catches.push({ at: this.elapsed, points: basePoints })
    // 新一轮 FEVER 从下一环起生效。
    if (this.jackpot) this.score += JACKPOT_POINTS
    else if (this.energy === 0) this.feverUntil = this.elapsed + FEVER_SECONDS
    return points
  }
}
