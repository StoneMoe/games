import type { GameId } from './catalog.ts'
import type * as Headwords from './games/headwords.ts'
import type * as Holdem from './games/holdem.ts'

// Preserve existing imports for the first game.
export { decks, type Deck, type Answer, type HistoryItem, type GameView, type GameAction } from './games/headwords.ts'

// Add one view/action pair for each new entry in the game catalog.
export type GameProtocols = {
  headwords: { view: Headwords.GameView; action: Headwords.GameAction }
  holdem: { view: Holdem.GameView; action: Holdem.GameAction }
}

export type Identity = { name: string; avatar: number; token: string }
export type Player = { id: string; name: string; avatar: number; online: boolean; grace?: boolean }
export type RoomMeta<G extends GameId = GameId> = {
  gameId: G; code: string; me: string; host: string; players: Player[]; version: number
}

// Narrowing room.gameId also narrows the corresponding game fields.
export type RoomView<G extends GameId = GameId> = {
  [K in G]: RoomMeta<K> & GameProtocols[K]['view']
}[G]

// The room fixes the game on creation. Its clients only send actions and a version.
export type RoomAction<G extends GameId = GameId> =
  | GameProtocols[G]['action']
  | { type: 'pack'; id: string }
  | { type: 'leave' }
export type ClientMessage<G extends GameId = GameId> =
  | ({ type: 'join' } & Identity)
  | ({ version: number } & RoomAction<G>)
export type ServerMessage<G extends GameId = GameId> =
  | { type: 'state'; room: RoomView<G> }
  | { type: 'error'; message: string; fatal?: boolean }
  | { type: 'left' }
