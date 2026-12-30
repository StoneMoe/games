import {
  BufferGeometry, Color, Euler, Float32BufferAttribute, Group, MathUtils, Mesh, MeshLambertMaterial, Quaternion, Vector3,
} from 'three'

const milk = 0xfff4de
const ink = 0x322637
const coal = 0x221924
const peach = 0xff8580
const gold = 0xffbd39
const fur = [0xffac51, 0xfff8eb, 0x78b9f4, 0x88d967, 0xffd747, 0xffadb9, 0xfff8ef, 0xe88940]
const clothes = [0x2ab9a9, 0xe06b90, 0xf58842, 0x43abc7, 0x9365cb, 0x5f91cd, 0x4aac75, 0xe94849]
const sides = [-1, 1]

// 同一次运动的零件合成一张带顶点色的网格。耳朵和脸颊用收窄的球体塑形。
class Plush {
  private positions: number[] = []
  private normals: number[] = []
  private colors: number[] = []
  private indices: number[] = []

  oval(color: number, x: number, y: number, z: number, w: number, h: number, d: number,
    tilt = 0, taper = 0, yaw = 0) {
    const size = Math.max(w, h, d)
    const rings = size > .5 ? 12 : size > .25 ? 7 : size > .12 ? 6 : size > .045 ? 4 : 3
    const segments = rings * 2
    const tint = new Color(color)
    const start = this.positions.length / 3
    const rotation = new Quaternion().setFromEuler(new Euler(0, yaw, tilt, 'YZX'))
    const point = new Vector3()
    for (let i = 0; i <= rings; i++) {
      const lat = Math.PI * (i / rings - .5)
      const v = Math.sin(lat), radius = Math.cos(lat)
      const scale = 1 - v * taper
      const shade = .93 + v * .28 - Math.max(0, -v) ** 2 * .21
      for (let j = 0; j < segments; j++) {
        const lon = Math.PI * 2 * j / segments
        const u = radius * Math.sin(lon), f = radius * Math.cos(lon)
        point.set(u * w * scale, v * h, f * d * scale).applyQuaternion(rotation)
        this.positions.push(x + point.x, y + point.y, z + point.z)
        // 用收窄曲面的法线，少量三角面也能让脸和眼睛的反光连续。
        point.set(u / w, (v * scale + taper * radius * radius) / h, f / d).normalize().applyQuaternion(rotation)
        this.normals.push(point.x, point.y, point.z)
        this.colors.push(tint.r * shade, tint.g * shade, tint.b * shade)
        if (i === rings) continue
        const left = start + i * segments + j
        const right = start + i * segments + (j + 1) % segments
        if (i > 0) this.indices.push(left, right, left + segments)
        if (i < rings - 1) this.indices.push(right, right + segments, left + segments)
      }
    }
  }

  mesh(material: MeshLambertMaterial) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    return new Mesh(geometry, material)
  }
}

function ears(face: Plush, index: number) {
  const color = fur[index]
  for (const side of sides) {
    const x = side * .337
    switch (index) {
      case 0: case 7:
        face.oval(color, x, .936, .005, .164, .231, .125, -side * .34, .52)
        face.oval(index === 0 ? 0xff786c : milk, x + .014 * side, .962, .063, .100, .145, .077, -side * .34, .51)
        break
      case 1:
        face.oval(color, side * .218, .919, 0, .108, .256, .095, -side * .225)
        face.oval(0xff9ea3, side * .217, .932, .044, .064, .188, .062, -side * .225)
        break
      case 2: case 6:
        face.oval(index === 6 ? ink : color, x, .934, 0, .164, .164, .107)
        face.oval(index === 6 ? 0x524356 : 0xffb4ac, x, .936, .049, .108, .104, .077)
        break
      case 3:
        face.oval(color, side * .245, .866, .03, .21, .21, .19)
        face.oval(milk, side * .245, .88, .146, .149, .146, .108)
        break
      case 4:
        face.oval(color, side * .097, 1.014, -.008, .065, .113, .05, -side * .8)
        break
      case 5:
        face.oval(0xff879c, side * .399, .913, .1, .132, .174, .11, side * .765, -.28)
        face.oval(0xe96085, side * .41, .911, .16, .085, .122, .075, side * .765, -.27)
    }
  }
  if (index === 4) face.oval(color, 0, 1.062, 0, .071, .132, .053, -.19)
}

