import { CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, TorusGeometry, type Object3D } from 'three'
import type { Card } from '../../../shared/games/holdem'
import { Parts } from './interior'
import { paint, place, plaque, shade } from './surface'

type Brush = CanvasRenderingContext2D
const paper = '#f0dfc0'
const suit: Record<string, string> = { s: '♠', h: '♥', c: '♣', d: '♦' }
const font = '"Microsoft YaHei","PingFang SC",system-ui,sans-serif'

export function text(c: Brush, label: string, size: number, color: string, x: number, y: number, width: number) {
  c.fillStyle = color
  c.font = 'bold ' + size + 'px ' + font
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(label, x, y, width)
}

export function rounded(c: Brush, x: number, y: number, w: number, h: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}

function pip(c: Brush, value: string, size: number, x: number, y: number) {
  c.font = 'bold ' + size + 'px "Segoe UI Symbol","Arial",sans-serif'
  c.fillText(value, x, y)
}

function drawBack(c: Brush) {
  rounded(c, 0, 0, 240, 332, 19, paper)
  rounded(c, 10, 10, 220, 312, 13, '#79383b')
  c.strokeStyle = '#d4a16499'
  c.lineWidth = 3
  c.save()
  c.clip()
  for (let i = -12; i < 12; i++) {
    c.beginPath()
    c.moveTo(i * 36, 0)
    c.lineTo(i * 36 + 332, 332)
    c.moveTo(i * 36 + 332, 0)
    c.lineTo(i * 36, 332)
    c.stroke()
  }
  c.restore()
  rounded(c, 49, 95, 142, 142, 71, '#e9bd7a')
  rounded(c, 55, 101, 130, 130, 65, '#79383b')
  text(c, '♠', 110, '#ffdf9c', 120, 161, 116)
}

export function playingCard(card: Card | undefined, width: number, highlight = false) {
  const map = paint(240, 332, c => {
    if (!card) return drawBack(c)
    rounded(c, 0, 0, 240, 332, 19, highlight ? '#ffc152' : '#d6bd9e')
    rounded(c, highlight ? 9 : 2, highlight ? 9 : 2, highlight ? 222 : 236, highlight ? 314 : 326, 16, '#f3e5cb')
    const color = 'hd'.includes(card[1]) ? '#b53237' : '#232338'
    const rank = card[0] === 'T' ? '10' : card[0]
    const icon = suit[card[1]]
    for (let i = 0; i < 2; i++) {
      text(c, rank, 83, color, 50, 54, 81)
      pip(c, icon, 50, 49, 119)
      c.translate(240, 332)
      c.rotate(Math.PI)
    }
    pip(c, icon, 154, 124, 169)
  })
  return plaque(map, width, width * 332 / 240)
}

// 一列筹码只画一圈侧壁和一个顶面。Parts 复制这些模板的顶点，下注时只需重新排布。
const rim = new CylinderGeometry(1, 1, 1, 16, 1, true)
const lid = new CircleGeometry(1, 16).rotateX(-Math.PI / 2)
const spot = new CircleGeometry(.017, 5).rotateX(-Math.PI / 2)
const chipColors = [0xc4443a, 0x364e85, 0x249983]

function chipStack(parts: Parts, color: number, x: number, z: number, count: number) {
  const height = count * .044
  const top = .005 + height
  parts.add(rim, color, x, top - height / 2, z, .14, height, .14)
  for (let i = 0; i < count; i++) {
    parts.add(rim, 0xfde5bc, x, .036 + i * .044, z, .142, .009, .142)
  }
  parts.add(lid, color, x, top, z, .14, 1, .14)
  parts.add(lid, 0xf9dfab, x, top + .003, z, .085, 1, .085)
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4
    parts.add(spot, 0xffe8c1, x + .116 * Math.cos(a), top + .003, z + .116 * Math.sin(a), 1, 1, 1)
  }
}

export function chips(parent: Object3D, x: number, z: number, amount: number, scale = 1) {
  if (amount <= 0) return
  const parts = new Parts()
  const count = Math.min(3, Math.ceil(amount / 60))
  for (let col = 0; col < count; col++) {
    const dx = (col - (count - 1) / 2) * .287
    const dz = col % 2 * .1
    const n = Math.min(9, Math.ceil(amount / (count * 10))) - (col === 1 ? 2 : 0)
    chipStack(parts, chipColors[col], dx, dz, n)
  }
  const pile = place(parent, parts.mesh(), x, 0, z)
  pile.scale.setScalar(scale)
  shade(parent, x, z, .57 * count * scale, .68 * scale)
  return pile
}

export function nameplate(name: string, sub: string, active: boolean, w: number, host = false) {
  const map = paint(384, 134, c => {
    const h = sub ? 124 : 83
    rounded(c, 2, 3, 380, h + 5, 31, '#472e26')
    rounded(c, 2, 0, 380, h, 31, active ? '#fac879' : '#f5e4c8')
    rounded(c, 8, 6, 368, h - 12, 27, active ? '#975428' : '#49352e')
    text(c, (host ? '♛ ' : '') + name, sub ? 47 : 52, '#fff1cb', 192, sub ? 39 : 41, 326)
    if (sub) text(c, sub, 40, active ? '#fff3bf' : '#ffcb86', 192, 91, 340)
  })
  return plaque(map, w, w * 134 / 384)
}

