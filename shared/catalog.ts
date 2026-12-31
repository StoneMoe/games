export const catalog = {
  headwords: {
    mode: 'room',
    title: '头顶有词', minPlayers: 2, maxPlayers: 8, kind: 'word-pack', leaderboard: null,
    description: '看别人的词，猜自己是谁！',
    duration: '10–20 分钟', genre: '聚会猜词',
  },
  holdem: {
    mode: 'room',
    title: '德州扑克', minPlayers: 2, maxPlayers: 8, kind: null, leaderboard: null,
    description: '两张底牌，五张公共牌，谁能赢下底池？',
    duration: '每手 2–5 分钟', genre: '虚拟筹码',
  },
  waterfever: {
    mode: 'solo',
    title: '水中套圈', minPlayers: 1, maxPlayers: 1, kind: null,
    leaderboard: { order: 'desc', unit: '分' },
    description: '按下左右喷水键，把彩环送上立柱！',
    duration: '90 秒', genre: '单人街机',
  },
} as const
export type GameId = keyof typeof catalog
export type RoomGameId = { [G in GameId]: (typeof catalog)[G]['mode'] extends 'room' ? G : never }[GameId]
export const defaultGame: RoomGameId = 'headwords'
export function isRoomGame(game: unknown): game is RoomGameId {
  return typeof game === 'string' && Object.hasOwn(catalog, game) && catalog[game as GameId].mode === 'room'
}
export type ContentKind = NonNullable<(typeof catalog)[GameId]['kind']>
export type PackGameId = { [G in GameId]: (typeof catalog)[G]['kind'] extends 'word-pack' ? G : never }[GameId]
export function isWordPackGame(game: unknown): game is PackGameId {
  return typeof game === 'string' && Object.hasOwn(catalog, game) && catalog[game as GameId].kind === 'word-pack'
}
export const workshopGames = Object.keys(catalog).filter(isWordPackGame)

export type RankedGameId = { [G in GameId]: (typeof catalog)[G]['leaderboard'] extends null ? never : G }[GameId]
export function isRankedGame(game: unknown): game is RankedGameId {
  return typeof game === 'string' && Object.hasOwn(catalog, game) && !!catalog[game as GameId].leaderboard
}
export const rankedGames = Object.keys(catalog).filter(isRankedGame)
