import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry,
  Euler, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry,
  Quaternion, SphereGeometry, SRGBColorSpace, Vector3,
} from 'three'

const sides = [-1, 1]
const floor = -1.55
const gold = 0xd7a46b

// 将同一件物品的零件合成一个网格。固定的远景烘焙光照，桌边能转动的物品保留法线。
export class Parts {
  private points: number[] = []
  private colors: number[] = []
  private faces: number[] = []
  private normals?: number[]
  private cube = new BoxGeometry()

  constructor(baked = false) {
    if (!baked) this.normals = []
  }

  add(shape: BufferGeometry, color: number, x: number, y: number, z: number,
    w: number, h: number, d: number, tilt = 0, yaw = 0, glow = false) {
    const base = new Color(color)
    const start = this.points.length / 3
    const { position, normal } = shape.attributes
    const point = new Vector3()
    const rotation = new Quaternion().setFromEuler(new Euler(0, yaw, tilt))
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i)
      point.set(point.x * w, point.y * h, point.z * d).applyQuaternion(rotation)
      this.points.push(point.x + x, point.y + y, point.z + z)
      if (this.normals) {
        point.fromBufferAttribute(normal, i)
        point.set(point.x / w, point.y / h, point.z / d).normalize().applyQuaternion(rotation)
        this.normals.push(point.x, point.y, point.z)
        this.colors.push(base.r, base.g, base.b)
        continue
      }
      // 底部接收地板的暖色反射，物体上缘混入从窗边散射来的间接光。
      const edge = position.getY(i)
      const wash = Math.max(0, 1 - Math.abs(point.x + x) / 8)
      point.fromBufferAttribute(normal, i).applyQuaternion(rotation)
      const light = glow ? 1 : .65 + .25 * point.y - .18 * point.x + .09 * point.z + .084 * edge
      this.colors.push(base.r * light + .022 * wash, base.g * light + .014 * wash, base.b * light + .019)
    }
    for (const i of shape.index!.array) this.faces.push(start + i)
  }

  box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
    this.add(this.cube, color, x, y, z, w, h, d, tilt)
  }

  mesh() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.points, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.faces)
    if (this.normals) {
      geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
      return new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true }))
    }
    return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true }))
  }
}

class Furniture extends Parts {
  private leaf = new SphereGeometry(1, 6, 4)
  private bulb = new SphereGeometry(1, 5, 3)
  private cylinder = new CylinderGeometry(1, 1, 1, 10)
  private shade = new CylinderGeometry(.56, 1, 1, 10)
  private pot = new CylinderGeometry(1, .71, 1, 10)

  planter(x: number, y: number, z: number, scale: number, night: boolean) {
    const colors = night ? [0x26463b, 0x53754a, 0x41715c] : [0x53804a, 0x95b553, 0x69a671]
    this.add(this.pot, night ? 0x774736 : 0xc26244, x, y + .31 * scale, z, .38 * scale, .62 * scale, .38 * scale)
    this.add(this.cylinder, night ? gold : 0xf6dca8, x, y + .57 * scale, z, .405 * scale, .12 * scale, .405 * scale)
    this.add(this.cylinder, 0x49302d, x, y + .635 * scale, z, .34 * scale, .014, .34 * scale)
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.4 + x
      const lean = .13 + .14 * i
      const length = scale * (.91 - i * .041)
      const spread = Math.sin(lean) * length
      this.add(this.leaf, colors[i % 3], x + Math.cos(angle) * spread, y + .54 * scale + Math.cos(lean) * length,
        z - Math.sin(angle) * spread, scale * .16, length, scale * .066, -lean, angle)
    }
  }

  pendant(x: number, z: number, night: boolean) {
    this.add(this.cylinder, 0x563c34, x, 4.96, z, .02, 5, .02)
    this.add(this.cylinder, gold, x, 2.43, z, .116, .22, .116)
    this.add(this.shade, night ? 0x3c6358 : 0xd77f55, x, 2.19, z, .53, .45, .53)
    this.add(this.cylinder, gold, x, 1.98, z, .546, .065, .546)
    this.add(this.leaf, 0xfbd8a1, x, 1.95, z, .165, .133, .165, 0, 0, true)
  }

  stringLights(side: number) {
    const step = .395
    for (let i = 0; i < 13; i++) {
      const a = wireHeight(side, i), b = wireHeight(side, i + 1)
      const x = side * (2.43 + i * step)
      this.box(0x553937, x + side * step / 2, (a + b) / 2, -5.49, Math.hypot(step, b - a) + .012, .021, .022, side * Math.atan2(b - a, step))
      this.box(0x654630, x, a - .048, -5.49, .052, .096, .05)
      this.add(this.bulb, i % 3 === 0 ? 0xe8a169 : 0xf8cc93, x, a - .133, -5.49, .065, .079, .065, 0, 0, true)
    }
  }

}