function eyes(face: Plush, eyelids: Plush, index: number, poker: boolean) {
  const frog = index === 3
  const distance = frog ? .227 : .195
  const z = frog ? .239 : .329
  const shades = poker && (index === 0 || index === 4 || index === 5)
  const specs = poker && (index === 1 || index === 2)
  for (const s of sides) {
    const x = s * distance
    if (index === 6) face.oval(ink, s * .224, .613, .304, .109, .149, .064, s * .56, 0, s * .34)
    if (shades || specs) {
      face.oval(shades ? coal : gold, x, .656, .377, .166, shades ? .126 : .157, .051, .08 * s, -.07, s * .21)
      face.oval(shades ? 0x3a4058 : fur[index], x, .652, .387, .146, shades ? .108 : .138, .052, .08 * s, -.07, s * .21)
      face.oval(shades ? ink : gold, s * .437, .68, .192, .023, .021, .21, 0, 0, -s * .44)
    }
    if (shades) {
      face.oval(0xaedcee, x - .034, .67, .441, .012, .069, .008, -.60, 0, s * .21)
      face.oval(0xaedcee, x + .018, .674, .435, .008, .04, .009, -.60, 0, s * .21)
    } else {
      const depth = specs ? .435 : index === 6 ? .365 : z
      eyelids.oval(coal, x, 0, depth, .059, .074, .043, 0, 0, s * .21)
      eyelids.oval(0xffffff, x - .012, .025, depth + .038, .020, .021, .013)
      eyelids.oval(0xffeee5, x + .014, -.023, depth + .038, .009, .009, .008)
    }
  }
  if (shades || specs) face.oval(specs ? gold : coal, 0, .681, .408, .082, .018, .021)
  return !shades
}

function muzzle(face: Plush, index: number) {
  for (const s of sides) {
    const y = index === 3 ? .639 : index === 6 ? .472 : .519
    face.oval(peach, s * .323, y, .262, .077, .043, .038, 0, 0, s * .56)
  }
  switch (index) {
    case 3:
      for (const s of sides) face.oval(ink, s * .044, .632, .366, .013, .021, .01)
      face.oval(ink, 0, .497, .356, .161, .072, .023, 0, -.33)
      face.oval(peach, 0, .477, .369, .105, .038, .015)
      break
    case 4:
      face.oval(0xec7222, 0, .491, .359, .121, .065, .099)
      face.oval(0xff9625, 0, .54, .367, .136, .063, .117, 0, .3)
      break
    case 5:
      face.oval(0xff7189, 0, .512, .358, .169, .116, .096)
      for (const s of sides) face.oval(0x882e47, s * .055, .519, .45, .024, .044, .013)
      break
    default:
      if (index === 7) {
        face.oval(milk, 0, .459, .176, .413, .171, .183)
        face.oval(peach, 0, .421, .419, .062, .075, .032)
        for (const s of sides) face.oval(milk, s * .192, .794, .314, .053, .024, .027, s * .27, 0, s * .23)
      }
      face.oval(milk, 0, .506, .347, .199, .14, .082)
      face.oval(coal, 0, .552, .425, index === 1 ? .04 : .063, .039, .034, 0, -.29)
      face.oval(ink, 0, .515, .429, .013, .035, .013)
      for (const s of sides) {
        face.oval(ink, s * .03, .485, .428, .042, .013, .014, -s * .44)
        face.oval(ink, s * .075, .478, .423, .035, .013, .011, s * .33)
      }
      if (index === 1) face.oval(0xffffff, 0, .46, .421, .043, .045, .023)
  }
}

