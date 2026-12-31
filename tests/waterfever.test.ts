import assert from 'node:assert/strict'
import test from 'node:test'
import { Round } from '../shared/games/waterfever.ts'
import { scoreResult } from '../server/games/waterfever/index.ts'

test('水中套圈 · 先结算第 4 环再开启 FEVER，连击最多四倍', () => {
  const round = new Round()
  assert.equal(round.remaining, 90)
  assert.equal(round.multiplier, 1)
  assert.equal(round.catchRing(250), 250)
  assert.equal(round.catchRing(100), 200)
  assert.equal(round.catchRing(150), 450)
  assert.equal(round.energy, 3)
  assert.equal(round.catchRing(100), 400)
  assert.equal(round.feverRemaining, 12)
  assert.equal(round.energy, 0)
  assert.equal(round.catchRing(100), 800)
  assert.equal(round.score, 2100)
  assert.equal(round.combo, 5)
  assert.equal(round.multiplier, 8)
})

test('水中套圈 · 8 秒时断连，FEVER 在 12 秒时结束', () => {
  const round = new Round()
  for (let i = 0; i < 4; i++) round.catchRing(100)
  round.advance(7.5)
  assert.equal(round.combo, 4)
  round.advance(0.5)
  assert.equal(round.combo, 0)
  assert.equal(round.feverRemaining, 4)
  assert.equal(round.catchRing(150), 300)
  round.advance(4)
  assert.equal(round.catchRing(100), 200)
  assert.equal(round.feverRemaining, 0)
  round.catchRing(100)
  round.catchRing(100)
  assert.equal(round.feverRemaining, 12)
})

test('水中套圈 · 集齐 12 环只奖励一次，超时后不能得分', () => {
  const complete = new Round()
  complete.advance(10)
  for (let i = 0; i < 12; i++) complete.catchRing(100)
  assert.equal(complete.jackpot, true)
  assert.equal(complete.score, 1000 + 8 * 800 + 3000)
  complete.advance(20)
  assert.equal(complete.remaining, 80)
  assert.equal(complete.catchRing(100), 0)
  assert.equal(complete.caught, 12)
  assert.equal(scoreResult({ elapsed: complete.elapsed, catches: complete.catches }), complete.score)
  assert.equal(scoreResult({ elapsed: 90, catches: complete.catches }), null)
  assert.equal(scoreResult({ elapsed: 10, catches: [...complete.catches, complete.catches[0]] }), null)

  const timed = new Round()
  timed.catchRing(250)
  timed.advance(91)
  assert.equal(timed.remaining, 0)
  assert.equal(timed.catchRing(100), 0)
  assert.equal(timed.score, 250)
  assert.equal(timed.jackpot, false)
})

test('水中套圈 · 榜单按套中顺序重算连击和 FEVER，不采用上报的总分', () => {
  const catches = [
    { at: 1, points: 250 }, { at: 1, points: 100 }, { at: 2, points: 150 }, { at: 4, points: 100 },
    { at: 12, points: 150 }, { at: 16, points: 100 },
  ]
  assert.equal(scoreResult({ elapsed: 90, catches, score: 99999 }), 250 + 200 + 450 + 400 + 300 + 200)
  assert.equal(scoreResult({ elapsed: 16, catches }), null)
})

test('水中套圈 · 榜单拒绝零分、非法立柱和无效的套中时刻', () => {
  const valid = { at: 1, points: 100 }
  assert.equal(scoreResult({ elapsed: 90, catches: [] }), null)
  assert.equal(scoreResult({ elapsed: 90, catches: [{ at: 0.1, points: 100 }] }), null)
  for (const invalid of [null, { at: 2, points: 200 }, { at: 0.5, points: 100 }, { at: 90, points: 100 }]) {
    assert.equal(scoreResult({ elapsed: 90, catches: [valid, invalid] }), null)
  }
})
