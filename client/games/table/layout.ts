import { Group, MathUtils, type Object3D } from 'three'
import type { Player, RoomView } from '../../../shared/protocol'
import type { PokerSeat } from '../../../shared/games/holdem'
import { createAnimal } from './animals'
import { createChair } from './props'
import { place, plaque, paint, shade } from './surface'
import { chips, dealerButton, deckStack, journal, nameplate, playingCard, rounded, text, wordCard } from './pieces'

export type Pick = 'center' | 'invite' | 'hand' | 'chips' | { player: string }
export function interactive<T extends Object3D>(item: T, action: Pick) {
  item.userData.pick = action
  return item
}

function others(room: RoomView) {
  const i = room.players.findIndex(p => p.id === room.me)
  return room.players.slice(i + 1).concat(room.players.slice(0, i))
}

// 排名只影响屏幕上的名牌。房间座位和三维场景仍按原来的顺序围桌。
export function rankedPlayers(room: RoomView<'headwords'>) {
  const rank = (p: Player) => {
    const i = room.solved.indexOf(p.id)
    return i < 0 ? room.solved.length : i
  }
  return [...room.players].sort((a, b) => rank(a) - rank(b))
}

export function gains(room: RoomView<'holdem'>, id: string) {
  return room.results.flatMap(r => r.winners).reduce((n, w) => w.id === id ? n + w.amount : n, 0)
}

export function seatNote(room: RoomView<'holdem'>, seat: PokerSeat) {
  const id = seat.id
  if (seat.status === 'out') return '旁观'
  if (seat.status === 'folded') return '已弃牌'
  if (room.phase === 'finished') {
    const won = gains(room, id)
    return won ? '赢得 ' + won : '已结算'
  }
  if (seat.status === 'allin') return '全下'
  if (id === room.turn) return '行动中'
  return seat.lastAction || '等待行动'
}

function caption(room: RoomView, p: Player) {
  if (!p.online) return '暂时离线'
  if (room.gameId !== 'holdem' || room.phase === 'waiting') return ''
  const seat = room.seats.find(s => s.id === p.id)!
  if (room.phase === 'finished') {
    const won = gains(room, p.id)
    return won ? '赢得 ' + won : ''
  }
  if (room.turn === p.id) return '行动中'
  if (seat.status === 'allin') return '全下'
  return seat.status === 'active' && seat.bet ? '已下 ' + seat.bet : ''
}

// 沿圆桌取点，按眼睛到座位的视角均分，让近处的同桌不遮住远处的角色。
export function seating(room: RoomView, aspect: number, eyeZ: number) {
  const players = others(room)
  const count = players.length
  const narrow = aspect < 1
  const span = narrow ? Math.min(.67, aspect * .90) : Math.min(1.07, aspect * .63)
  const step = MathUtils.clamp(span / Math.max(1, count - 1), narrow ? .21 : .164, narrow ? .31 : count < 3 ? .5 : .414)
  const size = count <= 2 ? 1.33 : count <= 4 && !narrow ? 1.21 : count <= 6 ? 1.07 : .99
  const positions: { p?: Player; theta: number }[] = players.map((p, i) => ({ p, theta: step * (i - (count - 1) / 2) }))
  // 空椅只在等待时展示。保持已入座的朋友居中，小屏可以转头看两侧。
  if (room.phase === 'waiting') {
    for (let i = 0; i < 5 - count; i++) {
      const distance = count ? step * (count - 1) / 2 + .245 * (1 + Math.floor(i / 2)) : .249 * Math.ceil(i / 2)
      if (distance < .68) positions.push({ theta: distance * (i % 2 ? 1 : -1) })
    }
  }
  return positions.map(({ p, theta }) => {
    const radius = 3.04 + .235 * size
    const angle = theta + Math.asin(Math.min(1, eyeZ / radius * Math.abs(Math.sin(theta)))) * Math.sign(theta)
    return { p, theta, angle, x: radius * Math.sin(angle), z: -radius * Math.cos(angle), size }
  })
}
export type Seat = ReturnType<typeof seating>[number]

export function guest(parent: Group, room: RoomView, seat: Seat) {
  const { p, x, z, size, angle, theta } = seat
  const dark = room.gameId === 'holdem'
  const root = place(parent, new Group(), x, 0, z)
  interactive(root, p ? { player: p.id } : 'invite')
  const chair = place(root, createChair(dark), 0, 0, 0)
  chair.rotation.y = -angle
  if (!p) {
    const badge = paint(144, 144, c => {
      rounded(c, 2, 2, 140, 140, 70, '#4e3628')
      rounded(c, 7, 6, 130, 130, 65, '#efd3a0')
      rounded(c, 15, 14, 114, 114, 57, dark ? '#32554c' : '#48745e')
      text(c, '+', 102, '#ffebbc', 72, 65, 110)
    })
    const plus = place(root, plaque(badge, .53, .53), 0, .43, .035)
    plus.rotation.y = -theta
    return
  }
  const animal = createAnimal(p.avatar, room.gameId)
  root.add(animal.root)
  animal.root.scale.setScalar(size)
  animal.root.rotation.y = -angle * .57
  const shadow = place(root, new Group(), 0, 0, 0)
  shadow.rotation.y = -angle
  for (const s of [-1, 1]) shade(shadow, s * .285 * size, .4 * size, .5 * size, .44 * size, .64)
  return animal.animate
}

