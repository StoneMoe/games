import {
  Color, DirectionalLight, Group, HemisphereLight, MathUtils, PerspectiveCamera,
  Raycaster, Scene, Vector2, WebGLRenderer, type Object3D,
} from 'three'
import type { RoomView } from '../../../shared/protocol'
import { createInterior } from './interior'
import { clearGroup, place, tabletop } from './surface'
import { playingCard, wordCard } from './pieces'
import { guest, interactive, middle, seating, seatItems, type Pick, type Seat } from './layout'

type Motion = (elapsed: number) => void

// 底牌随视线移动。坐在同一张桌上的每一个客户端只用本人收到的牌面建模。
function inHand(room: RoomView, hand: Group) {
  if (room.phase === 'waiting') return
  if (room.gameId === 'headwords') {
    const word = room.words[room.me]
    if (word) place(hand, wordCard(word, true, false, 1.58), 0, 0, 0)
    return
  }
  const seat = room.seats.find(s => s.id === room.me)!
  for (const [i, card] of seat.cards.entries()) {
    const part = playingCard(card, .86, room.results.some(p => p.winners.some(w => w.id === room.me && w.best.includes(card))))
    place(hand, part, (i - .5) * .75, 0, i * .012)
    part.rotation.z = i ? -.12 : .12
  }
}

function deal(parent: Object3D, from: number, motions: Motion[]) {
  parent.traverse(item => {
    const n = item.userData.board
    if (n === undefined || n < from) return
    const x = item.position.x, y = item.position.y, angle = item.rotation.x
    motions.push(elapsed => {
      const t = MathUtils.clamp((elapsed - .095 * (n - from)) / .38, 0, 1)
      const lift = Math.sin(Math.PI * t)
      item.position.x = x + 1.25 * (1 - t) ** 2
      item.position.y = y + .35 * lift
      item.rotation.x = angle + lift * .45
      item.rotation.y = (1 - t) * 1.52
      item.visible = t > 0
    })
  })
}

function placeDeck(deck: Group): Motion {
  return time => {
    const t = Math.min(1, time / .46)
    deck.position.y = (1 - t) ** 2 * .41
    deck.rotation.y = -.26 * (1 - t) ** 2 - .09
  }
}

function celebrate(prize: Object3D): Motion {
  return time => {
    const t = Math.min(1, time / .63)
    prize.position.y = Math.sin(t * Math.PI) * .23
    prize.rotation.z = Math.sin(t * Math.PI * 2) * .075
  }
}

function wager(pot: Object3D): Motion {
  return time => {
    const t = Math.min(1, time / .37)
    pot.position.y = Math.sin(t * Math.PI) * .085
    pot.rotation.y = -.25 * (1 - t) ** 2
  }
}

function deckChanged(room: RoomView, previous?: RoomView) {
  if (!previous || room.phase !== previous.phase) return true
  if (previous.gameId !== 'headwords' || room.gameId !== 'headwords') return false
  return previous.pack?.id !== room.pack?.id
}

function turnChanged(room: RoomView, previous: RoomView) {
  if (room.turn !== previous.turn || room.phase !== previous.phase) return true
  // 同一人可能连续猜词，或在德州换轮后继续第一个行动。
  if (room.gameId === 'headwords' && previous.gameId === 'headwords') {
    return room.lastGuess?.id !== previous.lastGuess?.id
  }
  return room.gameId === 'holdem' && previous.gameId === 'holdem' && room.street !== previous.street
}

function lights(scene: Scene, dark: boolean) {
  scene.background = new Color(dark ? 0x312735 : 0xb58063)
  // 漫射光为主，让白色绒毛和窗边的轮廓保留层次。
  scene.add(new HemisphereLight(0xfff1e3, dark ? 0xdac5cc : 0xedd2c0, dark ? 1.46 : 1.57))
  const sun = new DirectionalLight(dark ? 0xffe4c7 : 0xffebd7, dark ? 1.06 : 1.15)
  place(scene, sun, -4, 6, 3)
  place(scene, new DirectionalLight(0xffce9f, .44), 2, 3, -6)
}

function pickAt(canvas: HTMLCanvasElement, camera: PerspectiveCamera, roots: Group[], e: PointerEvent) {
  const rect = canvas.getBoundingClientRect()
  const ndc = new Vector2((e.clientX - rect.left) * 2 / rect.width - 1, 1 - (e.clientY - rect.top) * 2 / rect.height)
  const ray = new Raycaster()
  ray.setFromCamera(ndc, camera)
  for (const hit of ray.intersectObjects(roots)) {
    let item: Object3D | null = hit.object
    while (item) {
      if (item.userData.pick) return item.userData.pick as Pick
      item = item.parent
    }
  }
}

