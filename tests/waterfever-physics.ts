import assert from 'node:assert/strict';
import { Quaternion, Euler, Vector3 } from 'three';
import { createPhysics, threadedPeg, PEGS, STEP, RADIUS, TUBE } from '../client/games/waterfever/physics.ts';
import { createRingWater } from '../client/games/waterfever/hydrodynamics.ts';
import { createJetPulses, NOZZLE_X, NOZZLE_Y } from '../client/games/waterfever/jets.ts';
import { gravityFromTilt } from '../client/games/waterfever/tilt.ts';
import { TANK } from '../client/games/waterfever/tank.ts';

const horizontal = new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0));
const water = createRingWater(RADIUS, TUBE);
const zero = new Vector3();
const down = new Vector3(0, -1, 0);
const still = () => zero;
const flatLoads = water.loads(zero, horizontal, down, zero, still);
const flatDrag = flatLoads.force.y;
assert.ok(flatLoads.torque.length() < 1e-10, '对称静水下落不应凭空产生翻转力矩');
const tilted = new Quaternion().setFromEuler(new Euler(0.4, 0.2, 0.3));
const axis = new Vector3(0, 0, 1).applyQuaternion(tilted);
const alignment = new Vector3().crossVectors(axis, down).multiplyScalar(axis.dot(down));
assert.ok(water.loads(zero, tilted, down, zero, still).torque.dot(alignment) > 0, '相对来流应产生整体惯性力矩');
assert.ok(water.loads(zero, tilted, zero, zero, still).torque.length() < 1e-10, '静止倾斜圆环不能被无条件扶正');
// 把整个实验转 90 度，力矩也必须随之旋转，不能固定朝向世界水平面。
const worldRotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
const reference = water.loads(zero, tilted, down, zero, still).torque.clone().applyQuaternion(worldRotation);
const rotated = water.loads(zero, worldRotation.clone().multiply(tilted), down.clone().applyQuaternion(worldRotation), zero, still);
assert.ok(rotated.torque.distanceTo(reference) < 1e-10, '整体力矩必须跟随来流方向');
const verticalDrag = water.loads(zero, new Quaternion(), down, zero, still).force.y;
assert.ok(flatDrag > verticalDrag * 1.3, '圆环迎水姿态应影响阻力');
const spin = new Vector3(1, 0.3, 0);
assert.ok(water.loads(zero, horizontal, zero, spin, still).torque.dot(spin) < 0, '相对水体转动应耗散能量');
const movingWater = (point: Vector3) => new Vector3().crossVectors(spin, point).add(down);
const comoving = water.loads(zero, horizontal, down, spin, movingWater);
assert.ok(comoving.force.length() + comoving.torque.length() < 1e-10, '圆环随水体共同运动时不能受到额外阻尼');
const offsetJet = (point: Vector3) => new Vector3(0, 5 * Math.exp(-(((point.x - 0.2) / 0.1) ** 2)), 0);
assert.ok(water.loads(zero, horizontal, zero, zero, offsetJet).torque.length() > 0.01, '偏心喷水必须仍能掀动圆环');
const peg = PEGS[1];
assert.equal(threadedPeg({ x: 0, y: peg.base + 0.5, z: 0 }, horizontal, peg), true);
assert.equal(threadedPeg({ x: 0.3, y: peg.base + 0.5, z: 0 }, horizontal, peg), false);
assert.equal(threadedPeg({ x: 0, y: peg.height + 0.3, z: 0 }, horizontal, peg), false);
assert.equal(threadedPeg({ x: 0, y: peg.base - 0.3, z: 0 }, horizontal, peg), false);
assert.equal(threadedPeg({ x: 0, y: peg.base + 0.5, z: 0 }, new Quaternion(), peg), false);
const byScore = [...PEGS].sort((a, b) => a.points - b.points);
assert.ok(byScore.every(p => p.base > 0));
assert.ok(byScore.slice(1).every((p, i) => p.base > byScore[i].base && p.height > byScore[i].height));

