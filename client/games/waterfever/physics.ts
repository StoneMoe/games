import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Euler, Vector3 } from 'three';
import { CONTACT_SECONDS, PEG_POINTS, RING_COUNT } from '../../../shared/games/waterfever.ts';
import { createRingWater } from './hydrodynamics.ts';
import { TANK } from './tank.ts';
import type { JetPulses } from './jets.ts';

export const RADIUS = 0.25;
export const TUBE = 0.05;
// 内部深度比圆环外径多 15%，保留翻转空间并减少前后错层。
export const TANK_DEPTH = TANK.depth;
const RING_VOLUME = 2 * Math.PI ** 2 * RADIUS * TUBE ** 2;
const RING_DENSITY = 1.22;
export const PEG_RADIUS = 0.045;
export const PEG_BASE_RADIUS = RADIUS + TUBE + 0.01;
export const COLORS = [0x9cfbd7, 0xff9d89, 0xb5a0ff, 0xffdc8f, 0x77d9f6, 0xf4a4cd];
export const PEGS = [
  { x: -2.5, z: 0, base: 1.3, height: 2.35, points: PEG_POINTS[0], color: 0x8df9d1 },
  { x: 0, z: 0, base: 3.25, height: 4.3, points: PEG_POINTS[1], color: 0xffd58a },
  { x: 2.5, z: 0, base: 2.1, height: 3.15, points: PEG_POINTS[2], color: 0x9bc5ff },
];
export const STEP = 1 / 120;
const normal = new Vector3();

export type Peg = (typeof PEGS)[number];
export interface Ring {
  body: RAPIER.RigidBody;
  color: number;
  scored: boolean;
  contactTime: number;
  peg: Peg | null;
  touchedTip: Peg | null;
}
export type Physics = Awaited<ReturnType<typeof createPhysics>>;
type RingEvent = (ring: Ring, peg: Peg) => void;
type Flow = Pick<JetPulses, 'step' | 'velocity'>;

// 求立柱轴线与圆环平面的交点，只有交点位于孔内且低于柱尖才算穿入。
export function threadedPeg(position: RAPIER.Vector, rotation: RAPIER.Rotation, peg: Peg) {
  normal.set(0, 0, 1).applyQuaternion(rotation);
  if (Math.abs(normal.y) < 0.3) return false;
  const dx = peg.x - position.x;
  const dz = peg.z - position.z;
  const dy = -(normal.x * dx + normal.z * dz) / normal.y;
  const hole = RADIUS - TUBE - PEG_RADIUS;
  const height = position.y + dy;
  return dx * dx + dy * dy + dz * dz < hole * hole
    && height > peg.base + 0.1 && height < peg.height - 0.1;
}

