import assert from 'node:assert/strict'
import { test } from 'node:test'
import { act, createGame, selectPack, syncGame, viewGame, type GameState } from '../server/games/headwords/index.ts'
import { deckWords } from '../server/games/headwords/words.ts'
import type { Deck, GameAction } from '../shared/games/headwords.ts'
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

function guess(game: GameState, player: string, word: string, roster = seats()) {
  return move(game, { type: 'guess', index: game.choices.indexOf(word) }, player, roster)
}

test('每类词库含 64 张词卡，综合词库按分类顺序展示全部 256 个不同的词', () => {
  const { animals, food, objects, jobs, mixed } = deckWords
  for (const deck of [animals, food, objects, jobs]) assert.equal(deck.length, 64)
  assert.equal(new Set(mixed).size, 256)
  assert.deepEqual(mixed, [...animals, ...food, ...objects, ...jobs])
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

test('每个座位获得相同的完整候选词表，不可见自己的分配结果或上局发词记录', () => {
  const game = start(8)
  assert.equal(new Set(Object.values(game.words)).size, 8)
  for (const { id } of seats(8)) {
    const view = viewGame(game, id)
    assert.equal(Object.keys(view.words).length, 7)
    assert.ok(!Object.hasOwn(view.words, id))
    assert.ok(!Object.hasOwn(view, 'previous'))
    assert.deepEqual(view.choices, deckWords.mixed)
    assert.ok(view.choices.includes(game.words[id]))
    assert.equal(view.words[id === 'a' ? 'b' : 'a'], game.words[id === 'a' ? 'b' : 'a'])
  }
})

test('只有当前玩家可以选词，拒绝放弃轮次、下标越界与文字提交', () => {
  const game = start()
  assert.throws(() => move(game, { type: 'pass' } as unknown as GameAction), /无效操作/)
  assert.throws(() => guess(game, 'b', game.words.b))
  for (const index of [-1, game.choices.length, 1.5, '0', null, undefined]) {
    assert.throws(() => move(game, { type: 'guess', index } as GameAction), /请选择/)
  }
  assert.throws(() => move(game, { type: 'guess', text: game.words.a } as unknown as GameAction))
  assert.throws(() => move(game, { type: 'ask', text: '问题' } as unknown as GameAction))
  assert.throws(() => move(game, { type: 'answer', answer: 'yes' } as unknown as GameAction))
  assert.equal(game.turn, 'a')
  assert.equal(game.lastGuess, null)
})

test('猜错换人，猜对上榜并跳过其轮次，所有人猜中才结束', () => {
  const roster = seats(2)
  const game = start(2)
  const wrong = guess(game, 'a', game.words.b, roster)
  assert.equal(wrong.turn, 'b')
  assert.deepEqual(wrong.lastGuess, { id: 1, playerId: 'a', correct: false })
  assert.ok(!viewGame(wrong, 'a').words.a)
  const first = guess(wrong, 'b', game.words.b, roster)
  assert.equal(first.phase, 'playing')
  assert.equal(first.turn, 'a')
  assert.deepEqual(first.lastGuess, { id: 2, playerId: 'b', correct: true })
  assert.equal(viewGame(first, 'b').words.b, game.words.b)
  const again = guess(first, 'a', game.words.b, roster)
  assert.equal(again.turn, 'a')
  const retry = guess(again, 'a', game.words.b, roster)
  assert.deepEqual(retry.lastGuess, { id: 4, playerId: 'a', correct: false })
  const finished = guess(retry, 'a', game.words.a, roster)
  assert.equal(finished.phase, 'finished')
  assert.equal(finished.turn, null)
  assert.deepEqual(finished.solved, ['b', 'a'])
  assert.deepEqual(viewGame(finished, 'a').words, game.words)
})

test('房主提前结束时揭晓所有词，重开保留完整候选词表，发词避开上局用词', () => {
  const waiting = move(createGame(), { type: 'deck', deck: 'animals' })
  const round = move(waiting, { type: 'start' })
  const game = guess(round, 'a', round.words.b)
  assert.throws(() => move(game, { type: 'end' }, 'b'))
  assert.throws(() => move(game, { type: 'reset' }))
  const done = move(game, { type: 'end' })
  assert.deepEqual(viewGame(done, 'a').words, game.words)
  assert.throws(() => move(done, { type: 'reset' }, 'b'))
  const nextLobby = move(done, { type: 'reset' })
  assert.deepEqual(viewGame(nextLobby, 'a'), viewGame(waiting, 'a'))
  const next = move(nextLobby, { type: 'start' })
  const old = Object.values(game.words)
  assert.ok(Object.values(next.words).every(word => !old.includes(word)))
  assert.deepEqual(viewGame(next, 'a').choices, deckWords.animals)
})

test('轮次跳过离线者，短暂掉线保留座位和词卡，两人中断线一人保留轮次', () => {
  const game = start()
  const offline = seats(3, ['a'])
  const skipped = syncGame(game, offline)
  assert.equal(skipped.turn, 'b')
  assert.equal(skipped.words.a, game.words.a)
  const next = guess(skipped, 'b', game.words.c, offline)
  const again = guess(next, 'c', game.words.b, offline)
  assert.equal(again.turn, 'b')
  assert.throws(() => guess(again, 'a', game.words.a, offline))
  const pair = start(2)
  assert.deepEqual(syncGame(pair, seats(2, ['a'])), pair)
  assert.throws(() => guess(pair, 'a', pair.words.a, seats(2, ['b'])))
  assert.equal(syncGame(pair, seats(1)).phase, 'waiting')
})

test('离开座位后顺时针轮换，最后一个没猜中的人离开则自动结束', () => {
  const round = start()
  const game = guess(round, 'a', round.words.b)
  const left = syncGame(game, seats().filter(p => p.id !== 'b'))
  assert.equal(left.turn, 'c')
  assert.ok(!Object.hasOwn(left.words, 'b'))
  const first = guess(game, 'b', game.words.b)
  const second = guess(first, 'c', game.words.c)
  assert.equal(syncGame(second, seats().slice(1)).phase, 'finished')
})

test('只剩离线玩家未猜中时等待，任一位重连即可继续', () => {
  const roster = seats(4, ['c', 'd'])
  const game = start(4)
  const first = guess(game, 'a', game.words.a, roster)
  const second = guess(first, 'b', game.words.b, roster)
  assert.equal(second.phase, 'playing')
  assert.equal(second.turn, 'c')
  assert.equal(syncGame(second, seats(4, ['c'])).turn, 'd')
})

test('已上榜玩家离座不改变其他名次，等待室保留排名到下一局开局', () => {
  const game = start()
  const miss = guess(game, 'a', game.words.b)
  const first = guess(miss, 'b', game.words.b)
  const present = seats().filter(p => p.id !== 'b')
  const left = syncGame(first, present)
  const second = guess(left, 'c', game.words.c, present)
  assert.deepEqual(second.solved, ['b', 'c'])
  const finished = guess(second, 'a', game.words.a, present)
  const remaining = syncGame(finished, seats(1))
  const lobby = move(remaining, { type: 'reset' }, 'a', seats(1))
  const joined = seats(4).filter(p => p.id === 'a' || p.id === 'd')
  const waiting = syncGame(lobby, joined)
  for (const { id } of joined) {
    const view = viewGame(waiting, id)
    assert.deepEqual(view.solved, ['b', 'c', 'a'])
    assert.equal(view.lastGuess, null)
    assert.deepEqual(view.words, {})
  }
  const next = move(waiting, { type: 'start' }, 'a', joined)
  assert.deepEqual(next.solved, [])
  assert.equal(viewGame(next, 'a').words.a, undefined)
  assert.equal(guess(next, 'a', next.words.a, joined).lastGuess?.id, 1)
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

test('工坊词包在等待室只公开摘要，开局后可按选包时的原序猜词，重开仍用该快照', () => {
  const original = structuredClone(pack)
  const waiting = selectPack(createGame(), original, 'a', 'a')
  original.words[0] = '被修改'
  const view = viewGame(waiting, 'a')
  assert.deepEqual(view.pack, { id: pack.id, title: pack.title, author: pack.author, count: 8 })
  assert.deepEqual(view.choices, [])
  const game = move(waiting, { type: 'start' }, 'a', seats(8))
  assert.deepEqual(new Set(Object.values(game.words)), new Set(pack.words))
  assert.equal(viewGame(game, 'a').words.a, undefined)
  assert.deepEqual(viewGame(game, 'a').choices, pack.words)
  const hit = move(game, { type: 'guess', index: pack.words.indexOf(game.words.a) }, 'a', seats(8))
  assert.deepEqual(hit.solved, ['a'])
  const lobby = move(move(hit, { type: 'end' }), { type: 'reset' })
  assert.deepEqual(lobby.pack, waiting.pack)
  const replay = move(lobby, { type: 'start' }, 'a', seats(8))
  assert.deepEqual(new Set(Object.values(replay.words)), new Set(pack.words))
  assert.deepEqual(viewGame(replay, 'a').choices, pack.words)
  const builtin = move(lobby, { type: 'deck', deck: 'mixed' })
  assert.equal(builtin.pack, null)
  assert.deepEqual(move(builtin, { type: 'start' }).choices, deckWords.mixed)
})