function wireHeight(side: number, i: number) {
  return 2.99 - (1 + side * .13) * Math.sin(Math.PI * i / 13)
}

function texture(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  return { map, ctx: canvas.getContext('2d')! }
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, r)
  const alpha = color.length === 9 ? parseInt(color.slice(7), 16) : 255
  for (const stop of [0, .26, .52, .78, 1]) {
    const opacity = Math.round(alpha * (1 - stop * stop) ** 3)
    light.addColorStop(stop, color.slice(0, 7) + opacity.toString(16).padStart(2, '0'))
  }
  ctx.fillStyle = light
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
}

// 窗外的晚霞、远山和灯火只画一次，避免为远景创建额外的网格。
function landscape(night: boolean) {
  const { map, ctx } = texture(512, 384)
  const sky = ctx.createLinearGradient(0, 0, 0, 384)
  sky.addColorStop(0, night ? '#25283e' : '#71829e')
  sky.addColorStop(.64, night ? '#565483' : '#dfa17e')
  sky.addColorStop(.94, night ? '#bf8375' : '#efc799')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 512, 384)
  const x = 306, y = 176
  glow(ctx, x, y, 165, night ? '#a9c4ea58' : '#ffcf8a88')
  glow(ctx, x, y, 72, night ? '#ffe6b865' : '#ffdb9b96')
  ctx.fillStyle = night ? '#d8cfbb' : '#f6d29e'
  ctx.beginPath()
  ctx.arc(x, y, 24, 0, Math.PI * 2)
  ctx.fill()
  for (let i = 0; i < (night ? 50 : 9); i++) {
    ctx.fillStyle = night ? '#ffe2bfa6' : '#ffe6c048'
    ctx.beginPath()
    ctx.ellipse((i * 119 + 48) % 512, (i * 43 + 108) % 204, night ? 1 : 48, night ? 1 : 4, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  const hills = night ? ['#534e70', '#463f5d', '#333449'] : ['#c78970', '#ac746a', '#815664']
  hills.forEach((color, i) => {
    const haze = ctx.createLinearGradient(0, 205 + i * 42, 0, 293 + i * 42)
    haze.addColorStop(0, color)
    haze.addColorStop(1, night ? '#785275' : '#d49680')
    ctx.fillStyle = haze
    ctx.beginPath()
    ctx.moveTo(0, 384)
    for (let u = 0; u <= 512; u += 8) {
      ctx.lineTo(u, 235 + i * 42 + Math.sin(u * .016 + i * 4) * 21 + Math.cos(u * .034) * 9)
    }
    ctx.lineTo(512, 384)
    ctx.fill()
  })
  for (let i = 0; i < 33; i++) {
    const x = (i * 163) % 512, y = 323 + (i * 29) % 41
    ctx.fillStyle = night ? '#e3b17f' : '#ffdda777'
    ctx.fillRect(x, y, 4, 3)
    if (night) glow(ctx, x, y, 10, '#ffbf6660')
  }
  const vignette = ctx.createRadialGradient(256, 185, 104, 256, 185, 337)
  vignette.addColorStop(0, '#37222e00')
  vignette.addColorStop(1, '#37222e61')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, 512, 384)
  return map
}

