import type { RoomGameId } from './catalog.ts'
import type { VoiceEvent, VoiceMode, VoiceRequest } from './voice.ts'
import type * as Headwords from './games/headwords.ts'
import type * as Holdem from './games/holdem.ts'

// Add one view/action pair for each multiplayer game.
export type GameProtocols = {
  headwords: { view: Headwords.GameView; action: Headwords.GameAction }
  holdem: { view: Holdem.GameView; action: Holdem.GameAction }
}

export type Identity = { name: string; avatar: number; token: string }
export type Player = { id: string; name: string; avatar: number; online: boolean; grace?: boolean }
export type RoomMeta<G extends RoomGameId = RoomGameId> = {
  gameId: G; code: string; me: string; host: string; players: Player[]; version: number
  voice: VoiceMode | null
}

// Narrowing room.gameId also narrows the corresponding game fields.
export type RoomView<G extends RoomGameId = RoomGameId> = {
  [K in G]: RoomMeta<K> & GameProtocols[K]['view']
}[G]

export const CHAT_MAX_LENGTH = 200
export type ChatMessage = {
  type: 'chat'; sender: Pick<Player, 'id' | 'name' | 'avatar'>; text: string
}

export type RoomAction<G extends RoomGameId = RoomGameId> =
  | GameProtocols[G]['action']
  | { type: 'pack'; id: string }
  | { type: 'leave' }
export type ClientMessage<G extends RoomGameId = RoomGameId> =
  | ({ type: 'join' } & Identity)
  | VoiceRequest
  | { type: 'chat'; text: string }
  | ({ version: number } & RoomAction<G>)
export type ServerMessage<G extends RoomGameId = RoomGameId> =
  | { type: 'state'; room: RoomView<G> }
  | VoiceEvent
  | ChatMessage
  | { type: 'chatError'; message: string }
  | { type: 'error'; message: string; fatal?: boolean }
  | { type: 'left' }
