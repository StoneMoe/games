// MAC 网格：压力在格心，速度在格面。散度、压力梯度与泊松算子使用相同离散方式。
export function createProjection(nx: number, ny: number, dx: number, dy: number) {
  const count = nx * ny;
  const wx = 1 / (dx * dx), wy = 1 / (dy * dy);
  const p = new Float64Array(count), b = new Float64Array(count);
  const r = new Float64Array(count), direction = new Float64Array(count), product = new Float64Array(count);
  const left = new Int32Array(count), right = new Int32Array(count);
  const below = new Int32Array(count), above = new Int32Array(count), diagonal = new Float64Array(count);
  let iterations = 0;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const k = y * nx + x;
    left[k] = y * nx + Math.max(0, x - 1); right[k] = y * nx + Math.min(nx - 1, x + 1);
    below[k] = Math.max(0, y - 1) * nx + x; above[k] = Math.min(ny - 1, y + 1) * nx + x;
    const horizontal = Number(x > 0) + Number(x < nx - 1);
    const vertical = Number(y > 0) + Number(y < ny - 1);
    diagonal[k] = horizontal * wx + vertical * wy;
  }
  function multiply(input: Float64Array, output: Float64Array) {
    for (let k = 0; k < count; k++) {
      output[k] = (2 * input[k] - input[left[k]] - input[right[k]]) * wx
        + (2 * input[k] - input[below[k]] - input[above[k]]) * wy;
    }
  }
  function dot(a: Float64Array, c: Float64Array) {
    let sum = 0;
    for (let k = 0; k < count; k++) sum += a[k] * c[k];
    return sum;
  }
  function solve() {
    multiply(p, product);
    let rz = 0;
    for (let k = 0; k < count; k++) {
      r[k] = b[k] - product[k]; direction[k] = r[k] / diagonal[k]; rz += r[k] * direction[k];
    }
    const tolerance = Math.max(1e-10, dot(b, b) * 1e-8);
    iterations = 0;
    while (iterations < 256 && dot(r, r) > tolerance) {
      multiply(direction, product);
      const alpha = rz / dot(direction, product);
      let nextRz = 0;
      for (let k = 0; k < count; k++) {
        p[k] += alpha * direction[k]; r[k] -= alpha * product[k]; nextRz += r[k] * r[k] / diagonal[k];
      }
      const beta = nextRz / rz;
      for (let k = 0; k < count; k++) direction[k] = r[k] / diagonal[k] + beta * direction[k];
      rz = nextRz; iterations++;
    }
    // Neumann 边界下压力只确定到一个常数；移除均值，保留上一步压力作为初值。
    const mean = p.reduce((sum, value) => sum + value, 0) / count;
    for (let k = 0; k < count; k++) p[k] -= mean;
  }
  function project(u: Float64Array, v: Float64Array) {
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      b[y * nx + x] = -(u[y * (nx + 1) + x + 1] - u[y * (nx + 1) + x]) / dx
        - (v[(y + 1) * nx + x] - v[y * nx + x]) / dy;
    }
    solve();
    for (let y = 0; y < ny; y++) for (let x = 1; x < nx; x++) {
      u[y * (nx + 1) + x] -= (p[y * nx + x] - p[y * nx + x - 1]) / dx;
    }
    for (let y = 1; y < ny; y++) for (let x = 0; x < nx; x++) {
      v[y * nx + x] -= (p[y * nx + x] - p[(y - 1) * nx + x]) / dy;
    }
  }
  return { project, clear: () => p.fill(0), get iterations() { return iterations; } };
}