export function createTable(canvas: HTMLCanvasElement, initial: RoomView, select: (hit: Pick) => void) {
  let room = initial
  const poker = room.gameId === 'holdem'
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false })
  const scene = new Scene()
  lights(scene, poker)
  const camera = new PerspectiveCamera(49, 1, .04, 36)
  camera.rotation.order = 'YXZ'
  const people = new Group(), objects = new Group(), hand = interactive(new Group(), 'hand')
  camera.add(hand)
  scene.add(camera, createInterior(room.gameId), tabletop(poker), people, objects)
  const listeners = new AbortController()
  const opts = { signal: listeners.signal }
  const actors = new Map<string, ReturnType<typeof guest>>()
  let positions: Seat[] = []
  let motions: Motion[] = []
  let began = performance.now(), last = 0, frame = 0
  let yaw = 0, target = 0, pitch = 0, targetPitch = 0
  let grab: { x: number; y: number; id: number; yaw: number; pitch: number; drag: boolean } | undefined
  let tapped: Pick | undefined
  let narrow = false, aim = 0
  const handAnchor = new Vector2()
  let peek = false
  let raise = 0

  function populate() {
    clearGroup(people)
    actors.clear()
    for (const seat of positions) {
      const animate = guest(people, room, seat)
      if (seat.p) actors.set(seat.p.id, animate)
    }
  }
  function wordMotions(current: RoomView<'headwords'>, previous: RoomView<'headwords'>) {
    if (current.solved.length <= previous.solved.length) return
    const solved = current.solved.at(-1)
    const prize = solved === current.me ? hand.children[0] : objects.children.find(o => o.userData.pick?.player === solved)
    if (prize) motions.push(celebrate(prize))
  }
  function pokerMotions(current: RoomView<'holdem'>, previous: RoomView<'holdem'>) {
    const newHand = current.handNo !== previous.handNo
    deal(objects, newHand ? 0 : previous.board.length, motions)
    if (newHand) raise = -1
    const pot = objects.getObjectByName('pot')
    if (pot && !newHand && current.pot > previous.pot) motions.push(wager(pot))
  }
  function arrange(previous?: RoomView) {
    clearGroup(objects)
    clearGroup(hand)
    motions = []
    began = performance.now()
    seatItems(objects, room, positions)
    const deck = middle(objects, room, narrow)
    if (deck && deckChanged(room, previous)) motions.push(placeDeck(deck))
    inHand(room, hand)
    if (previous?.phase !== room.phase) peek = false
    if (room.gameId === 'headwords' && previous?.gameId === 'headwords') wordMotions(room, previous)
    if (room.gameId === 'holdem' && previous?.gameId === 'holdem') pokerMotions(room, previous)
  }
  function seatPlayers() {
    const old = positions
    positions = seating(room, camera.aspect, camera.position.z)
    const moved = positions.length !== old.length || positions.some((seat, i) =>
      seat.p?.id !== old[i].p?.id || seat.theta !== old[i].theta || seat.size !== old[i].size)
    if (moved) populate()
    return moved
  }
  function update(next: RoomView) {
    const previous = room
    room = next
    const moved = seatPlayers()
    arrange(previous)
    if (turnChanged(room, previous) || (moved && room.turn)) turnTo(room.turn)
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    camera.aspect = w / h
    narrow = camera.aspect < 1
    const cramped = h < 500
    // 竖屏保留近景手牌空间，不用超广角强行塞入全部座位。
    camera.position.set(0, narrow ? 2.54 : 2.32, narrow ? 4.67 : 4.5)
    camera.fov = narrow ? MathUtils.clamp(63 / camera.aspect ** .16, 62, 78) : MathUtils.clamp(51 / camera.aspect ** .09, 45, 52)
    if (!narrow) camera.fov = Math.max(camera.fov, MathUtils.radToDeg(2 * Math.atan(.71 / camera.aspect)))
    aim = Math.atan2(camera.position.y - (narrow ? .28 : cramped ? .44 : .57), camera.position.z)
    // 竖屏把自己的牌放在桌面和操作区之间。横屏靠近操作区左侧，给较高的底牌留出空间。
    if (narrow) handAnchor.set(0, Math.min(.24, .4 - 116 / h) - (poker ? .025 : 0))
    else handAnchor.set(w < 960 ? -.29 : -.235, poker ? .33 : .365)
    camera.updateProjectionMatrix()
    const pixelRatio = Math.min(devicePixelRatio, 1.75, Math.sqrt(2_200_000 / (w * h)))
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(w, h, false)
    seatPlayers()
    turnTo(room.turn)
    arrange()
  }
  function hold() {
    const span = 2 * Math.tan(MathUtils.degToRad(camera.fov / 2))
    const width = span * camera.aspect
    const scale = narrow ? Math.min(width * .19, span * .112) : Math.min(width * .084, span * .17)
    const lift = Math.max(0, raise)
    hand.scale.setScalar(scale * (1 + lift * .62))
    hand.position.set(width * handAnchor.x * (1 - lift), -span * handAnchor.y * (1 - raise), -1)
    hand.rotation.set(-.12 * (1 - lift), 0, 0)
  }

  function render(now: number) {
    frame = requestAnimationFrame(render)
    if (document.hidden) return
    const elapsed = now - last
    const moving = grab || Math.abs(target - yaw) > .002 || Math.abs(Number(peek) - raise) > .002 || motions.length
    const interval = moving ? 16 : 1000 / (reduced ? 10 : 30)
    if (elapsed < interval - .7) return
    const t = reduced ? 1 : 1 - Math.exp(-Math.min(elapsed, 80) / 79)
    last = now
    yaw += (target - yaw) * t
    pitch += (targetPitch - pitch) * t
    raise += ((peek ? 1 : 0) - raise) * t
    camera.rotation.set(-aim + pitch, -yaw, 0, 'YXZ')
    hold()
    const angle = reduced ? .35 : now / 1000
    for (const [id, animate] of actors) animate?.(angle, id === room.turn, reduced)
    const age = reduced ? 1 : (now - began) / 1000
    for (const motion of motions) motion(age)
    if (age >= 1) motions = []
    renderer.render(scene, camera)
  }

  function pan(delta: number) {
    target = MathUtils.clamp(target + delta, -.77, .77)
    peek = false
  }
  function center() {
    turnTo(null)
  }
  function turnTo(id: string | null) {
    // 座位只包含同桌。自己行动或无人行动时，镜头正对桌心。
    target = positions.find(s => s.p?.id === id)?.theta ?? 0
    targetPitch = 0
    peek = false
  }
  canvas.addEventListener('pointerdown', e => {
    if (grab || e.button !== 0) return
    tapped = undefined
    canvas.setPointerCapture(e.pointerId)
    grab = { x: e.clientX, y: e.clientY, id: e.pointerId, yaw: target, pitch: targetPitch, drag: false }
  }, opts)
  canvas.addEventListener('pointermove', e => {
    if (!grab) {
      if (e.pointerType === 'mouse') canvas.style.cursor = pickAt(canvas, camera, [hand, objects, people], e) ? 'pointer' : 'grab'
      return
    }
    if (grab.id !== e.pointerId) return
    const dx = e.clientX - grab.x, dy = e.clientY - grab.y
    if (Math.hypot(dx, dy) > 7) grab.drag = true
    if (!grab.drag) return
    target = MathUtils.clamp(grab.yaw - dx * 1.48 / canvas.clientHeight, -.77, .77)
    targetPitch = MathUtils.clamp(grab.pitch + dy / canvas.clientHeight, -.22, .17)
  }, opts)
  canvas.addEventListener('pointerup', e => {
    if (!grab || grab.id !== e.pointerId) return
    const click = !grab.drag
    grab = undefined
    if (!click) return
    tapped = pickAt(canvas, camera, [hand, objects, people], e)
  }, opts)
  // 触屏在抬手后还会合成一次 click。等这次事件再打开词册或筹码盘，防止点到弹窗内的选项。
  canvas.addEventListener('click', () => {
    const hit = tapped
    tapped = undefined
    if (!hit) return
    if (hit === 'hand' && poker) { peek = !peek; return }
    peek = false
    select(hit)
  }, opts)
  canvas.addEventListener('lostpointercapture', e => { if (grab?.id === e.pointerId) grab = undefined }, opts)
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  frame = requestAnimationFrame(render)
  function dispose() {
    listeners.abort()
    observer.disconnect()
    cancelAnimationFrame(frame)
    clearGroup(scene)
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return { update, pan, center, turnTo, dispose }
}