function tabby(face: Plush) {
  for (const s of sides) {
    face.oval(0xd6611f, s * .116, .958, .149, .031, .065, .080, -s * .28, -.54, s * .21)
    for (const n of [-1, 1]) face.oval(ink, s * .452, .499 + n * .053, .211, .103, .011, .011, s * n * .21, 0, s * .41)
  }
  face.oval(0xd6611f, 0, .95, .176, .034, .083, .079, 0, -.49)
}

function sweater(body: Plush, index: number, poker: boolean) {
  const color = clothes[index]
  const sleeve = poker ? 0x343449 : color
  const paw = index === 6 ? ink : index === 7 ? milk : fur[index]
  body.oval(sleeve, 0, -.11, 0, .394, .444, .293, 0, .17)
  body.oval(milk, 0, .021, .211, .197, .231, .109, 0, -.38)
  if (!poker) body.oval(color, 0, .23, .025, .361, .105, .3)
  for (const s of sides) {
    body.oval(sleeve, s * .327, .073, .157, .122, .113, .22, 0, 0, -s * .23)
    body.oval(poker ? milk : color, s * .301, .076, .303, .121, .108, .082)
    body.oval(paw, s * .282, .075, .404, .119, .095, .126)
    for (const n of [-1, 0, 1]) body.oval(paw, s * .282 + n * .061, .056, .459, .049, .065, .073)
    body.oval(poker ? color : milk, s * .071, .161, .31, .060, .072, .039, -1.42 * s, -.48)
  }
  body.oval(gold, 0, .163, .341, .043, .046, .033)
  body.oval(poker ? gold : ink, 0, .055, .325, .021, .021, .018)
}

export function createAnimal(index: number, game: 'headwords' | 'holdem') {
  const poker = game === 'holdem'
  const body = new Plush(), face = new Plush(), pupils = new Plush()
  sweater(body, index, poker)
  face.oval(fur[index], 0, .615, 0, .507, index === 1 || index === 3 ? .349 : .399, .369, 0, .11)
  ears(face, index)
  if (index === 0) tabby(face)
  const blink = eyes(face, pupils, index, poker)
  muzzle(face, index)

  const root = new Group()
  const material = new MeshLambertMaterial({ vertexColors: true })
  const head = face.mesh(material)
  // 猜词时绕脖子抬头，头部和眼睛一起转，避免下巴离开衣领。
  const pivot = poker ? 0 : .385
  if (pivot) {
    head.geometry.translate(0, -pivot, 0)
    head.position.y = pivot
  }
  root.add(body.mesh(material), head)
  const eyesMesh = blink ? pupils.mesh(material) : null
  if (eyesMesh) {
    eyesMesh.position.y = (index === 3 ? .878 : .653) - pivot
    head.add(eyesMesh)
  }
  let previous: number | undefined
  let lift = 0
  function animate(seconds: number, active: boolean, reducedMotion = false) {
    const elapsed = seconds - (previous ?? seconds)
    previous = seconds
    lift = poker || reducedMotion ? Number(active)
      : MathUtils.clamp(lift + elapsed * (active ? 2.5 : -2), 0, 1)
    const pose = MathUtils.smoothstep(lift, 0, 1)
    const t = (reducedMotion && !poker ? 0 : seconds) + index * 1.93
    const breath = Math.sin(t * 2.35)
    head.position.y = pivot + breath * .011 + pose * .025
    head.rotation.z = Math.sin(t * .96) * (.032 + pose * .024)
    head.rotation.x = Math.sin(t * 1.72) * .021 - (poker ? 0 : pose * .23)
    head.rotation.y = Math.sin(t * .84) * .06
    if (eyesMesh) {
      const next = t % (3.05 + index * .18)
      eyesMesh.scale.y = reducedMotion && !poker ? 1 : Math.min(1, .055 + Math.abs(next - .37) * 12)
    }
  }
  return { root, animate }
}
