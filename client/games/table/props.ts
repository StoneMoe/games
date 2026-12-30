import {
  BufferGeometry, CircleGeometry, CylinderGeometry, Float32BufferAttribute, Group, LatheGeometry,
  SphereGeometry, TorusGeometry, Vector2,
} from 'three'
import { Parts } from './interior.ts'

const brass = 0xd6a35d
const ivory = 0xffe6bd
const sides = [-1, 1]
const milk = new CircleGeometry(1, 12).rotateX(-Math.PI / 2)

// 靠背和坐垫共用一圈圆角。内圈略鼓，压边收向背面。
function cushion() {
  const positions: number[] = []
  const indices: number[] = []
  const count = 16
  for (const [size, z] of [[.79, -.5], [1, -.29], [1, .15], [.91, .42], [.48, .54]]) {
    const start = positions.length / 3
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count
      const u = Math.cos(a), v = Math.sin(a)
      positions.push(Math.sign(u) * Math.sqrt(Math.abs(u)) * size * .5, Math.sign(v) * Math.sqrt(Math.abs(v)) * size * .5, z)
      if (!start) continue
      const left = start + i, right = start + (i + 1) % count
      indices.push(left - count, right - count, left, left, right - count, right)
    }
  }
  const front = positions.length / 3 - count
  for (let i = 1; i < count - 1; i++) {
    indices.push(0, i + 1, i, front, front + i, front + i + 1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function createChair(poker: boolean): Group {
  const chair = new Parts()
  const wood = poker ? 0x734337 : 0xb66b3e
  const fabric = poker ? 0x92403e : 0x639c84
  const border = poker ? 0xb87352 : 0xb4ca8b
  const pad = cushion()
  const pin = new SphereGeometry(1, 7, 3)
  const leg = new CylinderGeometry(.065, .045, 1, 7)
  for (const side of sides) {
    for (const z of [-.4, .4]) {
      chair.add(leg, wood, .49 * side, -1.13, z, 1, .84, 1, side * .08)
    }
    chair.add(leg, wood, .5 * side, -.21, -.48, 1, .87, 1)
  }
  chair.add(pad, wood, 0, .27, -.54, 1.46, 1.02, .17)
  chair.add(pad, border, 0, .258, -.468, 1.38, .94, .175)
  chair.add(pad, fabric, 0, .26, -.437, 1.298, .867, .22)
  for (const x of [-.39, 0, .39]) {
    for (const y of [.1, .413]) {
      chair.add(pin, poker ? brass : 0x417466, x, y, -.331, .036, .036, .026)
    }
  }
  pad.rotateX(-Math.PI / 2)
  chair.add(pad, wood, 0, -.757, 0, 1.34, .14, 1.14)
  chair.add(pad, fabric, 0, -.638, 0, 1.27, .174, 1.10)
  const group = new Group()
  group.add(chair.mesh())
  return group
}

// 用一条截面线旋转成型，保留杯口厚度和内壁，避免使用透明材质。
function profile(points: [number, number][], segments = 24) {
  return new LatheGeometry(points.map(([radius, y]) => new Vector2(radius, y)), segments)
}

function mug(tea: Parts) {
  const cup = 0x6ab5a0
  const shape = profile([[.094, 0], [.142, .026], [.17, .095], [.176, .245], [.17, .255], [.157, .255], [.15, .245], [.15, .20]])
  tea.add(shape, cup, 0, 0, 0, 1, 1, 1)
  const ring = new TorusGeometry(.082, .021, 6, 14)
  tea.add(ring, cup, -.18, .149, 0, 1, 1, 1)
  tea.add(new CylinderGeometry(.154, .154, .012, 24), 0xb56a3a, 0, .223, 0, 1, 1, 1)
  for (const side of sides) {
    for (let i = 0; i < 3; i++) {
      tea.add(milk, ivory, side * (.047 - i * .007), .230, -.062 + i * .057, .057 - i * .009, 1, .027, 0, side * .56)
    }
  }
  tea.add(milk, ivory, 0, .231, 0, .011, 1, .115)
  tea.add(new CylinderGeometry(.176, .176, .012, 24), ivory, 0, .198, 0, 1, 1, 1)
}

function cookies(tea: Parts, x: number, z: number) {
  const plate = profile([[.128, 0], [.193, .011], [.233, .051], [.231, .06], [.212, .06], [.167, .027], [0, .027]])
  tea.add(plate, ivory, x, -.026, z, 1, 1, 1)
  const cookie = profile([[.074, 0], [.108, .009], [.109, .037], [.09, .051], [0, .051]], 12)
  const chocolate = new SphereGeometry(1, 5, 2, 0, Math.PI * 2, 0, Math.PI / 2)
  for (const side of sides) {
    const y = side < 0 ? .003 : .037
    const tilt = side < 0 ? 0 : -.19
    const cx = x + side * .066, cz = z - side * .042
    tea.add(cookie, side < 0 ? 0xcd7834 : 0xe19a48, cx, y, cz, 1, 1, 1, tilt)
    for (let i = 0; i < 6; i++) {
      const radius = Math.sqrt(i) * .037
      const angle = i * 2.4 + side
      const dx = Math.cos(angle) * radius - tilt * .051
      tea.add(chocolate, 0x5c3524, cx + dx, y + .051 + dx * tilt, cz + Math.sin(angle) * radius, .017, .009, .016, tilt)
    }
  }
}

function tumbler(tea: Parts) {
  const amber = profile([[.112, 0], [.148, .02], [.167, .19], [.161, .2], [.148, .2], [.146, .156]], 16)
  tea.add(amber, 0xc57632, 0, 0, 0, 1, 1, 1)
  tea.add(new CylinderGeometry(.151, .145, .012, 16), 0x753929, 0, .161, 0, 1, 1, 1)
  tea.add(new CylinderGeometry(.151, .15, .012, 16), brass, 0, .032, 0, 1, 1, 1)
  const rim = new TorusGeometry(.156, .009, 5, 16).rotateX(Math.PI / 2)
  tea.add(rim, 0xf4ca86, 0, .195, 0, 1, 1, 1)
  const sugar = cushion()
  tea.add(sugar, ivory, .221, .046, -.038, .089, .089, .085, 0, .06)
  tea.add(sugar, 0xe7c48d, .211, .045, .066, .088, .088, .089, 0, .32)
}

export function createTea(poker: boolean): Group {
  const tea = new Parts()
  const group = new Group()
  const coaster = new CylinderGeometry(.239, .229, .023, 24)
  const offset = poker ? .052 : 0
  tea.add(coaster, poker ? brass : 0x945634, offset, -.014, 0, 1, 1, 1)
  tea.add(coaster, poker ? 0x553330 : 0xb97c4a, offset, -.009, 0, .94, .8, .94)
  if (poker) tumbler(tea)
  else {
    mug(tea)
    cookies(tea, .436, .217)
  }
  const mesh = tea.mesh()
  mesh.position.set(poker ? -offset : -.192, .026, poker ? 0 : -.094)
  group.add(mesh)
  return group
}