function poster(ctx: CanvasRenderingContext2D, x: number, y: number, night: boolean, suit: string) {
  const warm = suit === '♥' || suit === '♦'
  ctx.save()
  ctx.translate(x, y)
  ctx.shadowColor = '#25151075'
  ctx.shadowBlur = 8
  ctx.shadowOffsetY = 4
  ctx.fillStyle = night ? '#211f23' : '#724935'
  ctx.fillRect(-42, -53, 84, 106)
  ctx.shadowBlur = ctx.shadowOffsetY = 0
  ctx.fillStyle = night ? '#b68752' : '#d2aa73'
  ctx.fillRect(-40, -51, 80, 102)
  ctx.fillStyle = night ? warm ? '#582638' : '#2f3a3a' : '#dfc9a3'
  ctx.fillRect(-38, -49, 76, 98)
  if (night) {
    ctx.strokeStyle = ctx.fillStyle = '#b69262'
    ctx.strokeRect(-33, -44, 66, 88)
    ctx.font = 'bold 57px serif'
    ctx.textAlign = 'center'
    ctx.fillText(suit, 0, 15)
  } else {
    ctx.fillStyle = warm ? '#d29b54' : '#ce7c56'
    ctx.beginPath()
    ctx.arc(warm ? -10 : 10, -9, 19, 0, Math.PI * 2)
    ctx.fill()
    for (const side of sides) {
      ctx.fillStyle = side < 0 ? '#bd795e' : '#708e6c'
      ctx.beginPath()
      ctx.moveTo(-32, 16)
      ctx.quadraticCurveTo(22 * side, -37 + side * 7, 32, 29)
      ctx.lineTo(32, 43)
      ctx.lineTo(-32, 43)
      ctx.fill()
    }
  }
  ctx.restore()
}

function wallpaper(night: boolean) {
  const { map, ctx } = texture(1024, 512)
  const gradient = ctx.createLinearGradient(0, 0, 0, 512)
  gradient.addColorStop(0, night ? '#131a27' : '#90785b')
  gradient.addColorStop(.56, night ? '#31504a' : '#94a682')
  gradient.addColorStop(.76, night ? '#293b3a' : '#798263')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1024, 512)
  for (let i = 0; i < 1024; i += 16) {
    ctx.fillStyle = night ? '#13222324' : '#fbe8ad14'
    ctx.fillRect(i, 0, 8, 370)
  }
  for (const side of sides) {
    glow(ctx, 512 + side * 317, 309, 182, night ? '#ec9c552e' : '#ffcb844c')
    poster(ctx, 512 + side * 202, 299 + side * 4, night, side < 0 ? '♥' : '♠')
    for (let i = 0; i < 13; i++) {
      glow(ctx, 512 + side * (143 + i * 23.4), Math.round((7.58 - wireHeight(side, i)) * 57), 32, '#ffb96764')
    }
  }
  ctx.fillStyle = night ? '#241c24' : '#734a3c'
  ctx.fillRect(0, 366, 1024, 146)
  ctx.fillStyle = night ? '#492e28' : '#9c6646'
  for (let i = 0; i < 1024; i += 26) ctx.fillRect(i, 370, 25, 142)
  const shadow = ctx.createLinearGradient(0, 366, 0, 512)
  shadow.addColorStop(0, '#3c1d20bb')
  shadow.addColorStop(.33, '#3c1d2000')
  shadow.addColorStop(1, '#160d1988')
  ctx.fillStyle = shadow
  ctx.fillRect(0, 366, 1024, 146)
  glow(ctx, 512, 376, 191, night ? '#95a3d921' : '#f4bb7534')
  glow(ctx, 512, 344, 321, night ? '#6a81aa12' : '#fbb77030')
  ctx.shadowColor = '#28151875'
  ctx.shadowBlur = 15
  ctx.fillStyle = '#291e23'
  ctx.fillRect(370, 396, 284, 8)
  for (const side of sides) ctx.fillRect(449 + side * 312, 386, 126, 132)
  return map
}