export async function createPhysics(onScore: RingEvent, onNearMiss: RingEvent = () => {}) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = STEP;
  world.numSolverIterations = 8;
  const halfWidth = (TANK.right - TANK.left) / 2;
  const halfHeight = (TANK.top - TANK.bottom) / 2;
  const centerY = (TANK.top + TANK.bottom) / 2;
  const wall = 0.12;
  const bounds = [
    [0, TANK.bottom - wall, 0, halfWidth + wall, wall, TANK_DEPTH / 2],
    [0, TANK.top + wall, 0, halfWidth + wall, wall, TANK_DEPTH / 2],
    [TANK.left - wall, centerY, 0, wall, halfHeight, TANK_DEPTH / 2],
    [TANK.right + wall, centerY, 0, wall, halfHeight, TANK_DEPTH / 2],
    [0, centerY, -TANK_DEPTH / 2 - wall, halfWidth, halfHeight, wall],
    [0, centerY, TANK_DEPTH / 2 + wall, halfWidth, halfHeight, wall],
  ];
  for (const [x, y, z, hx, hy, hz] of bounds) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRestitution(0.25));
  }
  const pegColliders = new Map<Peg, RAPIER.Collider>();
  for (const peg of PEGS) {
    const bottom = peg.base + 0.08;
    const collider = world.createCollider(RAPIER.ColliderDesc.capsule((peg.height - bottom) / 2 - PEG_RADIUS, PEG_RADIUS)
      .setTranslation(peg.x, (peg.height + bottom) / 2, peg.z).setFriction(0.18));
    pegColliders.set(peg, collider);
    world.createCollider(RAPIER.ColliderDesc.cylinder(0.08, PEG_BASE_RADIUS).setTranslation(peg.x, peg.base, peg.z));
  }
  const rings: Ring[] = [];
  const gravity: RAPIER.Vector = { x: 0, y: -9.81, z: 0 };

  function addRing(index: number, preview: boolean): Ring {
    const rotation = new Quaternion().setFromEuler(new Euler(Math.PI / 2 + (Math.random() - 0.5) * 0.65, (Math.random() - 0.5) * 0.4, Math.random()));
    // 开局圆环放在立柱之间，避免初始位置已经穿柱而自动得分。
    const x = [-4.25, -3.3, -1.15, 1.15, 3.3, 4.25][index % 6];
    const y = preview ? 1.1 + (index % 4) * 1.35 : 0.65 + Math.floor(index / 6) * 0.65;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, (Math.random() - 0.5) * (TANK_DEPTH - 2 * (RADIUS + TUBE))).setRotation(rotation)
      .setCcdEnabled(true));
    // 多个球形碰撞体围成空心环，保留孔洞。凸包会封住孔，导致无法套入立柱。
    for (let j = 0; j < 24; j++) {
      const a = j / 24 * Math.PI * 2;
      world.createCollider(RAPIER.ColliderDesc.ball(TUBE)
        .setTranslation(Math.cos(a) * RADIUS, Math.sin(a) * RADIUS, 0)
        .setMass(RING_VOLUME * RING_DENSITY / 24).setFriction(0.22).setRestitution(0.22), body);
    }
    return { body, color: COLORS[index % COLORS.length], scored: false, contactTime: 0, peg: null, touchedTip: null };
  }

  function reset(preview = false) {
    for (const ring of rings) world.removeRigidBody(ring.body);
    rings.length = 0;
    for (let i = 0; i < RING_COUNT; i++) rings.push(addRing(i, preview));
  }

  const water = createRingWater(RADIUS, TUBE);

  function applyWater(ring: Ring, jets: Flow) {
    const body = ring.body;
    const { force, torque } = water.loads(body.translation(), body.rotation(), body.linvel(), body.angvel(), jets.velocity);
    body.resetForces(true);
    body.resetTorques(true);
    force.addScaledVector(gravity, -water.displacedMass);
    body.addForce(force, true);
    body.addTorque(torque, true);
  }

  function checkScore(ring: Ring) {
    if (ring.scored) return;
    const peg = PEGS.find(item => threadedPeg(ring.body.translation(), ring.body.rotation(), item)) ?? null;
    ring.contactTime = peg === ring.peg ? ring.contactTime + STEP : 0;
    ring.peg = peg;
    if (!peg || ring.contactTime < CONTACT_SECONDS) return;
    ring.scored = true;
    onScore(ring, peg);
  }

  function touchesTip(body: RAPIER.RigidBody, peg: Peg) {
    const collider = pegColliders.get(peg);
    if (!collider) return false;
    let touching = false;
    for (let i = 0; i < body.numColliders(); i++) {
      world.contactPair(body.collider(i), collider, manifold => {
        for (let j = 0; j < manifold.numSolverContacts(); j++) {
          const point = manifold.solverContactPoint(j);
          if (point && point.y >= peg.height - PEG_RADIUS * 2) touching = true;
        }
      });
    }
    return touching;
  }

  function checkNearMiss(ring: Ring) {
    if (ring.scored) { ring.touchedTip = null; return; }
    const p = ring.body.translation();
    const reach = RADIUS + TUBE + PEG_RADIUS;
    const nearby = PEGS.find(peg => Math.hypot(p.x - peg.x, p.y - peg.height, p.z - peg.z) < reach + 0.05);
    if (nearby && touchesTip(ring.body, nearby)) ring.touchedTip = nearby;
    const peg = ring.touchedTip;
    if (!peg || threadedPeg(p, ring.body.rotation(), peg)) return;
    // 接触柱尖只记录尝试；离开柱尖范围或整个环落到柱尖下方才确认错失。
    const escaped = Math.hypot(p.x - peg.x, p.z - peg.z) > reach + 0.1;
    if (!escaped && p.y + RADIUS + TUBE >= peg.height) return;
    ring.touchedTip = null;
    onNearMiss(ring, peg);
  }

  function step(jets: Flow) {
    jets.step(STEP);
    for (const ring of rings) applyWater(ring, jets);
    world.step();
    for (const ring of rings) { checkScore(ring); checkNearMiss(ring); }
  }

  function setGravity(target: RAPIER.Vector) {
    for (const axis of ['x', 'y', 'z'] as const) gravity[axis] += (target[axis] - gravity[axis]) * 0.1;
    world.gravity = gravity;
  }
  reset(true);
  return { world, rings, reset, step, setGravity };
}
