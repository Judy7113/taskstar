import * as THREE from 'three';
/* 以距離場捏模型，再用 surface nets 轉成平滑網格。角色因此沒有拼接縫。 */
export const S = {
  ball: (x, y, z, r) => (p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) - r,
  egg: (x, y, z, a, b, c) => (p) => {
    const px = (p[0] - x), py = (p[1] - y), pz = (p[2] - z);
    const k0 = Math.hypot(px / a, py / b, pz / c), k1 = Math.hypot(px / (a * a), py / (b * b), pz / (c * c));
    return k1 < 1e-6 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1;
  },
  cap: (ax, ay, az, bx, by, bz, r1, r2 = r1) => (p) => {
    const dx = bx - ax, dy = by - ay, dz = bz - az, qx = p[0] - ax, qy = p[1] - ay, qz = p[2] - az;
    const t = Math.min(1, Math.max(0, (qx * dx + qy * dy + qz * dz) / (dx * dx + dy * dy + dz * dz)));
    return Math.hypot(qx - dx * t, qy - dy * t, qz - dz * t) - (r1 + (r2 - r1) * t);
  },
  plane: (nx, ny, nz, d) => (p) => p[0] * nx + p[1] * ny + p[2] * nz - d,
  join: (k, ...f) => (p) => { let d = f[0](p); for (let i = 1; i < f.length; i++) { const e = f[i](p), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; } return d; },
  cut: (k, a, b) => (p) => { const d = a(p), e = -b(p), h = Math.max(k - Math.abs(d - e), 0) / k; return Math.max(d, e) + h * h * k * 0.25; },
  mirror: (f) => (p) => f([Math.abs(p[0]), p[1], p[2]]),
};
export function sdfMesh(f, min, max, step, color) {
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / step) + 1);
  const [nx, ny, nz] = n, g = new Float32Array(nx * ny * nz), id = (x, y, z) => x + nx * (y + ny * z);
  const P = (x, y, z) => [min[0] + x * step, min[1] + y * step, min[2] + z * step];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) g[id(x, y, z)] = f(P(x, y, z));
  const vi = new Int32Array(nx * ny * nz).fill(-1), pos = [], nor = [], col = [], idx = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const v = []; let m = 0;
    for (let i = 0; i < 8; i++) { v[i] = g[id(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2))]; if (v[i] < 0) m |= 1 << i; }
    if (m === 0 || m === 255) continue;
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (const [a, b] of E) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; c++;
    }
    const p = P(x + sx / c, y + sy / c, z + sz / c), e = step * 0.6;
    const N = [f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]), f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]), f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])];
    const l = Math.hypot(...N) || 1, d = f(p);
    for (let i = 0; i < 3; i++) { N[i] /= l; p[i] -= N[i] * d * 0.9; }
    vi[id(x, y, z)] = pos.length / 3; pos.push(...p); nor.push(...N);
    if (color) { const k = color(p, N); col.push(k.r, k.g, k.b); }
  }
  const quad = (a, b, c, d, flip) => flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d);
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const s = g[id(x, y, z)] < 0;
    if (s !== g[id(x + 1, y, z)] < 0) quad(vi[id(x, y - 1, z - 1)], vi[id(x, y, z - 1)], vi[id(x, y, z)], vi[id(x, y - 1, z)], !s);
    if (s !== g[id(x, y + 1, z)] < 0) quad(vi[id(x - 1, y, z - 1)], vi[id(x - 1, y, z)], vi[id(x, y, z)], vi[id(x, y, z - 1)], !s);
    if (s !== g[id(x, y, z + 1)] < 0) quad(vi[id(x - 1, y - 1, z)], vi[id(x, y - 1, z)], vi[id(x, y, z)], vi[id(x - 1, y, z)], !s);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (color) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}
