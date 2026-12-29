export const catalog = {
  headwords: {
    title: '头顶有词', minPlayers: 2, maxPlayers: 8, kind: 'word-pack',
    description: '看别人的词，猜自己是谁！',
    duration: '10–20 分钟', genre: '聚会猜词',
  },
  holdem: {
    title: '德州扑克', minPlayers: 2, maxPlayers: 8, kind: null,
    description: '两张底牌，五张公共牌，谁能赢下底池？',
    duration: '每手 2–5 分钟', genre: '虚拟筹码',
  },
} as const
export type GameId = keyof typeof catalog
export const defaultGame: GameId = 'headwords'
export type ContentKind = NonNullable<(typeof catalog)[GameId]['kind']>
export type PackGameId = { [G in GameId]: (typeof catalog)[G]['kind'] extends 'word-pack' ? G : never }[GameId]
export function isWordPackGame(game: unknown): game is PackGameId {
  return typeof game === 'string' && Object.hasOwn(catalog, game) && catalog[game as GameId].kind === 'word-pack'
}
