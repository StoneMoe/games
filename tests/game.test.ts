import assert from 'node:assert/strict'
import { test } from 'node:test'
import { act, createGame, selectPack, syncGame, viewGame, type GameState } from '../server/games/headwords/index.ts'
import { dealWords, matchesWord } from '../server/games/headwords/words.ts'
import { decks, type Deck, type GameAction } from '../shared/games/headwords.ts'
import type { Player } from '../shared/protocol.ts'
import type { PackDetail } from '../shared/workshop.ts'

function seats(count = 3, offline: string[] = []): Player[] {
  return Array.from('abcdefghi'.slice(0, count), (id, avatar) => ({
    id, name: id, avatar, online: !offline.includes(id),
  }))
}

function move(game: GameState, action: GameAction, id = 'a', roster = seats()): GameState {
  const before = structuredClone(game)
  const result = act(game, action, id, 'a', roster)
  assert.deepEqual(game, before)
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result)
  return result
}

const start = (count = 3) => move(createGame(), { type: 'start' }, 'a', seats(count))
const ask = { type: 'ask', text: '我是动物吗？' } as const
const pass = { type: 'pass' } as const

test('每类词库有 64 张不同的卡，综合词库包含全部卡', () => {
  const all = new Set<string>()
  for (const deck of Object.keys(decks) as Deck[]) {
    if (deck === 'mixed') continue
    for (const word of dealWords(deck, 64)) {
      assert.ok(word && matchesWord(word, word) && !all.has(word))
      all.add(word)
    }
  }
  assert.equal(all.size, 256)
  assert.deepEqual(new Set(dealWords('mixed', 256)), all)
})

test('认可常用别称与全角字母，拒绝部分匹配', () => {
  assert.ok(matchesWord('大熊猫', ' 熊猫 '))
  assert.ok(matchesWord('披萨', 'ＰＩＺＺＡ'))
  assert.equal(matchesWord('大熊猫', '猫'), false)
  assert.equal(matchesWord('大熊猫', '我猜是大熊猫'), false)
})

test('仅房主在等待时能选择有效牌库，且开局要求全员在线、2 至 8 人', () => {
  const lobby = createGame()
  assert.throws(() => move(lobby, { type: 'deck', deck: 'food' }, 'b'))
  assert.throws(() => move(lobby, { type: 'deck', deck: 'constructor' as Deck }))
  assert.throws(() => move(lobby, { type: 'start' }, 'b'))
  assert.throws(() => move(lobby, { type: 'start' }, 'a', seats(2, ['b'])))
  assert.throws(() => start(1))
  assert.throws(() => start(9))
  assert.throws(() => move(start(), { type: 'deck', deck: 'food' }))
  assert.throws(() => move(start(), { type: 'start' }))
  assert.equal(start(2).turn, 'a')
})

test('单独发给每个人的视图不含自己的词，且不带上局词或其他服务端信息', () => {
  const game = start(8)
  assert.equal(new Set(Object.values(game.words)).size, 8)
  for (const { id } of seats(8)) {
    const view = viewGame(game, id)
    assert.equal(Object.keys(view.words).length, 7)
    assert.ok(!Object.hasOwn(view.words, id))
    assert.ok(!Object.hasOwn(view, 'previous'))
    assert.equal(view.words[id === 'a' ? 'b' : 'a'], game.words[id === 'a' ? 'b' : 'a'])
  }
})

test('提问和回答遵循轮次，同一问题只能被答一次', () => {
  const game = start()
  assert.throws(() => move(game, ask, 'b'))
  assert.throws(() => move(game, { type: 'answer', answer: 'no' }, 'b'))
  const pending = move(game, ask)
  assert.equal(pending.history.length, 0)
  assert.throws(() => move(pending, ask))
  assert.throws(() => move(pending, { type: 'guess', text: '猫' }))
  assert.throws(() => move(pending, { type: 'answer', answer: 'yes' }))
  const yes = move(pending, { type: 'answer', answer: 'yes' }, 'b')
  assert.equal(yes.turn, 'a')
  assert.equal(yes.pending, null)
  assert.deepEqual(yes.history[0], { ...pending.pending, result: 'yes', by: 'b' })
  assert.throws(() => move(yes, { type: 'answer', answer: 'no' }, 'c'))
  const unsure = move(move(yes, ask), { type: 'answer', answer: 'unsure' }, 'b')
  assert.equal(unsure.turn, 'a')
  const no = move(move(unsure, ask), { type: 'answer', answer: 'no' }, 'c')
  assert.equal(no.turn, 'b')
  assert.equal(no.history.length, 3)
})

