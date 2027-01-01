import type { RoomGameId } from '../shared/catalog.ts'
import type { GameProtocols, Player } from '../shared/protocol.ts'
import type { PackDetail } from '../shared/workshop.ts'
import type { VoiceScope } from './voice.ts'
import * as headwords from './games/headwords/index.ts'
import * as holdem from './games/holdem/index.ts'

// Only these lifecycle fields are shared. Rules and private fields stay inside each engine.
type Lifecycle = {
  phase: 'waiting' | 'playing' | 'finished'
  turn?: string | null
  nextSyncAt?: number | null // 游戏请求房间再次同步的时间，使用 Unix 毫秒时间戳。
}
const tableVoice = (): VoiceScope => ({ mode: 'room' })
const modules = {
  headwords: { ...headwords, voiceScope: tableVoice },
  holdem: { ...holdem, voiceScope: tableVoice },
}
export type GameState<G extends RoomGameId = RoomGameId> = ReturnType<(typeof modules)[G]['createGame']> & Lifecycle

type Engine<G extends RoomGameId> = {
  createGame(): GameState<G>
  voiceScope(state: GameState<G>): VoiceScope
  syncGame(state: GameState<G>, players: Player[]): GameState<G>
  viewGame(state: GameState<G>, me: string): GameProtocols[G]['view']
  act(state: GameState<G>, action: GameProtocols[G]['action'], actor: string, host: string, players: Player[]): GameState<G>
  selectPack?(state: GameState<G>, pack: PackDetail, actor: string, host: string): GameState<G>
}

const games: { [G in RoomGameId]: Engine<G> } = modules

export function gameFor<G extends RoomGameId>(gameId: G): Engine<G> {
  return games[gameId]
}