function sidePanel(night: boolean) {
  const { map, ctx } = texture(512, 256)
  const gradient = ctx.createLinearGradient(0, 0, 0, 256)
  gradient.addColorStop(0, night ? '#121626' : '#977247')
  gradient.addColorStop(.5, night ? '#1b3a36' : '#95ac85')
  gradient.addColorStop(.76, night ? '#20332d' : '#7b896b')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 512, 256)
  ctx.fillStyle = night ? '#101e221e' : '#ffd09310'
  for (let x = 0; x < 512; x += 8) ctx.fillRect(x, 0, 4, 200)
  ctx.fillStyle = night ? '#2d1c20' : '#704030'
  ctx.fillRect(0, 193, 512, 63)
  ctx.fillStyle = night ? '#452d28' : '#965f40'
  for (let x = 0; x < 512; x += 13) ctx.fillRect(x, 194, 12, 62)
  for (const x of [64, 256, 448]) {
    glow(ctx, x, 152, 98, '#ef924943')
    glow(ctx, x, 152, 38, '#ffcea57b')
  }
  ctx.scale(.69, .69)
  for (const [i, suit] of ['♦', '♣', '♥', '♠'].entries()) {
    poster(ctx, [180, 283, 460, 563][i], 217, night, suit)
  }
  return map
}

function cabinet(f: Furniture, x: number, night: boolean) {
  const wood = night ? 0x754836 : 0xbb744a
  const edge = night ? 0x966946 : 0xdba26f
  f.box(wood, x, -.4, -5.61, 2.25, 2.3, .52)
  f.box(night ? 0x271c20 : 0x754231, x, .15, -5.34, 2.04, 1.13, .03)
  for (const side of sides) {
    f.box(wood, x + .55 * side, -.966, -5.27, 1.074, .92, .19)
    f.box(0x623629, x + .55 * side, -.966, -5.165, .94, .77, .03)
    f.box(wood, x + .55 * side, -.964, -5.15, .90, .71, .04)
    f.box(gold, x + .22 * side, -.78, -5.093, .091, .091, .08)
  }
  for (const y of [-.44, .13, .73]) f.box(edge, x, y, -5.31, 2.31, .087, .48)
  const books = night ? [0x833243, 0x235254, 0xb16d37, 0x4a354b] : [0xc65643, 0xeca83b, 0x357d75, 0xfed497]
  for (let i = 0; i < 11; i++) {
    const h = .31 + (i * 7 % 10) * .017
    const u = x - .86 + i * .17
    const v = i % 5 === 0 ? -.39 : .18
    f.box(books[i % 4], u, v + h / 2, -5.19, .156, h, .21)
    f.box(gold, u, v + .08, -5.08, .145, .028, .01)
  }
  for (let i = 0; i < 3; i++) {
    f.box(books[i], x + .36, -.31 + i * .135, -5.21, .68 + .05 * i, .128, .215)
  }
}

function parquet(night: boolean) {
  const { map, ctx } = texture(512, 512)
  ctx.fillStyle = night ? '#231b20' : '#774130'
  ctx.fillRect(0, 0, 512, 512)
  const planks = night ? ['#41292c', '#3f2728', '#452e30'] : ['#a7684c', '#9b6349', '#a16446']
  for (let i = 0; i < 32; i++) {
    for (let j = -1; j < 6; j++) {
      ctx.fillStyle = planks[(i + j + 1) % 3]
      ctx.fillRect(j * 96 + (i * 37) % 96, i * 16, 95.5, 15.5)
    }
  }
  for (const side of sides) {
    glow(ctx, 256 + side * 106, 34, 26, '#1d1015c7')
    glow(ctx, 256 + side * 154, 14, 47, '#1d1015cf')
    glow(ctx, 256 + side * 223, 92, 35, '#1d1015c7')
  }
  glow(ctx, 256, 171, 154, '#251621ee')
  // 同一高度下，地板和地毯共用一个平面，避免远处深度闪烁。
  ctx.fillStyle = night ? '#552532' : '#a54636'
  ctx.strokeStyle = night ? '#a06b3d' : '#dfaa68'
  for (const r of [116, 112, 106]) {
    ctx.beginPath()
    ctx.arc(256, 171, r, 0, 2 * Math.PI)
    if (r === 116) ctx.fill()
    ctx.stroke()
  }
  glow(ctx, 256, 171, 125, '#150f1cab')
  return map
}