export function wordCard(word: string, solved: boolean, active: boolean, w: number) {
  const letters = Array.from(word)
  const double = letters.length > 7
  const map = paint(448, 188, c => {
    rounded(c, 4, 9, 440, 174, 30, '#704630')
    rounded(c, 4, 2, 440, 172, 30, solved ? '#90c9ae' : active ? '#ecac59' : '#c49867')
    rounded(c, 13, 11, 422, 154, 23, solved ? '#def0ca' : active ? '#ffe4a4' : paper)
    const color = solved ? '#285c49' : '#553427'
    if (double) {
      const mid = Math.ceil(letters.length / 2)
      text(c, letters.slice(0, mid).join(''), 58, color, 224, 56, 399)
      text(c, letters.slice(mid).join(''), 58, color, 224, 119, 399)
    } else text(c, word, 91, color, 224, 89, 388)
  })
  return plaque(map, w, w * 188 / 448)
}

export function deckStack(title: string, subtitle: string, poker: boolean) {
  const group = new Group()
  const stack = new Parts()
  for (let i = 0; i < 5; i++) {
    stack.box(i % 2 ? 0xe6c79d : 0xad6e43, 0, .032 + i * .033, .06, .91, .034, 1.24)
  }
  group.add(stack.mesh())
  shade(group, 0, .09, 1.83, 1.96)
  if (poker) {
    const cards: Card[] = ['As', 'Ah']
    for (const [i, card] of cards.entries()) {
      const piece = place(group, playingCard(card, .73), i ? .24 : -.24, .50, .02 + i * .06)
      piece.rotation.set(-.44, 0, i ? -.19 : .19)
    }
    chips(group, .89, .31, 320, 1.12)
    chips(group, -.83, .04, 55, 1.2)
    return group
  }
  for (const s of [-1, 1]) {
    const map = paint(256, 324, c => {
      rounded(c, 0, 0, 256, 324, 23, paper)
      rounded(c, 8, 8, 240, 308, 17, s > 0 ? '#cb745a' : '#cd913c')
      for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) text(c, '✦', 32, '#ffedb69c', 39 + i * 45, 43 + j * 48, 37)
    })
    const piece = place(group, plaque(map, .91, 1.16), s * .295, .56, -.13)
    piece.rotation.set(-.55, 0, -s * .27)
  }
  const face = paint(324, 392, c => {
    rounded(c, 0, 0, 324, 392, 28, '#ffe9bd')
    rounded(c, 9, 9, 306, 374, 23, '#2d7166')
    c.setLineDash([8, 7])
    c.strokeStyle = '#efdc9f'
    c.lineWidth = 3
    c.beginPath()
    c.roundRect(20, 20, 284, 352, 18)
    c.stroke()
    text(c, '✦', 42, '#efcf8e', 63, 66, 45)
    text(c, '✦', 42, '#efcf8e', 261, 66, 45)
    text(c, '?', 157, '#f5d996', 162, 122, 200)
    text(c, title, 62, '#fbebcd', 162, 237, 267)
    text(c, subtitle, 35, '#f0d7ac', 162, 319, 259)
  })
  place(group, plaque(face, 1.04, 1.258), 0, .62, .19).rotation.x = -.52
  return group
}

export function dealerButton() {
  const disc = new Group()
  const mat = new MeshBasicMaterial({ color: 0xe7b968 })
  place(disc, new Mesh(new CylinderGeometry(.16, .16, .048, 24), mat), 0, .026, 0)
  const top = paint(128, 128, c => {
    rounded(c, 1, 1, 126, 126, 64, '#ffe1a2')
    text(c, 'D', 90, '#452f27', 64, 65, 100)
  })
  place(disc, plaque(top, .31, .31), 0, .052, 0).rotation.x = -Math.PI / 2
  place(disc, new Mesh(new TorusGeometry(.14, .007, 4, 24), mat), 0, .053, 0).rotation.x = -Math.PI / 2
  return disc
}

export function journal(title: string) {
  const book = new Group()
  const binding = new Parts()
  binding.box(0x174639, 0, .046, 0, 1.81, .072, 1.31)
  binding.box(0xe0bd8f, 0, .123, 0, 1.75, .105, 1.235)
  binding.box(0x256357, 0, .19, 0, 1.81, .052, 1.31)
  binding.box(0xbe5544, .48, .088, .679, .108, .02, .31)
  const wire = new TorusGeometry(.134, .022, 5, 12).rotateY(Math.PI / 2)
  for (let i = 0; i < 6; i++) binding.add(wire, 0xeac384, -.696 + i * .275, .137, -.609, 1, 1, 1)
  book.add(binding.mesh())
  const cover = paint(512, 368, c => {
    rounded(c, 0, 0, 512, 368, 10, '#306f61')
    c.setLineDash([12, 7])
    c.strokeStyle = '#e3ce8e'
    c.lineWidth = 3
    c.beginPath()
    c.roundRect(14, 12, 484, 344, 18)
    c.stroke()
    text(c, '✦   ✦   ✦', 32, '#f2cf86', 256, 70, 320)
    text(c, '猜词册', 102, '#f7dc9d', 256, 169, 390)
    rounded(c, 79, 246, 354, 72, 34, '#265449')
    text(c, title, 44, paper, 256, 281, 312)
  })
  place(book, plaque(cover, 1.807, 1.31), 0, .218, 0).rotation.x = -Math.PI / 2
  shade(book, 0, .1, 2.98, 2.08, .61)
  book.rotation.y = -.09
  return book
}
