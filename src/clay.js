import * as THREE from 'three';
import { clamp } from './util.js';

/* 真的捏得動的一團料：每個點都有自己的位置，推了會凹、拉了會長，留不留得住看材質 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), G2 = (d2, r) => Math.exp(-d2 / (r * r));
/* pl 揉完留下的程度｜rs 回彈快慢｜sp 果凍一樣晃｜grab 會不會黏著手指被拉走｜dep 能按多深 */
export const MAT = {
  dough: { pl: 14, rs: 0, grab: 1, dep: 0.85, r: 0.36 }, foam: { pl: 0, rs: 0.4, grab: 0.3, dep: 0.72, r: 0.46 }, jelly: { pl: 0, rs: 0, sp: 210, cd: 4.2, grab: 0.85, dep: 0.6, r: 0.44 },
  wax: { pl: 16, rs: 0, grab: 0.22, dep: 0.6, r: 0.33 }, sand: { pl: 20, rs: 0, grab: 0.3, dep: 0.7, r: 0.3 }, bead: { pl: 0.35, rs: 2.4, grab: 0.65, dep: 0.62, r: 0.4 },
};
export class Clay {
  constructor(src, mat) {
    this.m = MAT[mat]; const g = this.geo = src.clone(), n = this.n = g.attributes.position.count; this.X = g.attributes.position.array; this.N = g.attributes.normal.array; this.R = this.X.slice(); this.T = this.X.slice(); this.V = new Float32Array(n * 3); this.I = g.index.array;
    const S = Array.from({ length: n }, () => []); for (let t = 0; t < this.I.length; t += 3) for (let k = 0; k < 3; k++) { const a = this.I[t + k], b = this.I[t + (k + 1) % 3]; if (!S[a].includes(b)) S[a].push(b); if (!S[b].includes(a)) S[b].push(a); }
    this.no = new Uint32Array(n + 1); let c = 0; S.forEach((s, i) => { this.no[i] = c; c += s.length; }); this.no[n] = c; this.nb = new Uint32Array(c); S.forEach((s, i) => this.nb.set(s, this.no[i]));
    this.c = V(); this.v0 = this.vol(); this.press = []; this.ops = []; this.awake = 1; this.soft = 0; g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  }
  vol() { const X = this.X, I = this.I; let v = 0, a = 0, b = 0, c = 0; for (let t = 0; t < I.length; t += 3) { const i = I[t] * 3, j = I[t + 1] * 3, k = I[t + 2] * 3; v += X[i] * (X[j + 1] * X[k + 2] - X[j + 2] * X[k + 1]) - X[i + 1] * (X[j] * X[k + 2] - X[j + 2] * X[k]) + X[i + 2] * (X[j] * X[k + 1] - X[j + 1] * X[k]); } for (let i = 0; i < this.X.length; i += 3) { a += X[i]; b += X[i + 1]; c += X[i + 2]; } this.c.set(a, b, c).multiplyScalar(1 / this.n); return v / 6; }
  near(p) { const X = this.X; let b = 0, bd = 1e9; for (let i = 0; i < this.n; i++) { const d = (X[i * 3] - p.x) ** 2 + (X[i * 3 + 1] - p.y) ** 2 + (X[i * 3 + 2] - p.z) ** 2; if (d < bd) { bd = d; b = i; } } return b; }
  /* 流心混進去以後會越來越軟、越來越黏 */
  get grab() { return this.m.grab + (1.2 - this.m.grab) * this.soft; }
  rest(i, o = V()) { return o.fromArray(this.R, i * 3); }
  /* 手指放上來 */
  touch(p, d) { const a = { p: p.clone(), d: d.clone(), mv: V(), k: 0, v: 0, t: 0, hold: true, i: this.near(p) }; a.r = this.rest(a.i); this.press.push(a); if (this.press.length > 5) this.press.shift(); this.awake = 1; return a; }
  /* 整團一起做的動作：搓圓、壓扁、扭 */
  op(k) { this.ops.push({ k, t: 0, s: k === 'ball' ? this.X.slice() : null }); this.awake = 1; }
  update(dt) {
    const { X, T, V: W, R, n, m, no, nb } = this, sf = this.soft, grab = this.grab, spg = (m.sp || 0) * (1 - sf) ** 2; let act = 0, pull = 0;
    for (const a of this.press) {
      a.t += dt; if (!a.hold) { a.k = Math.max(0, a.k - dt * 3); a.v = 0; continue; } act = 1; const L = a.mv.length(), to = m.dep * (1 - Math.exp(-(a.t + 0.05) * 2.1)), dk = Math.max(0, to - a.k) * clamp(1 - L * 16) * Math.min(1, dt * 14); a.k += dk; a.v = dk + L * 0.3;
      // 拉得越久越用力，跟著走的肉越多，中間被扯得越細
      a.s = Math.min(1.6, (a.s || 0) * Math.exp(-dt * 0.7) + L * grab); const r = m.r, r2 = r * 1.75 * (1 + a.s * 0.28), mx = a.mv.x * grab, my = a.mv.y * grab, mz = a.mv.z * grab, d = a.d, p = a.p, c = this.c, lim = (r2 * 2.2) ** 2;
      const ux = p.x - c.x, uy = p.y - c.y, uz = p.z - c.z, ul = Math.hypot(ux, uy, uz) || 1, out = (mx * ux + my * uy + mz * uz) / ul; if (grab > 0.6 && ul > 0.85 && out > 0) { pull = 1; const e = Math.min(0.2, out * 0.62); for (let i = 0; i < n * 3; i += 3) { const x = X[i] - c.x, y = X[i + 1] - c.y, z = X[i + 2] - c.z, t = (x * ux + y * uy + z * uz) / ul; if (t < 0.12 * ul || t > ul) continue; const u = (t / ul - 0.12) / 0.88, f = e * Math.sin(Math.PI * u) ** 1.4; const k = t / ul; X[i] -= (x - ux * k) * f; X[i + 1] -= (y - uy * k) * f; X[i + 2] -= (z - uz * k) * f; } }
      for (let i = 0; i < n * 3; i += 3) {
        const x = X[i] - p.x, y = X[i + 1] - p.y, z = X[i + 2] - p.z, q = x * x + y * y + z * z; if (q > lim) continue; const f = -((X[i] - c.x) * d.x + (X[i + 1] - c.y) * d.y + (X[i + 2] - c.z) * d.z), w = G2(q, r), wl = G2(q, r2 * 0.82), s = dk * w * clamp((f - 0.02) / 0.3), al = x * d.x + y * d.y + z * d.z, lx = x - d.x * al, ly = y - d.y * al, lz = z - d.z * al, ll = Math.hypot(lx, ly, lz) || 1, o = dk * 0.3 * (G2((ll - r * 1.25) ** 2, r * 0.6)) * wl / ll;
        X[i] += d.x * s + mx * wl + lx * o; X[i + 1] += d.y * s + my * wl + ly * o; X[i + 2] += d.z * s + mz * wl + lz * o;
      }
      p.addScaledVector(d, dk).add(V(mx, my, mz)); a.mv.set(0, 0, 0);
    }
    this.press = this.press.filter((a) => a.hold || a.k > 0.01);
    for (const o of this.ops) {
      act = 1; const u0 = o.t, u = o.t = Math.min(1, o.t + dt * (o.k === 'ball' ? 1.15 : 1.6)), e = (q) => q * q * (3 - 2 * q), de = e(u) - e(u0), c = this.c;
      if (o.k === 'ball') { const rr = Math.cbrt(this.v0 * 0.75 / Math.PI), k = e(u), sp = (1 - u) * 5; for (let i = 0; i < n * 3; i += 3) { let x = R[i], y = R[i + 1], z = R[i + 2]; const l = rr / (Math.hypot(x, y, z) || 1); x = o.s[i] + (x * l - o.s[i]) * k; y = o.s[i + 1] + (y * l - o.s[i + 1]) * k; z = o.s[i + 2] + (z * l - o.s[i + 2]) * k; const w = Math.sin(u * Math.PI) * 0.07 * Math.sin(sp + y * 3); X[i] = x * (1 + w); X[i + 1] = y; X[i + 2] = z * (1 - w); } }
      if (o.k === 'flat') { const sy = 1 - de * 0.62, sx = 1 / Math.sqrt(sy); for (let i = 0; i < n * 3; i += 3) { X[i] = c.x + (X[i] - c.x) * sx; X[i + 1] = c.y + (X[i + 1] - c.y) * sy; X[i + 2] = c.z + (X[i + 2] - c.z) * sx; } }
      if (o.k === 'twist') for (let i = 0; i < n * 3; i += 3) { const a = (X[i + 1] - c.y) * de * 1.9, s = Math.sin(a), q = Math.cos(a), x = X[i] - c.x, z = X[i + 2] - c.z; X[i] = c.x + x * q + z * s; X[i + 2] = c.z + z * q - x * s; }
      if (o.k === 'long') { const sx = 1 + de * 0.75, sy = 1 / Math.sqrt(sx); for (let i = 0; i < n * 3; i += 3) { X[i] = c.x + (X[i] - c.x) * sx; X[i + 1] = c.y + (X[i + 1] - c.y) * sy; X[i + 2] = c.z + (X[i + 2] - c.z) * sy; } }
    }
    this.ops = this.ops.filter((o) => o.t < 1); if (!act && this.awake < 0.0006) return false;
    // 回彈
    let mov = 0; const H = this.press.filter((a) => a.hold), pl = 1 - Math.exp(-(m.pl + (14 - m.pl) * sf) * dt), rs = 1 - Math.exp(-m.rs * (1 - sf) * dt), busy = this.ops.length;
    for (let i = 0; i < n * 3; i += 3) {
      let h = busy ? 1 : 0; for (const a of H) { const q = (X[i] - a.p.x) ** 2 + (X[i + 1] - a.p.y) ** 2 + (X[i + 2] - a.p.z) ** 2, w = G2(q, m.r * 1.7); if (w > h) h = w; } const fr = 1 - h;
      for (let k = i; k < i + 3; k++) { let e = T[k] - X[k]; if (m.sp) { W[k] = (W[k] + e * spg * dt * fr) * Math.exp(-(m.cd + h * 30 + sf * 14) * dt); X[k] += W[k] * dt; mov += Math.abs(W[k]) * 0.012 + Math.abs(e) * 0.02; } else { const s = e * rs * fr; X[k] += s; mov += Math.abs(s); } e = X[k] - T[k]; if (pl) T[k] += e * pl; }
    }
    this.awake = act ? 1 : mov / n;
    // 抹平尖尖的地方，才像真的揉過
    if (act) { const sm = (m.sp ? 0.1 : 0.16) * Math.min(1, dt * 60), Q = this.Q ||= new Float32Array(n * 3); Q.set(X); for (let i = 0; i < n; i++) { let h = busy ? 0.2 : pull ? 0.3 : 0; for (const a of H) { const q = (Q[i * 3] - a.p.x) ** 2 + (Q[i * 3 + 1] - a.p.y) ** 2 + (Q[i * 3 + 2] - a.p.z) ** 2; h = Math.max(h, G2(q, m.r * 2.1)); } const a = no[i], b = no[i + 1]; if (h < 0.03 || a === b) continue; let x = 0, y = 0, z = 0; for (let j = a; j < b; j++) { const q = nb[j] * 3; x += Q[q]; y += Q[q + 1]; z += Q[q + 2]; } const l = 1 / (b - a), w = sm * h; X[i * 3] += (x * l - Q[i * 3]) * w; X[i * 3 + 1] += (y * l - Q[i * 3 + 1]) * w; X[i * 3 + 2] += (z * l - Q[i * 3 + 2]) * w; } }
    // 混進流心後很黏，揉一揉會自己收成一團；用力拉的時候就不收
    if (sf > 0.15 && act && !pull) { const c = this.c, rr = Math.cbrt(this.v0 * 0.75 / Math.PI), k = 1 - Math.exp(-dt * sf * 1.5), mv = H.reduce((s, a) => s + (a.s || 0), 0); if (mv < 0.5) for (let i = 0; i < n * 3; i += 3) { let h = 0; for (const a of H) h = Math.max(h, G2((X[i] - a.p.x) ** 2 + (X[i + 1] - a.p.y) ** 2 + (X[i + 2] - a.p.z) ** 2, m.r * 1.3)); const x = X[i] - c.x, y = X[i + 1] - c.y, z = X[i + 2] - c.z, l = Math.hypot(x, y, z) || 1, e = (rr / l - 1) * k * (1 - h); X[i] += x * e; X[i + 1] += y * e; X[i + 2] += z * e; } }
    // 這裡凹下去，別的地方就鼓起來
    const v = this.vol(), s = clamp(1 + (Math.cbrt(this.v0 / Math.max(0.2, v)) - 1) * 0.3, 0.97, 1.03), c = this.c, off = 0.03; for (let i = 0; i < n * 3; i += 3) { X[i] = c.x * (1 - off) + (X[i] - c.x) * s; X[i + 1] = c.y * (1 - off) + (X[i + 1] - c.y) * s; X[i + 2] = c.z * (1 - off) + (X[i + 2] - c.z) * s; }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals(); return true;
  }
}
/* 流心：從破口冒出來，順著表面往下流，最後在桌上積成一灘 */
export class Goo {
  constructor(clay, mat) { this.k = clay; const n = clay.n; this.g = new Float32Array(n); this.d = new Float32Array(n); this.tear = new Float32Array(n); const g = this.geo = new THREE.BufferGeometry(); g.setIndex(clay.geo.index); for (const [k, s] of [['position', 3], ['normal', 3], ['aG', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage)); this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.visible = false; this.sum = 0; this.pool = 0; this.at = V(); }
  /* 從這裡擠一點出來 */
  squeeze(p, amt, r = 0.17) { const X = this.k.X; for (let i = 0; i < this.k.n; i++) { const q = (X[i * 3] - p.x) ** 2 + (X[i * 3 + 1] - p.y) ** 2 + (X[i * 3 + 2] - p.z) ** 2; if (q > r * r * 4) continue; const w = G2(q, r); this.tear[i] = Math.min(1, this.tear[i] + w * amt * 0.5); this.g[i] = Math.min(2.4, this.g[i] + w * amt); } this.mesh.visible = true; this.sum += amt; }
  update(dt, down, visc, skin) {
    if (!this.mesh.visible) return 0; const { X, N, n, no, nb } = this.k, { g, d } = this, k = Math.min(0.48, visc * dt); let drip = 0;
    for (let it = 0; it < 4; it++) { d.fill(0); for (let i = 0; i < n; i++) { const free = g[i] - 0.2; if (free <= 0) continue; const a = no[i], b = no[i + 1]; let sum = 0; for (let j = a; j < b; j++) { const q = nb[j] * 3, h = (X[q] - X[i * 3]) * down.x + (X[q + 1] - X[i * 3 + 1]) * down.y + (X[q + 2] - X[i * 3 + 2]) * down.z + Math.max(0, g[i] - g[nb[j]]) * 0.012; if (h > 0) sum += h; } if (sum < 0.012) { const o = free * Math.min(0.3, dt * 4); d[i] -= o; drip += o; this.at.fromArray(X, i * 3); continue; } const out = free * k * Math.min(1, sum * 18); d[i] -= out; for (let j = a; j < b; j++) { const q = nb[j] * 3, h = (X[q] - X[i * 3]) * down.x + (X[q + 1] - X[i * 3 + 1]) * down.y + (X[q + 2] - X[i * 3 + 2]) * down.z + Math.max(0, g[i] - g[nb[j]]) * 0.012; if (h > 0) d[nb[j]] += out * h / sum; } } for (let i = 0; i < n; i++) g[i] += d[i]; }
    const P = this.geo.attributes.position.array, A = this.geo.attributes.aG.array; for (let i = 0; i < n; i++) { const a = no[i], b = no[i + 1]; let s = g[i] * 2; for (let j = a; j < b; j++) s += g[nb[j]]; s /= b - a + 2; A[i] = s; const h = -0.03 + skin + Math.min(0.17, Math.sqrt(Math.max(0, s)) * 0.115); for (let q = 0; q < 3; q++) P[i * 3 + q] = X[i * 3 + q] + N[i * 3 + q] * h; }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.aG.needsUpdate = true; this.geo.computeVertexNormals(); this.pool += drip; return drip;
  }
}