function sideWalls(room: Group, f: Furniture, night: boolean, rim: number, trim: number) {
  const geometry = new PlaneGeometry(18, 9)
  const material = new MeshBasicMaterial({ map: sidePanel(night) })
  f.box(trim, 0, 7.46, 3, 18, .04, 18)
  for (const side of sides) {
    const wall = new Mesh(geometry, material)
    wall.position.set(side * 9, 2.95, 3)
    wall.rotation.y = -side * Math.PI / 2
    room.add(wall)
    f.box(rim, side * 8.96, .52, 3, .22, .105, 18)
    for (const z of [-3.75, 3, 9.75]) {
      f.box(trim, side * 8.94, 2.95, z, .17, 9, .39)
      f.box(gold, side * 8.75, 2.05, z, .29, 1.12, .34)
      f.box(0xf3c98f, side * 8.57, 2.05, z, .18, .92, .42)
    }
    f.planter(side * 7.84, floor, -2.75, 1.24, night)
  }
}

export function createInterior(game: 'headwords' | 'holdem'): Group {
  const room = new Group()
  const f = new Furniture(true)
  const night = game === 'holdem'
  const trim = night ? 0x714333 : 0xa46442
  const rim = night ? 0xa5774b : 0xd99768
  const wall = new Mesh(new PlaneGeometry(18, 9), new MeshBasicMaterial({ map: wallpaper(night) }))
  wall.position.set(0, 2.95, -6)
  const view = new Mesh(new PlaneGeometry(4.8, 3.6), new MeshBasicMaterial({ map: landscape(night) }))
  view.position.set(0, 2.12, -5.9)
  const ground = new Mesh(new PlaneGeometry(18, 18), new MeshBasicMaterial({ map: parquet(night) }))
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, floor, 3)
  room.add(wall, view, ground)
  sideWalls(room, f, night, rim, trim)
  f.box(trim, 0, .52, -5.96, 18, .16, .14)
  f.box(rim, 0, .59, -5.93, 18, .034, .16)
  f.box(trim, 0, .34, -5.7, 5.27, .18, .61)
  f.box(rim, 0, .448, -5.69, 5.31, .055, .64)
  f.box(trim, 0, 3.92, -5.83, 5.06, .18, .23)
  f.box(rim, 0, 2.78, -5.81, 4.84, .079, .17)
  for (const side of sides) {
    f.box(trim, side * 2.43, 2.12, -5.78, .18, 3.53, .31)
    f.box(rim, side * 2.33, 2.12, -5.71, .052, 3.52, .13)
    f.box(rim, side * 1.19, 2.12, -5.81, .079, 3.54, .17)
    f.box(trim, side * 7.58, 2.95, -5.93, .19, 9, .28)
    cabinet(f, side * 5.48, night)
    f.planter(side * 5.03, .78, -5.52, .45 + side * .038, night)
    f.planter(side * 3.72, floor, -4.79, 1.15 - side * .09, night)
    f.pendant(side * 4.68, -3.25, night)
    f.stringLights(side)
  }
  f.planter(1.92, .48, -5.62, .38, night)
  f.box(0xe39f55, -1.81, .56, -5.69, .61, .15, .28)
  f.box(night ? 0x882735 : 0x438673, -1.75, .711, -5.69, .56, .14, .26)
  f.box(0xffecb2, -1.75, .711, -5.55, .48, .085, .01)
  room.add(f.mesh())
  const { map, ctx } = texture(64, 64)
  glow(ctx, 32, 32, 32, '#ffc68c')
  const light = new Mesh(new PlaneGeometry(2.16, 2.16), new MeshBasicMaterial({
    map, transparent: true, opacity: night ? .28 : .23, depthWrite: false,
  }))
  light.position.set(4.68, 1.97, -3.04)
  const left = light.clone()
  left.position.x *= -1
  room.add(light, left)
  return room
}