// 牌背只画一次，所有暗牌共用同一份几何和贴图，随本次桌面一起释放。
export function seatItems(parent: Group, room: RoomView, seats: Seat[]) {
  let back: ReturnType<typeof playingCard> | undefined
  for (const seat of seats) {
    const p = seat.p
    if (!p) continue
    const group = seatLabels(parent, room, seat, p)
    if (room.gameId !== 'holdem' || room.phase === 'waiting') continue
    const player = room.seats.find(s => s.id === p.id)!
    if (player.status === 'out' || player.status === 'folded') continue
    const hidden = player.cards.length === 0
    const cards = hidden ? hiddenCards() : player.cards.map(c => playingCard(c, .44))
    seatCards(group, seat, player, cards)
  }
  function hiddenCards() {
    back ??= playingCard(undefined, .35)
    return [back.clone(), back.clone()]
  }
}

function seatLabels(parent: Group, room: RoomView, seat: Seat, p: Player) {
  const { x, z, theta, size } = seat
  const active = room.turn === p.id
  const group = place(parent, new Group(), x, 0, z)
  interactive(group, { player: p.id })
  const poker = room.gameId === 'holdem' && room.phase !== 'waiting'
  const scale = Math.min(1, (4.5 - z) / 7.6)
  const width = Math.min(1.51, size * (room.players.length >= 7 ? 1.09 : 1.26)) * scale
  const sub = caption(room, p)
  // 牌桌已有座位表，只给行动、下注和获奖者挂提示。同头像时保留姓名以便辨认。
  if (poker && !sub && !room.players.some(other => other.id !== p.id && other.avatar === p.avatar)) return group
  const tag = nameplate(p.name, sub, active, width, p.id === room.host)
  tag.rotation.set(-.28, -theta, 0, 'YXZ')
  const depth = poker ? .24 : .92
  const height = poker ? size * 1.29 : sub ? width * .17 : .124
  place(group, tag, -Math.sin(theta) * depth, height, depth)
  if (room.gameId === 'headwords' && room.phase !== 'waiting') {
    const label = wordCard(room.words[p.id], room.solved.includes(p.id), active, width)
    place(group, label, -.25 * Math.sin(theta), size * 1.32, .27)
    label.rotation.set(-.11, -theta, active ? .04 : -.028, 'YXZ')
  }
  return group
}

function seatCards(group: Group, seat: Seat, s: PokerSeat, cards: Object3D[]) {
  const { angle, theta } = seat
  const front = place(group, new Group(), 0, 0, 0)
  front.rotation.y = -angle
  for (const [i, side] of [-1, 1].entries()) {
    const card = cards[i]
    place(front, card, side * .163, .106 + i * .021, 1.07)
    card.rotation.set(-1.31, 0, -.17 * side)
    if (s.cards.length) {
      card.rotation.set(-.38, angle - theta, -.12 * side, 'YXZ')
      card.position.y = .329
    }
  }
  chips(front, .54, 1.13, s.bet, .82)
}

function potLabel(amount: number) {
  const map = paint(368, 96, c => {
    rounded(c, 1, 1, 366, 94, 48, '#c3985a')
    rounded(c, 5, 5, 358, 86, 43, '#173731')
    text(c, '底池   ' + amount.toLocaleString(), 56, '#f9d18c', 184, 46, 318)
  })
  return plaque(map, 1.24, .324)
}

function community(parent: Group, room: RoomView<'holdem'>, narrow: boolean) {
  const row = place(parent, new Group(), 0, 0, .23)
  interactive(row, 'center')
  if (narrow) row.scale.setScalar(.82)
  const blank = room.board.length < 5 ? paint(180, 248, c => {
    rounded(c, 2, 2, 176, 244, 16, '#204b40')
    c.strokeStyle = '#c1bc805c'
    c.lineWidth = 4
    c.setLineDash([9, 9])
    c.stroke()
    text(c, '♠', 82, '#baac795c', 90, 119, 95)
  }) : undefined
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * .552
    const card = room.board[i]
    const item = card ? playingCard(card, .51) : plaque(blank!, .51, .706)
    place(row, item, x, .18, 0)
    item.rotation.x = -1.075
    if (card) {
      item.userData.board = i
      shade(row, x, 0, .79, 1.12, .49)
    }
  }
  const pot = place(parent, potLabel(room.pot), 0, .254, -.70)
  pot.rotation.x = -.27
  interactive(pot, 'center')
  const potChips = chips(parent, -1.12, -.66, room.pot, .98)
  if (potChips) potChips.name = 'pot'
  const mine = room.seats.find(s => s.id === room.me)!
  const pile = chips(parent, narrow ? .735 : 1.53, 1.3, mine.stack, narrow ? .77 : 1.08)
  if (pile) interactive(pile, 'chips')
  if (room.dealer === room.me) place(parent, dealerButton(), narrow ? -.4 : -.72, 0, 1.3)
}

export function packActionLabel(room: RoomView<'headwords'>) {
  if (room.host !== room.me) return '查看词包'
  return room.pack ? '更换词包' : '选择词包'
}

export function middle(parent: Group, room: RoomView, narrow: boolean) {
  if (room.gameId === 'holdem' && room.phase !== 'waiting') {
    community(parent, room, narrow)
    return
  }
  const words = room.gameId === 'headwords'
  if (words && room.phase !== 'waiting') {
    const book = journal(room.pack?.title ?? '')
    place(parent, interactive(book, 'center'), 0, 0, narrow ? .56 : .32)
    if (!narrow) book.scale.setScalar(.92)
    return book
  }
  const label = words ? room.pack?.title ?? '创意工坊' : ''
  const stack = deckStack(Array.from(label).slice(0, 5).join(''), words ? packActionLabel(room) : '', !words)
  interactive(stack, 'center')
  place(parent, stack, 0, 0, .58)
  stack.scale.setScalar(room.players.length > 1 ? .78 : .89)
  return stack
}
