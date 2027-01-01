import type { Card } from '../../shared/games/holdem.ts'
import { evaluate, type Hand } from '../../shared/games/holdem-hands.ts'
import { rankLabel, suitOf } from './cards.ts'

type HandHint = { name: string; points: string; detail: string; best: Card[] }

function startingHand([a, b]: Card[]): HandHint {
  const first = rankLabel(a), second = rankLabel(b)
  if (first === second) {
    return { name: '起手对子', points: '两张 ' + first, detail: '两张底牌点数相同，已经有一对。', best: [] }
  }
  const detail = a[1] === b[1]
    ? '两张底牌都是' + suitOf(a).label + '，凑齐五张同花色的牌才是同花。'
    : '两张底牌点数不同。发出前三张公共牌后，就能选出最佳五张。'
  return { name: '起手牌', points: first + ' 和 ' + second, detail, best: [] }
}

function describe({ name, best }: Hand) {
  // 评牌时已将对子、三条等放在前面。顺子从大到小排列，A 作 1 时排在最后。
  const [first, , third, fourth, last] = best.map(rankLabel)
  const suit = suitOf(best[0]).label
  const run = last + ' 到 ' + first
  const aceLow = last === 'A' ? '这里 A 算 1。' : ''
  const [points, detail] = {
    高牌: [first + ' 最大', '没有组成对子、顺子或同花。先比最大的 ' + first + '，相同就依次比下一张。'],
    一对: ['两张 ' + first, '两张 ' + first + ' 组成一对。对子相同时，从大到小比较另外三张。'],
    两对: [first + ' 和 ' + third, '一对 ' + first + ' 加一对 ' + third + '。先比大对子，再比小对子，最后比单张 ' + last + '。'],
    三条: ['三张 ' + first, '三张 ' + first + ' 点数相同，另外两张是 ' + fourth + ' 和 ' + last + '。'],
    顺子: [run, '五张牌点数连续，从 ' + run + '。' + aceLow],
    同花: [suit + ' ' + first + ' 最大', '五张牌都是' + suit + '。比较同花时，从最大的一张开始依次比点数。'],
    葫芦: ['三张 ' + first + ' + 一对 ' + fourth, '三张 ' + first + ' 加一对 ' + fourth + '。先比三条的点数，再比对子。'],
    四条: ['四张 ' + first, '四张 ' + first + ' 点数相同，第五张是 ' + last + '。'],
    同花顺: [run, '五张牌都是' + suit + '，点数从 ' + run + ' 连续排列。' + aceLow],
    皇家同花顺: [suit, '同一花色的 10、J、Q、K、A 组成最大的同花顺。'],
  }[name]
  return { name, points, detail, best }
}

export function handHint(cards: Card[], board: Card[]): HandHint | undefined {
  if (!cards.length) return
  if (!board.length) return startingHand(cards)
  return describe(evaluate([...cards, ...board]))
}
