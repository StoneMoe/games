import { catalog, type GameId } from '../shared/catalog.ts'
import type { GameProtocols, Player } from '../shared/protocol.ts'
import type { PackDetail } from '../shared/workshop.ts'
import * as headwords from './games/headwords/index.ts'
import * as holdem from './games/holdem/index.ts'

// Only these lifecycle fields are shared. Rules and private fields stay inside each engine.
type Lifecycle = { phase: 'waiting' | 'playing' | 'finished'; turn?: string | null }
const modules = { headwords, holdem } satisfies Record<GameId, { createGame(): Lifecycle }>
export type GameState<G extends GameId = GameId> = ReturnType<(typeof modules)[G]['createGame']>

type Engine<G extends GameId> = {
  createGame(): GameState<G>
  syncGame(state: GameState<G>, players: Player[]): GameState<G>
  viewGame(state: GameState<G>, me: string): GameProtocols[G]['view']
  act(state: GameState<G>, action: GameProtocols[G]['action'], actor: string, host: string, players: Player[]): GameState<G>
  selectPack?(state: GameState<G>, pack: PackDetail, actor: string, host: string): GameState<G>
}

const games: { [G in GameId]: Engine<G> } = modules

export function gameFor<G extends GameId>(gameId: G): Engine<G> {
  return games[gameId]
}

export function isGameId(id: unknown): id is GameId {
  return typeof id === 'string' && Object.hasOwn(catalog, id) && Object.hasOwn(games, id)
}
