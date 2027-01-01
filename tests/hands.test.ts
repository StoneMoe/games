import assert from 'node:assert/strict'
import test from 'node:test'
import { createDeck } from '../server/games/holdem/hands.ts'
import { evaluate } from '../shared/games/holdem-hands.ts'
import type { Card } from '../shared/games/holdem.ts'

const cards = (s: string) => s.split(' ') as Card[]
const hand = (s: string) => evaluate(cards(s))

test('洗牌保留四个花色各十三张牌，返回独立牌堆', () => {
  const expected = [...'shdc'].flatMap(s => [...'23456789TJQKA'].map(r => r + s)).sort()
  const first = createDeck()
  first.pop()
  for (let i = 0; i < 20; i++) assert.deepEqual(createDeck().sort(), expected)
})

test('德州牌型严格递增，评牌保留原输入与五张最优牌', () => {
  const cases = [
    ['高牌', 'Ah Kd Qc Js 9s 7h 4c'],
    ['一对', '2h 2s As Kc Qd 8d 4c'],
    ['两对', '3h 3s 2d 2c Ah 9d 7c'],
    ['三条', '2s 2h 2c 4d Qh 8c As'],
    ['顺子', 'As 2h 3c 4d 5s 7h 8s'],
    ['同花', '2s 3s 4s 5s 7s 8h Ad'],
    ['葫芦', '2s 2h 2d 3h 3d Qs Ac'],
    ['四条', '2s 2h 2d 2c 3s 4h 5d'],
    ['同花顺', 'As 2s 3s 4s 5s 6h 7h'],
    ['皇家同花顺', 'Qh Kh Jh Th Ah 5s 3c'],
  ]
  let previous = -1
  for (const [name, s] of cases) {
    const source = cards(s)
    const result = evaluate(source)
    assert.equal(result.name, name)
    assert.ok(result.score > previous)
    assert.deepEqual(source, cards(s))
    assert.equal(result.best.length, 5)
    assert.ok(result.best.every(c => source.includes(c)))
    assert.equal(evaluate(result.best).score, result.score)
    assert.equal(evaluate(source.reverse()).score, result.score)
    previous = result.score
  }
})

test('顺子能从 A 起或 A 收尾，不能从 K 跨 A 接 2', () => {
  const wheel = hand('Ad 2h 3c 4d 5s')
  assert.deepEqual(wheel.best, cards('5s 4d 3c 2h Ad'))
  assert.ok(wheel.score < hand('Ad 2h 3c 4d 5s 6s').score)
  assert.deepEqual(hand('9s Th Ac Kh Jh Qh Kc').best, cards('Ac Kh Qh Jh Th'))
  assert.equal(hand('Ad 2h 3c 4d Ks').name, '高牌')
})

test('从两组三条、三组对子、七张同花选择最大组合', () => {
  assert.deepEqual(hand('8s Ah 8c As 8h Ad Jc').best, cards('Ah As Ad 8s 8c'))
  assert.deepEqual(hand('As Ah Ks Kh Qs Qh 2d').best, cards('As Ah Ks Kh Qs'))
  assert.deepEqual(hand('Ad Td 9d 7d 4d 3d 2d').best, cards('Ad Td 9d 7d 4d'))
})

test('同牌型比较主牌与所有踢脚，花色与落选牌均不破平局', () => {
  for (const [higher, lower] of [
    ['As Ks Qs 9s 6s', 'Ah Kh Qh 9h 5h'],
    ['As Ad Kh Qc 8h', 'Ac Ah Kd Qh 7s'],
    ['As Ad 3h 3c 4d', 'Ks Kc Qh Qc Ad'],
    ['As Ad 3h 3c 6d', 'Ac Ah 3s 3d 5c'],
    ['Ks Kc Kh Qh 6h', 'Ks Kc Kh Qd 4c'],
    ['3s 3c 3h 2d 2h', '2s 2c 2h Ad Ah'],
    ['9s 9c 9h 9d Jh', '9s 9c 9h 9d Th'],
  ]) assert.ok(hand(higher).score > hand(lower).score)
  assert.equal(hand('As Ks Qs 9s 6s').score, hand('Ah Kh Qh 9h 6h').score)
  const board = 'Ah Kd Qh Jh Tc'
  assert.equal(hand(board + ' 5s 2c').score, hand(board + ' 9h 8c').score)
  assert.deepEqual(hand(board + ' 5s 2c').best, cards(board))
})

test('拒绝重复牌、无效牌和超过可评范围的张数', () => {
  for (const input of ['As Ah Ks Ah Kc', 'As Ad Kz Qc Kc', 'As Ad Ks Qc 10d', 'As Ad Ks Qc', 'As Ad Ks Qc 9h 3s 6d 8d']) {
    assert.throws(() => hand(input), /有效扑克牌/)
  }
})