let scores = 0;
let nearMisses = 0;
const physics = await createPhysics(() => scores++, () => nearMisses++);
const jets = createJetPulses();
physics.reset();
for (let i = 0; i < 600; i++) physics.step(jets);
assert.equal(scores, 0, '开局不能自动得分');
// 缩小后的圆环仍须自然穿柱，并被悬空底座承接，而非掉回地面。
const ring = physics.rings[0];
for (const other of physics.rings.slice(1)) physics.world.removeRigidBody(other.body);
physics.rings.splice(1);
ring.body.setTranslation({ x: 0, y: peg.height + 0.8, z: 0 }, true);
ring.body.setRotation(horizontal, true);
ring.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
ring.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
for (let i = 0; i < 1200; i++) physics.step(jets);
assert.equal(scores, 1, '穿柱只计分一次');
assert.equal(nearMisses, 0, '正常穿柱不能提示错失');
assert.ok(Math.abs(ring.body.translation().y - peg.base - 0.14) < 0.08, '圆环应停在悬空底座上');

// 让环体与窄水柱相交。轴线对准空心环中心时，水会部分从孔中穿过。
ring.body.setTranslation({ x: -3.4, y: 0.6, z: 0 }, true);
ring.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
ring.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
jets.fire(0);

let peak = 0;
for (let i = 0; i < 600; i++) {
  physics.step(jets);
  peak = Math.max(peak, ring.body.translation().y);
}
assert.ok(peak > 2, '打中环体的单次脉冲应能将圆环抬起');
assert.equal(jets.strength(0), 0, '没有新按压时喷流必须结束');
const remainingEnergy = jets.diagnostics().energy;
for (let i = 0; i < 120; i++) jets.step(STEP);
assert.ok(jets.diagnostics().energy < remainingEnergy * 0.5, '泵停止后残余流场动能应衰减');
assert.ok(ring.body.translation().y < peak - 0.5, '脉冲后圆环应自然下落');
jets.fire(1); jets.step(0.075);
assert.ok(jets.strength(1) > 0, '新按压可以再次喷水');
jets.clear();
assert.equal(jets.strength(1), 0);

// 压力会传到高处，但高速喷流只能在喷口附近建立，不能沿整条路径直接赋速。
const column = createJetPulses();
column.fire(0);
column.step(STEP);
const high = { x: -NOZZLE_X, y: 5, z: 0 };
const nozzleFlow = column.velocity({ ...high, y: 0.35 }).y;
assert.ok(nozzleFlow > 1 && Math.abs(column.velocity(high).y) < nozzleFlow * 0.01, '局部注入不能直接驱动高处水柱');
assert.ok(column.diagnostics().rmsDivergence < 0.001, '压力修正必须降低散度');
for (let i = 0; i < 120; i++) { if (i % 18 === 0) column.fire(0); column.step(STEP); }
assert.ok(column.diagnostics().rmsDivergence < 0.001, '连续喷射后仍应满足不可压缩近似');
for (const x of [-3.65, 0, 3.65]) {
  assert.equal(column.velocity({ x, y: TANK.top, z: 0 }).y, 0, '顶板法向速度必须为零');
  assert.equal(column.velocity({ x, y: TANK.bottom, z: 0 }).y, 0, '底板法向速度必须为零');
}
for (const x of [TANK.left, TANK.right]) assert.equal(column.velocity({ x, y: 3, z: 0 }).x, 0, '侧壁不能漏水');
for (const z of [-TANK.depth / 2, TANK.depth / 2]) assert.equal(Math.hypot(...Object.values(column.velocity({ x: -3.65, y: 0.35, z }))), 0, '前后壁速度应归零');
const center = { x: -NOZZLE_X, y: 0.35, z: 0 };
const baseline = createJetPulses();
baseline.fire(0);
for (let i = 0; i < 24; i++) baseline.step(STEP);
const repeat = createJetPulses();
repeat.fire(0);
for (let i = 0; i < 24; i++) repeat.step(STEP);
const fresh = createJetPulses();
fresh.fire(0); repeat.fire(0);
baseline.step(STEP); fresh.step(STEP); repeat.step(STEP);
const continued = repeat.velocity(center).y;
const independent = baseline.velocity(center).y + fresh.velocity(center).y;
assert.ok(continued > baseline.velocity(center).y, '连按应增强已有流动');
assert.ok(Math.abs(continued - independent) > 0.5, '连续喷水不应线性叠加独立流速');
assert.ok(Math.abs(repeat.velocity({ ...center, x: -3 }).x) > 0.001, '共用流场应产生侧向运动');
repeat.clear();
assert.deepEqual(repeat.velocity(center), { x: 0, y: 0, z: 0 });

