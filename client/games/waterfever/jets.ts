import { TANK } from './tank.ts';
import { createProjection } from './fluid-pressure.ts';

type Point = { x: number; y: number; z: number };
export type JetPulses = ReturnType<typeof createJetPulses>;

export const NOZZLE_X = 3.65;
export const NOZZLE_Y = 0.14;
export const NOZZLE_RADIUS = 0.15;
const NOZZLE_SPEED = 64;
const NOZZLE_LENGTH = 0.35;
const NX = 96, NY = 68;
const VISCOSITY = 0.018;
// 平行板薄层的壁面损失与厚度平方成反比，替代旧版用于压制整列驱动的固定衰减。
const WALL_DRAG = 12 * VISCOSITY / TANK.depth ** 2;
const DX = (TANK.right - TANK.left) / NX, DY = (TANK.top - TANK.bottom) / NY;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

function sample(field: Float64Array, width: number, height: number, x: number, y: number) {
  const gx = clamp(x, 0, width - 1), gy = clamp(y, 0, height - 1);
  const ix = Math.min(width - 2, Math.floor(gx)), iy = Math.min(height - 2, Math.floor(gy)), tx = gx - ix, ty = gy - iy;
  const k = iy * width + ix;
  return (field[k] * (1 - tx) + field[k + 1] * tx) * (1 - ty)
    + (field[k + width] * (1 - tx) + field[k + width + 1] * tx) * ty;
}

function nozzleFaces(width: number, height: number, offsetX: number, offsetY: number, nozzle: number) {
  const faces: { index: number; weight: number }[] = [];
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const rise = TANK.bottom + (y + offsetY) * DY - NOZZLE_Y;
    const lateral = (TANK.left + (x + offsetX) * DX - nozzle) / NOZZLE_RADIUS;
    if (rise < 0 || rise > NOZZLE_LENGTH || Math.abs(lateral) > 1.5) continue;
    faces.push({ index: y * width + x, weight: Math.exp(-(lateral ** 4)) * Math.sin(Math.PI * rise / NOZZLE_LENGTH) ** 2 });
  }
  return faces;
}

export function createJetPulses() {
  let u = new Float64Array((NX + 1) * NY), v = new Float64Array(NX * (NY + 1));
  let nextU = new Float64Array(u.length), nextV = new Float64Array(v.length);
  const projection = createProjection(NX, NY, DX, DY);
  const pump = [0, 0];
  const sampleU = (x: number, y: number) => sample(u, NX + 1, NY, x, y - 0.5);
  const sampleV = (x: number, y: number) => sample(v, NX, NY + 1, x - 0.5, y);

  function transportFace(
    field: Float64Array, width: number, height: number, x: number, y: number,
    offsetX: number, offsetY: number, dt: number,
  ) {
    const px = x + offsetX, py = y + offsetY;
    const bx = px - sampleU(px, py) * dt / DX;
    const by = py - sampleV(px, py) * dt / DY;
    const k = y * width + x;
    const lap = (field[k - 1] + field[k + 1] - 2 * field[k]) / (DX * DX)
      + (field[Math.max(0, y - 1) * width + x] + field[Math.min(height - 1, y + 1) * width + x] - 2 * field[k]) / (DY * DY);
    return (sample(field, width, height, bx - offsetX, by - offsetY) + VISCOSITY * dt * lap) * Math.exp(-WALL_DRAG * dt);
  }
  function transport(dt: number) {
    // 外壁法向速度面不参与更新，始终保持为零。
    for (let y = 0; y < NY; y++) for (let x = 1; x < NX; x++) {
      nextU[y * (NX + 1) + x] = transportFace(u, NX + 1, NY, x, y, 0, 0.5, dt);
    }
    for (let y = 1; y < NY; y++) for (let x = 0; x < NX; x++) {
      // v 的左右邻点在外壁镜像，避免数组行首跨接到上一行。
      const px = x + 0.5;
      const bx = px - sampleU(px, y) * dt / DX, by = y - sampleV(px, y) * dt / DY;
      const k = y * NX + x;
      const lap = (v[y * NX + Math.max(0, x - 1)] + v[y * NX + Math.min(NX - 1, x + 1)] - 2 * v[k]) / (DX * DX)
        + (v[k - NX] + v[k + NX] - 2 * v[k]) / (DY * DY);
      nextV[k] = (sample(v, NX, NY + 1, bx - 0.5, by) + VISCOSITY * dt * lap) * Math.exp(-WALL_DRAG * dt);
    }
    [u, nextU] = [nextU, u]; [v, nextV] = [nextV, v];
  }
  const source = [-NOZZLE_X, NOZZLE_X].map(nozzle => ({
    horizontal: nozzleFaces(NX + 1, NY, 0, 0.5, nozzle),
    vertical: nozzleFaces(NX, NY + 1, 0.5, 0, nozzle),
  }));
  function drive(dt: number) {
    for (let side = 0; side < 2; side++) {
      const strength = Math.sqrt(pump[side]);
      const response = 1 - Math.exp(-dt * 80 * strength);
      // 喷口局部模拟竖直导流，防止回流直接带偏出口；离开喷口后仍由流场自由输运。
      // 两个方向都在压力修正前施力，保持封闭水箱的不可压缩约束。
      for (const { index, weight } of source[side].horizontal) {
        u[index] -= u[index] * weight * response;
      }
      for (const { index, weight } of source[side].vertical) {
        v[index] += (NOZZLE_SPEED * strength - v[index]) * weight * response;
      }
      pump[side] *= Math.exp(-dt / 0.13);
      if (pump[side] < 0.0001) pump[side] = 0;
    }
  }
  function step(dt: number) { transport(dt); drive(dt); projection.project(u, v); }
  function velocity(p: Point): Point {
    if (p.x < TANK.left || p.x > TANK.right || p.y < TANK.bottom || p.y > TANK.top) return { x: 0, y: 0, z: 0 };
    // 深度方向仍为薄层近似，前后壁速度归零；不再用固定宽度的高斯尾巴穿过墙面。
    const depth = Math.max(0, 1 - (2 * p.z / TANK.depth) ** 2);
    const x = (p.x - TANK.left) / DX, y = (p.y - TANK.bottom) / DY;
    return { x: sampleU(x, y) * depth, y: sampleV(x, y) * depth, z: 0 };
  }
  function diagnostics() {
    let squared = 0, max = 0;
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const divergence = (u[y * (NX + 1) + x + 1] - u[y * (NX + 1) + x]) / DX
        + (v[(y + 1) * NX + x] - v[y * NX + x]) / DY;
      squared += divergence ** 2; max = Math.max(max, Math.abs(divergence));
    }
    const energy = 0.5 * DX * DY * (u.reduce((sum, value) => sum + value * value, 0) + v.reduce((sum, value) => sum + value * value, 0));
    return { rmsDivergence: Math.sqrt(squared / (NX * NY)), maxDivergence: max, energy, pressureIterations: projection.iterations };
  }
  function clear() {
    for (const field of [u, v, nextU, nextV]) field.fill(0);
    pump.fill(0); projection.clear();
  }
  return {
    fire: (side: number) => { pump[side] += 1; },
    step,
    strength: (side: number) => Math.sqrt(pump[side]),
    velocity, clear, diagnostics,
  };
}