test('猜错换人，猜对的仍能回答，但跳过其发言轮次。所有人猜中才结束', () => {
  const roster = seats(2)
  const game = start(2)
  const wrong = move(game, { type: 'guess', text: '肯定猜不对' }, 'a', roster)
  assert.equal(wrong.turn, 'b')
  assert.equal(wrong.history[0].result, 'wrong')
  assert.ok(!viewGame(wrong, 'a').words.a)
  const first = move(wrong, { type: 'guess', text: game.words.b }, 'b', roster)
  assert.equal(first.phase, 'playing')
  assert.equal(first.turn, 'a')
  assert.equal(viewGame(first, 'b').words.b, game.words.b)
  const again = move(move(first, ask, 'a', roster), { type: 'answer', answer: 'no' }, 'b', roster)
  assert.equal(again.turn, 'a')
  const finished = move(again, { type: 'guess', text: game.words.a }, 'a', roster)
  assert.equal(finished.phase, 'finished')
  assert.equal(finished.turn, null)
  assert.deepEqual(finished.solved, ['b', 'a'])
  assert.deepEqual(viewGame(finished, 'a').words, game.words)
})

test('房主提前结束时揭晓所有词，重开保留牌库并清空历史，避开上局用词', () => {
  const waiting = move(createGame(), { type: 'deck', deck: 'animals' })
  const game = move(move(waiting, { type: 'start' }), ask)
  assert.throws(() => move(game, { type: 'end' }, 'b'))
  assert.throws(() => move(game, { type: 'reset' }))
  const done = move(game, { type: 'end' })
  assert.deepEqual(viewGame(done, 'a').words, game.words)
  assert.equal(done.pending, null)
  assert.equal(done.history[0].result, 'skipped')
  assert.throws(() => move(done, { type: 'reset' }, 'b'))
  const nextLobby = move(done, { type: 'reset' })
  assert.deepEqual(viewGame(nextLobby, 'a'), viewGame(waiting, 'a'))
  const next = move(nextLobby, { type: 'start' })
  const old = Object.values(game.words)
  assert.ok(Object.values(next.words).every(word => !old.includes(word)))
})

test('轮次跳过离线者，短暂掉线保留座位和词卡，两人中断线一人保留提问', () => {
  const game = move(start(), ask)
  const offline = seats(3, ['a'])
  const skipped = syncGame(game, offline)
  assert.equal(skipped.turn, 'b')
  assert.equal(skipped.words.a, game.words.a)
  assert.equal(skipped.pending, null)
  assert.equal(skipped.history[0].result, 'skipped')
  const passed = move(move(skipped, pass, 'b', offline), pass, 'c', offline)
  assert.equal(passed.turn, 'b')
  assert.throws(() => move(passed, pass, 'a', offline))
  const pair = move(start(2), ask, 'a', seats(2))
  assert.deepEqual(syncGame(pair, seats(2, ['a'])), pair)
  assert.throws(() => move(pair, pass, 'a', seats(2, ['b'])))
  assert.equal(syncGame(pair, seats(1)).phase, 'waiting')
})

test('离开座位后顺时针轮换，最后一个没猜中的人离开则自动结束', () => {
  const game = move(start(), pass)
  const left = syncGame(game, seats().filter(p => p.id !== 'b'))
  assert.equal(left.turn, 'c')
  assert.ok(!Object.hasOwn(left.words, 'b'))
  const first = move(game, { type: 'guess', text: game.words.b }, 'b')
  const second = move(first, { type: 'guess', text: game.words.c }, 'c')
  assert.equal(syncGame(second, seats().slice(1)).phase, 'finished')
})