// 单侧连按会建立不对称回流；检查下一次起喷的出口，避免只在静水中验证方向。
for (const side of [0, 1]) {
  const circulating = createJetPulses();
  const outlet = { x: side === 0 ? -NOZZLE_X : NOZZLE_X, y: 0.35, z: 0 };
  let maximumAngle = 0;
  for (let i = 0; i < 360; i++) {
    if (i % 30 === 0) circulating.fire(side);
    circulating.step(STEP);
    if (i < 120 || i % 30 >= 12) continue;
    const velocity = circulating.velocity(outlet);
    maximumAngle = Math.max(maximumAngle, Math.abs(Math.atan2(velocity.x, velocity.y)));
  }
  assert.ok(maximumAngle < Math.PI / 30, '已有回流时，起喷阶段的出口仍应接近竖直');
}

const neutral = { beta: 45, gamma: 0 };
const centered = gravityFromTilt(45, 0, neutral);
assert.ok(Math.abs(centered.x) + Math.abs(centered.z) < 1e-12 && Math.abs(centered.y + 9.81) < 1e-12);
const portrait = gravityFromTilt(45, 25, neutral);
assert.ok(portrait.x > 0);
assert.ok(Math.abs(Math.hypot(portrait.x, portrait.y, portrait.z) - 9.81) < 1e-9);
assert.ok(gravityFromTilt(70, 0, neutral, 90).x > 0);
assert.ok(gravityFromTilt(70, 0, neutral).z > 0);

// 在静水、真实前后墙内检查多个初始姿态，不能只验一个贴顶样本。
const stillJets = { step() {}, velocity: still };
const tiltAngle = () => Math.acos(Math.min(1, Math.abs(new Vector3(0, 0, 1).applyQuaternion(ring.body.rotation()).y)));
for (const angle of [30, 60, 85]) {
  ring.body.setTranslation({ x: -1.4, y: 6.5, z: 0 }, true);
  ring.body.setRotation(new Quaternion().setFromEuler(new Euler(Math.PI / 2 + angle * Math.PI / 180, 0, 0)), true);
  ring.body.setLinvel(zero, true); ring.body.setAngvel(zero, true);
  for (let i = 0; i < 480; i++) physics.step(stillJets);
  assert.ok(tiltAngle() < Math.PI / 36, `${angle} 度起始沉降应逐步接近水平`);
}
// 用真实顶板碰撞压平，保留附近已有流动；不再依赖旧版的高处直接驱动。
jets.clear();
for (let i = 0; i < 60; i++) { if (i % 18 === 0) jets.fire(0); jets.step(STEP); }
ring.body.setTranslation({ x: -3.4, y: TANK.top - TUBE - 0.005, z: 0.025 }, true);
ring.body.setRotation(horizontal, true);
ring.body.setLinvel({ x: 0, y: 0.5, z: 0 }, true); ring.body.setAngvel(zero, true);
let fallingTilt = 0;
for (let i = 0; i < 360; i++) {
  physics.step(jets); fallingTilt = Math.max(fallingTilt, tiltAngle());
  assert.ok(ring.body.translation().y < TANK.top, '圆环不得穿过顶板');
}
assert.ok(ring.body.translation().y < TANK.top - 0.5, '碰顶后应自然下落');
assert.ok(fallingTilt < Math.PI / 9, '贴顶后弱残流不应把圆环重新掀竖');

// 先用真实接触建立柱尖尝试，再分离圆环，确认只报告一次错失。
jets.clear();
ring.scored = false;
ring.touchedTip = null;
ring.body.setTranslation({ x: peg.x + 0.29, y: peg.height + 0.15, z: 0 }, true);
ring.body.setRotation(horizontal, true);
ring.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
ring.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
for (let i = 0; i < 240 && !ring.touchedTip; i++) physics.step(jets);
assert.equal(ring.touchedTip, peg, '真实碰撞应记录柱尖接触');
assert.equal(nearMisses, 0, '接触柱尖时不提前判断失败');
ring.body.setTranslation({ x: peg.x + 1, y: peg.height - 0.5, z: 0 }, true);
physics.step(jets);
physics.step(jets);
assert.equal(nearMisses, 1, '滑离柱尖且未套中只提示一次');
physics.world.free();
console.log('通过：悬空穿柱及承接、分值与高度、局部喷射与封闭边界、压力投影、回流中的喷口方向、连续喷射耦合及衰减、惯性下落、多姿态沉降及顶板碰撞、重力坐标、柱尖错失判定。');
