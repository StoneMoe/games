import { decks, type GameAction, type GameView, type HistoryItem } from '../../../shared/games/headwords.ts'
import type { Player } from '../../../shared/protocol.ts'
import { limits, type PackDetail } from '../../../shared/workshop.ts'
import { dealWords, deckWords } from './words.ts'

export type GameState = GameView & { previous: string[] }

export function createGame(): GameState {
  return {
    phase: 'waiting', deck: 'mixed', turn: null, pack: null,
    history: [], words: {}, solved: [], previous: [], choices: [],
  }
}

export function viewGame(game: GameState, me: string): GameView {
  const { phase, deck, turn, history, solved, pack } = game
  const words = { ...game.words }
  if (phase !== 'finished' && !solved.includes(me)) delete words[me]
  const choices = phase === 'waiting' ? [] : game.choices
  return { phase, deck, turn, history, solved, words, pack, choices }
}

function normalizeWord(input: string): string {
  return input.normalize('NFKC').trim().toLowerCase()
}

export function selectPack(game: GameState, pack: PackDetail, actorId: string, host: string): GameState {
  if (actorId !== host) throw new Error('只有房主可以选择词包')
  if (game.phase !== 'waiting') throw new Error('请在开局前选择词包')
  if (pack.gameId !== 'headwords' || pack.kind !== 'word-pack') throw new Error('这个词包不适用于本游戏')
  const { id, title, author, words } = pack
  if (!Array.isArray(words) || words.length < limits.min || words.length > limits.max ||
      words.some(word => typeof word !== 'string' || !normalizeWord(word) ||
        [...word].length > limits.word || /[\p{Cc}\p{Cf}]/u.test(word)) ||
      new Set(words.map(normalizeWord)).size !== words.length) {
    throw new Error('词包无效，请检查词条数量、长度和重复词')
  }
  // 房间保留选中时的公开版本。作者随后修改或删除词包，不会改变本桌的选项。
  return { ...game, pack: { id, title, author, count: words.length }, choices: [...words] }
}

function lobby(game: GameState): GameState {
  const { deck, pack, choices } = game
  return { ...createGame(), deck, pack, choices: pack ? choices : [], previous: Object.values(game.words) }
}

function start(game: GameState, players: Player[]): GameState {
  if (game.phase !== 'waiting') throw new Error('请先回到等待室')
  if (players.length < 2 || players.length > 8) throw new Error('需要 2 到 8 人才能开始')
  if (players.some(p => !p.online)) throw new Error('请等所有玩家上线后再开始')
  const choices = game.pack ? game.choices : deckWords[game.deck]
  const words = dealWords(choices, players.length, game.previous)
  return {
    ...game, phase: 'playing', turn: players[0].id, previous: [], choices,
    words: Object.fromEntries(players.map((p, i) => [p.id, words[i]])),
  }
}

function finish(game: GameState): GameState {
  return { ...game, phase: 'finished', turn: null }
}

// 玩家在自己的轮次离座时，按离座前的顺序找到下一位。
function advance(game: GameState, players: Player[], order = Object.keys(game.words)): GameState {
  const start = order.indexOf(game.turn!) + 1
  const remaining = [...order.slice(start), ...order.slice(0, start)]
    .filter(id => Object.hasOwn(game.words, id) && !game.solved.includes(id))
  if (!remaining.length) return finish(game)
  const online = remaining.find(id => players.some(p => p.id === id && p.online))
  return { ...game, turn: online ?? remaining[0] }
}

// 短暂断线时保留座位，宽限期由房间统一管理。
export function syncGame(game: GameState, players: Player[]): GameState {
  if (game.phase !== 'playing') return game
  const present = new Set(players.map(p => p.id))
  const order = Object.keys(game.words)
  const seats = order.filter(id => present.has(id))
  if (seats.length < 2) return lobby(game)
  const state = seats.length === order.length ? game : {
    ...game,
    words: Object.fromEntries(seats.map(id => [id, game.words[id]])),
    solved: game.solved.filter(id => present.has(id)),
  }
  const online = players.filter(p => p.online || (p.id === game.turn && p.grace))
  if (!present.has(game.turn!) ||
      (online.length >= 2 && !online.some(p => p.id === game.turn) &&
        online.some(p => !game.solved.includes(p.id)))) {
    return advance(state, players, order)
  }
  return state
}

function guess(game: GameState, index: number, playerId: string, players: Player[]): GameState {
  if (game.phase !== 'playing') throw new Error('当前没有进行中的游戏')
  if (players.filter(p => p.online).length < 2) throw new Error('请等待其他玩家上线')
  if (playerId !== game.turn) throw new Error('还没轮到你')
  if (!Number.isInteger(index) || index < 0 || index >= game.choices.length) throw new Error('请选择本局词包中的词')
  const id = (game.history.at(-1)?.id ?? 0) + 1
  const text = game.choices[index]
  const correct = text === game.words[playerId]
  const entry: HistoryItem = { id, playerId, text, result: correct ? 'correct' : 'wrong' }
  const history = [...game.history.slice(-79), entry]
  const solved = correct ? [...game.solved, playerId] : game.solved
  return advance({ ...game, history, solved }, players)
}

export function act(game: GameState, action: GameAction, actorId: string, host: string, players: Player[]): GameState {
  if (!players.some(p => p.id === actorId && p.online)) throw new Error('请重新加入房间')
  if (!action || typeof action.type !== 'string') throw new Error('无效操作')
  if (action.type === 'guess') return guess(game, action.index, actorId, players)
  if (actorId !== host) throw new Error('只有房主可以这样做')
  switch (action.type) {
    case 'deck':
      if (game.phase !== 'waiting') throw new Error('请在开局前选择词库')
      if (typeof action.deck !== 'string' || !Object.hasOwn(decks, action.deck)) throw new Error('这个词库不存在')
      return { ...game, deck: action.deck, pack: null, choices: [] }
    case 'start':
      return start(game, players)
    case 'end':
      if (game.phase !== 'playing') throw new Error('当前没有进行中的游戏')
      return finish(game)
    case 'reset':
      if (game.phase !== 'finished') throw new Error('请先结束本局')
      return lobby(game)
    default:
      throw new Error('无效操作')
  }
}