test('只剩离线玩家未猜中时等待，任一位重连即可继续', () => {
  const roster = seats(4, ['c', 'd'])
  const game = start(4)
  const first = move(game, { type: 'guess', text: game.words.a }, 'a', roster)
  const second = move(first, { type: 'guess', text: game.words.b }, 'b', roster)
  assert.equal(second.phase, 'playing')
  assert.equal(second.turn, 'c')
  assert.equal(syncGame(second, seats(4, ['c'])).turn, 'd')
})

test('跳过未回答问题时不重复记日志，最近 80 条历史的序号保持递增', () => {
  let game = move(move(start(), ask), pass)
  assert.equal(game.history.length, 1)
  assert.equal(game.history[0].result, 'skipped')
  assert.equal(game.pending, null)
  for (let i = 0; i < 100; i++) game = move(game, pass, game.turn!)
  assert.equal(game.history.length, 80)
  assert.equal(game.history[0].id, 22)
  assert.equal(game.history.at(-1)?.id, 101)
})

test('拒绝空白、超长和无效消息，按 Unicode 码点计算长度', () => {
  const game = start()
  for (const text of ['  \n', '\u200b', '问'.repeat(61), 123 as unknown as string]) {
    assert.throws(() => move(game, { type: 'ask', text }))
  }
  assert.throws(() => move(game, { type: 'guess', text: '字'.repeat(21) }))
  assert.throws(() => move(game, { type: 'unknown' } as unknown as GameAction))
  const pending = move(game, { type: 'ask', text: '🌱'.repeat(60) })
  assert.throws(() => move(pending, { type: 'answer', answer: 'what' } as unknown as GameAction, 'c'))
})

const pack: PackDetail = {
  id: 'pack1', title: '一起吃饭', author: '作者', description: '自定义词包',
  gameId: 'headwords', kind: 'word-pack', revision: 1, updatedAt: 10, mine: true, count: 8,
  words: ['披萨', '鸡翅', '红茶', '柚子', '糖醋鱼', '海带', '白菜', 'Coffee'],
}

test('工坊词包仅能由房主在等待室选择，并校验数量和归一化重复词', () => {
  const waiting = createGame()
  assert.throws(() => selectPack(waiting, pack, 'b', 'a'))
  assert.throws(() => selectPack(start(), pack, 'a', 'a'))
  for (const words of [
    pack.words.slice(1),
    [...pack.words, 'ｃＯｆｆｅｅ '],
    [...pack.words, '长'.repeat(17)],
    Array.from({ length: 121 }, (_, i) => String(i)),
  ]) {
    assert.throws(() => selectPack(waiting, { ...pack, words }, 'a', 'a'))
  }
})

test('工坊自定义词包只公开摘要，词库快照不随外部更改而丢失', () => {
  const original = structuredClone(pack)
  const waiting = selectPack(createGame(), original, 'a', 'a')
  original.words[0] = '被修改'
  const view = viewGame(waiting, 'a')
  assert.deepEqual(view.pack, { id: pack.id, title: pack.title, author: pack.author, count: 8 })
  assert.ok(!Object.hasOwn(view, 'packWords'))
  const game = move(waiting, { type: 'start' }, 'a', seats(8))
  assert.deepEqual(new Set(Object.values(game.words)), new Set(pack.words))
  assert.equal(viewGame(game, 'a').words.a, undefined)
  const lobby = move(move(game, { type: 'end' }), { type: 'reset' })
  assert.deepEqual(lobby.pack, waiting.pack)
  const replay = move(lobby, { type: 'start' }, 'a', seats(8))
  assert.deepEqual(new Set(Object.values(replay.words)), new Set(pack.words))
  const builtin = move(lobby, { type: 'deck', deck: 'mixed' })
  assert.equal(builtin.pack, null)
  assert.equal(builtin.packWords, null)
})

test('工坊词条不接受内置别名，兼容全半角、大小写与两端空白', () => {
  const waiting = selectPack(createGame(), pack, 'a', 'a')
  const game = { ...move(waiting, { type: 'start' }), words: { a: '披萨', b: 'Coffee', c: '柚子' } }
  const wrong = move(game, { type: 'guess', text: '比萨饼' })
  assert.equal(wrong.history[0].result, 'wrong')
  const correct = move(wrong, { type: 'guess', text: ' ＣＯＦＦＥＥ ' }, 'b')
  assert.deepEqual(correct.solved, ['b'])
})
