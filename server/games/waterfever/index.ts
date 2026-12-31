import {
  CONTACT_SECONDS, PEG_POINTS, RING_COUNT, ROUND_SECONDS, Round, type WaterfeverResult,
} from '../../../shared/games/waterfever.ts'

function validCatches(catches: unknown): catches is WaterfeverResult['catches'] {
  if (!Array.isArray(catches) || !catches.length || catches.length > RING_COUNT) return false
  // 同一帧可以套中多个圆环，按上报顺序结算。
  return catches.every((event, i) => Number.isFinite(event?.at)
    && event.at >= (i ? catches[i - 1].at : CONTACT_SECONDS)
    && event.at < ROUND_SECONDS && PEG_POINTS.includes(event.points))
}

// 单机物理过程在浏览器内运行。这里检查计分事件并重算成绩，无法证明每次碰撞真实发生。
export function scoreResult(result: unknown): number | null {
  if (!result || typeof result !== 'object') return null
  const { elapsed, catches } = result as Partial<WaterfeverResult>
  if (!validCatches(catches)) return null
  const round = new Round()
  for (const event of catches) {
    round.advanceTo(event.at)
    round.catchRing(event.points)
  }
  const end = round.jackpot ? round.elapsed : ROUND_SECONDS
  return elapsed === end ? round.score : null
}
