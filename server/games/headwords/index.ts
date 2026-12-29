import { decks, type GameAction, type GameView, type HistoryItem } from '../../../shared/games/headwords.ts'
import type { Player } from '../../../shared/protocol.ts'
import { limits, type PackDetail } from '../../../shared/workshop.ts'
import { dealWords, matchesWord, normalizeWord } from './words.ts'

export type GameState = GameView & { previous: string[]; packWords: string[] | null }

export function createGame(): GameState {
  return {
    phase: 'waiting', deck: 'mixed', turn: null, pending: null,
    history: [], words: {}, solved: [], previous: [], pack: null, packWords: null,
  }
}

export function viewGame(game: GameState, me: string): GameView {
  const { phase, deck, turn, pending, history, solved, pack } = game
  const words = { ...game.words }
  if (phase !== 'finished' && !solved.includes(me)) delete words[me]
  return { phase, deck, turn, pending, history, solved, words, pack }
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
  // Keep the selected revision local to the room even if the author later changes it.
  return { ...game, pack: { id, title, author, count: words.length }, packWords: [...words] }
}

function lobby(game: GameState): GameState {
  const { deck, pack, packWords } = game
  return { ...createGame(), deck, pack, packWords, previous: Object.values(game.words) }
}

function log(game: GameState, item: HistoryItem): GameState {
  return { ...game, pending: null, history: [...game.history.slice(-79), item] }
}

function cancelPending(game: GameState): GameState {
  return game.pending ? log(game, { ...game.pending, result: 'skipped' }) : game
}

function finish(game: GameState): GameState {
  return { ...cancelPending(game), phase: 'finished', turn: null }
}

// Use the old seating order when a player leaves during their turn.
function advance(game: GameState, players: Player[], order = Object.keys(game.words)): GameState {
  const start = order.indexOf(game.turn!) + 1
  const remaining = [...order.slice(start), ...order.slice(0, start)]
    .filter(id => Object.hasOwn(game.words, id) && !game.solved.includes(id))
  if (!remaining.length) return finish(game)
  const online = remaining.find(id => players.some(p => p.id === id && p.online))
  return { ...cancelPending(game), turn: online ?? remaining[0] }
}

// Losing a socket does not remove the seat. The room decides when its grace period expires.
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

function cleanText(input: string, limit: number): string {
  if (typeof input !== 'string') throw new Error('请输入文字')
  const text = input.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
  if (!text || [...text].length > limit) throw new Error(`请输入 1 到 ${limit} 个字`)
  return text
}

export function act(game: GameState, action: GameAction, actorId: string, host: string, players: Player[]): GameState {
  if (!players.some(p => p.id === actorId && p.online)) throw new Error('请重新加入房间')
  if (!action || typeof action.type !== 'string') throw new Error('无效操作')
  if (['deck', 'start', 'end', 'reset'].includes(action.type) && actorId !== host) {
    throw new Error('只有房主可以这样做')
  }
  switch (action.type) {
    case 'deck':
      if (game.phase !== 'waiting') throw new Error('请在开局前选择词库')
      if (typeof action.deck !== 'string' || !Object.hasOwn(decks, action.deck)) throw new Error('这个词库不存在')
      return { ...game, deck: action.deck, pack: null, packWords: null }
    case 'start': {
      if (game.phase !== 'waiting') throw new Error('请先回到等待室')
      if (players.length < 2 || players.length > 8) throw new Error('需要 2 到 8 人才能开始')
      if (players.some(p => !p.online)) throw new Error('请等所有玩家上线后再开始')
      const words = dealWords(game.deck, players.length, game.previous, game.packWords)
      return {
        ...game, phase: 'playing', turn: players[0].id, previous: [],
        words: Object.fromEntries(players.map((p, i) => [p.id, words[i]])),
      }
    }
    case 'end':
      if (game.phase !== 'playing') throw new Error('当前没有进行中的游戏')
      return finish(game)
    case 'reset':
      if (game.phase !== 'finished') throw new Error('请先结束本局')
      return lobby(game)
  }

  if (game.phase !== 'playing') throw new Error('当前没有进行中的游戏')
  if (players.filter(p => p.online).length < 2) throw new Error('请等待其他玩家上线')
  if (!Object.hasOwn(game.words, actorId)) throw new Error('你没有参加本局')
  if (action.type === 'answer') {
    if (!game.pending) throw new Error('没有待回答的问题')
    if (actorId === game.turn) throw new Error('请等其他玩家回答')
    if (!['yes', 'no', 'unsure'].includes(action.answer)) throw new Error('请选择有效的回答')
    const next = log(game, { ...game.pending, result: action.answer, by: actorId })
    return action.answer === 'no' ? advance(next, players) : next
  }

  if (actorId !== game.turn) throw new Error('还没轮到你')
  const item = { id: (game.history.at(-1)?.id ?? 0) + 1, playerId: actorId }
  if (action.type === 'pass') {
    if (game.pending) return advance(game, players)
    return advance(log(game, { ...item, kind: 'pass', text: '', result: 'skipped' }), players)
  }
  if (game.pending) throw new Error('请等其他玩家回答')
  if (action.type === 'ask') {
    return { ...game, pending: { ...item, kind: 'ask', text: cleanText(action.text, 60) } }
  }
  if (action.type === 'guess') {
    const text = cleanText(action.text, 20)
    const correct = matchesWord(game.words[actorId], text, !!game.pack)
    const next = log(game, { ...item, kind: 'guess', text, result: correct ? 'correct' : 'wrong' })
    return advance(correct ? { ...next, solved: [...game.solved, actorId] } : next, players)
  }
  throw new Error('无效操作')
}
