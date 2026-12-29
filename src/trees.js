/* 樹的骨架：主幹 → 大枝 → 小枝，葉子長在枝條末端，中間留得出縫隙看見枝幹 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, TAU, clamp, smooth, lerp } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), Q = new THREE.Quaternion();
/* uv 記的是公尺，樹皮的紋路才不會被拉長 */
export function limb(pts, r0, r1, seg = 8, rad = 8, flare = 0) {
  const c = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(c, seg, 1, rad), p = g.attributes.position, uv = g.attributes.uv, L = c.getLength(), o = V(0, 0, 0);
  for (let i = 0; i <= seg; i++) { const t = i / seg; c.getPointAt(t, o); const k = lerp(r0, r1, t ** 0.8), root = flare * Math.max(0, 1 - t * L / 0.7) ** 2.2;
    for (let j = 0; j <= rad; j++) { const q = i * (rad + 1) + j, a = j / rad * TAU, w = k * (1 + Math.sin(a * 3 + t * 5) * 0.05 + root * (1 + 0.85 * Math.max(0, Math.sin(a * 5 + r0 * 40)))); p.setXYZ(q, o.x + (p.getX(q) - o.x) * w, o.y + (p.getY(q) - o.y) * w, o.z + (p.getZ(q) - o.z) * w); uv.setXY(q, t * L, a); } }
  g.computeVertexNormals(); // 接縫兩側的法線接起來
  const n = g.attributes.normal; for (let i = 0; i <= seg; i++) { const a = i * (rad + 1), b = a + rad, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  return g;
}
const C0 = new THREE.Color(), C1 = new THREE.Color(), C2 = new THREE.Color();
/* 一張張的枝葉。法線混合「葉叢中心」和「樹冠中心」，近看有一叢一叢的明暗，遠看是一整團 */
export class Leaves {
  constructor(cols, seed) { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; this.c = cols.map((c) => new THREE.Color(c)); this.r = rng(seed); }
  card(p, dir, up, size, n, shade, hue) { const s = V(0, 0, 0).crossVectors(dir, up).normalize(), b = this.pos.length / 3; C0.copy(this.c[0]).lerp(this.c[1], clamp(hue)); if (this.c[2] && this.r() < 0.14) C0.lerp(this.c[2], 0.7); C0.multiplyScalar(shade); for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const x = (u - 0.5) * size, y = (v - 0.08) * size; this.pos.push(p.x + s.x * x + dir.x * y, p.y + s.y * x + dir.y * y, p.z + s.z * x + dir.z * y); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(C0.r, C0.g, C0.b); } this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  blob(c, R, n, size, mid, H) {
    const r = this.r; for (let i = 0; i < n; i++) {
      const y = 1 - (i + 0.5) / n * 1.72, a = i * 2.39996 + r() * 0.5, q = Math.sqrt(Math.max(0, 1 - y * y)), d = V(Math.cos(a) * q, y, Math.sin(a) * q), k = 0.45 + r() * 0.5, p = c.clone().addScaledVector(d, R * k).setY(c.y + d.y * R * k * 0.8);
      const out = d.clone().add(V(r() - 0.5, r() * 0.5 - 0.35, r() - 0.5).multiplyScalar(0.9)).normalize(), face = V(r() - 0.5, 0.9, r() - 0.5).normalize(); if (Math.abs(out.dot(face)) > 0.93) face.set(1, 0.2, 0); const up = V(0, 0, 0).crossVectors(out, face).cross(out).normalize();
      const nn = d.clone().multiplyScalar(0.62).add(p.clone().sub(mid).normalize().multiplyScalar(0.55)).add(V(0, 0.35, 0)).normalize(), ao = lerp(0.62, 1.1, smooth(0.35, 0.95, k + d.y * 0.22)) * lerp(0.82, 1.06, smooth(H[0], H[1], p.y)); void up;
      this.card(p, out, face, size * (0.75 + r() * 0.5), nn, ao, 0.15 + 0.75 * smooth(H[0], H[1], p.y) + (r() - 0.5) * 0.45);
    }
  }
  geo() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['color', this.col, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.idx); return g; }
}
/* 闊葉樹。h 樹高、fork 第一個分枝的高度、spread 樹冠半徑 */
export function broad({ seed, h, fork, spread, r0 = 0.2, n = 7, lean = 0.12, rise = 0.55, cards = 26, blob = 0.62, size = 0.72, cols, flat = 1, droop = 0, seg = 10 }) {
  const r = rng(seed), wood = [], tips = [], T = [V(0, -0.25, 0), V(lean * 0.6, fork * 0.5, lean * 0.3), V(-lean * 0.4, fork, 0), V(lean * 0.5, h * 0.72, -lean * 0.4), V(0, h * 0.93, 0)], trunk = new THREE.CatmullRomCurve3(T); wood.push(limb(T, r0, r0 * 0.2, seg > 10 ? 26 : 13, seg, 0.95)); tips.push([V(0, h * 0.97, 0), 1]);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1 || 1), y = lerp(fork, h * 0.8, t ** 0.9), a = i * 2.4 + r() * 0.7, L = spread * lerp(1, 0.55, t) * (0.85 + r() * 0.3), s = V(0, 0, 0); let best = 9; for (let k = 0; k <= 40; k++) { const q = trunk.getPointAt(k / 40); if (Math.abs(q.y - y) < best) { best = Math.abs(q.y - y); s.copy(q); } }
    const d = V(Math.cos(a), 0, Math.sin(a)), e = s.clone().addScaledVector(d, L).add(V(0, L * rise * (0.8 + r() * 0.5) - droop, 0)), m = s.clone().lerp(e, 0.5).add(V((r() - 0.5) * 0.18, L * 0.1 * flat + droop * 0.6, (r() - 0.5) * 0.18)), q0 = r0 * lerp(0.48, 0.27, t);
    wood.push(limb([s, m, e], q0, q0 * 0.28, 6, 6)); tips.push([e, 1]);
    for (let j = 0; j < 3; j++) { const f = 0.45 + j * 0.2, b = new THREE.CatmullRomCurve3([s, m, e]).getPointAt(f), a2 = a + (j % 2 ? 1 : -1) * (0.75 + r() * 0.5), l2 = L * (0.5 - j * 0.08), e2 = b.clone().add(V(Math.cos(a2) * l2, l2 * (rise * 0.8 + r() * 0.35) - droop * 0.7, Math.sin(a2) * l2)); wood.push(limb([b, b.clone().lerp(e2, 0.55).add(V(0, l2 * 0.12, 0)), e2], q0 * 0.45, q0 * 0.14, 4, 5)); tips.push([e2, 0.82]); }
  }
  const lf = new Leaves(cols, seed + 1), ys = tips.map((q) => q[0].y), H = [Math.min(...ys) - blob * 0.7, Math.max(...ys) + blob * 0.4], mid = V(0, lerp(H[0], H[1], 0.38), 0); for (const [p, k] of tips) lf.blob(p, blob * k * (0.85 + r() * 0.3), Math.round(cards * k * 1.45), size * 0.92, mid, H);
  return { wood: mergeGeometries(wood), leaf: lf.geo(), tips };
}
/* 針葉樹：一層一層往下垂的枝條，每根枝條上是扁平的針葉 */
export function conifer({ seed, h, base = 0.75, spread = 1.35, r0 = 0.17, rows = 15, cols, size = 0.74 }) {
  const r = rng(seed), wood = [limb([V(0, -0.25, 0), V(0.03, h * 0.4, 0.02), V(0, h * 0.98, 0)], r0, 0.02, 12, 8, 0.8)], lf = new Leaves(cols, seed + 1);
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1), y = lerp(base, h * 0.95, t ** 0.92), L = spread * (1 - t) ** 0.85 + 0.12, n = Math.round(lerp(9, 5, t)), o = r() * TAU;
    for (let j = 0; j < n; j++) {
      const a = o + j / n * TAU + (r() - 0.5) * 0.35, l = L * (0.82 + r() * 0.3), d = V(Math.cos(a), 0, Math.sin(a)), P = (k) => V(d.x * l * k, y + (r() - 0.5) * 0.02 - l * 0.34 * k * k + l * 0.1 * k, d.z * l * k); if (i < rows - 2) wood.push(limb([V(0, y, 0), P(0.5), P(0.95)], 0.028 * (1 - t * 0.6), 0.006, 3, 4));
      const m = Math.max(2, Math.round(l / 0.23)); for (let k = 0; k < m; k++) { const f = (k + 0.35) / m, p = P(f), side = k % 2 ? 1 : -1, dir = d.clone().multiplyScalar(0.8).add(V(-d.z * side * 0.75, -0.3 - f * 0.14, d.x * side * 0.75)).normalize(), nn = d.clone().multiplyScalar(0.55).add(V(0, 0.8, 0)).normalize(), ao = lerp(0.42, 1.08, smooth(0.05, 0.95, f)) * lerp(0.82, 1.05, t); lf.card(p, dir, V(d.x * 0.25, 1, d.z * 0.25).normalize(), size * lerp(1, 0.62, t) * (0.8 + r() * 0.4), nn, ao, 0.1 + f * 0.75 + (r() - 0.5) * 0.25); }
    }
  }
  for (let j = 0; j < 5; j++) { const a = j / 5 * TAU; lf.card(V(0, h * 0.92, 0), V(Math.cos(a) * 0.2, 1, Math.sin(a) * 0.2).normalize(), V(Math.cos(a), 0, Math.sin(a)), size * 0.55, V(Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5), 1, 0.8); }
  return { wood: mergeGeometries(wood), leaf: lf.geo() };
}
/* 椰子樹：彎的樹幹有一圈圈葉痕，羽狀的長葉往下垂 */
export function palm() {
  const r = rng(4), T = [V(0, -0.25, 0), V(0.16, 1, 0), V(0.42, 2.5, 0.04), V(0.52, 4.35, 0.06)], wood = [limb(T, 0.17, 0.095, 26, 9, 0.7)], top = T[3], pos = [], col = [], nor = [], idx = [], a = new THREE.Color('#3f7f31'), b = new THREE.Color('#93b84c'), dry = new THREE.Color('#b98f4c'), W = wood[0].attributes.position, cv = new THREE.CatmullRomCurve3(T), o = V(0, 0, 0);
  for (let i = 0; i <= 26; i++) { cv.getPointAt(i / 26, o); const k = 1 + (i % 2 ? 0.07 : -0.05); for (let j = 0; j <= 9; j++) { const q = i * 10 + j; W.setXYZ(q, o.x + (W.getX(q) - o.x) * k, W.getY(q), o.z + (W.getZ(q) - o.z) * k); } }
  for (let f = 0; f < 15; f++) {
    const old = f > 12, yaw = f * 2.4 + r() * 0.3, up = old ? -0.25 : lerp(1.05, 0.12, f / 12), L = 2.05 + r() * 0.35, dx = Math.cos(yaw), dz = Math.sin(yaw), P = (t) => V(top.x + dx * L * t * Math.cos(up * 0.7), top.y + 0.05 + L * (up * t - (old ? 0.75 : 1.02) * t * t * 0.95), top.z + dz * L * t * Math.cos(up * 0.7));
    wood.push(limb([P(0), P(0.5), P(1)], 0.03, 0.006, 6, 4));
    for (let i = 0; i < 26; i++) for (const s of [-1, 1]) {
      const t = 0.12 + i / 26 * 0.88, p = P(t), q = P(Math.min(1, t + 0.03)), l = 0.64 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.2)) ** 0.7 + 0.06, sx = -dz * s, sz = dx * s, n = pos.length / 3, e = V(q.x + sx * l + dx * l * 0.55, q.y - l * (0.38 + r() * 0.25), q.z + sz * l + dz * l * 0.55);
      pos.push(p.x, p.y, p.z, q.x, q.y + 0.012, q.z, e.x, e.y, e.z); C0.copy(a).lerp(b, r() * 0.55 + t * 0.3); if (old) C0.lerp(dry, 0.8); for (let k = 0; k < 3; k++) { C1.copy(C0).multiplyScalar(k === 2 ? 1.15 : 0.8); col.push(C1.r, C1.g, C1.b); nor.push(sx * 0.35 + dx * 0.2, 0.9, sz * 0.35 + dz * 0.2); } idx.push(n, n + 1, n + 2);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2).fill(0.5), 2)); g.setIndex(idx); void C2; void UP; void Q;
  for (let i = 0; i < 4; i++) { const s = new THREE.SphereGeometry(0.115, 9, 7).translate(top.x + Math.cos(i * 1.7) * 0.16, top.y - 0.1 - (i % 2) * 0.07, top.z + Math.sin(i * 1.7) * 0.16); wood.push(s); }
  return { wood: mergeGeometries(wood), leaf: g };
}
/* 枝葉貼圖：一小段樹枝上長滿小葉子，每片都有葉脈和自己的深淺 */
export function twigTex(kind) {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), r = rng(kind.length * 7 + 3); g.translate(N / 2, N * 0.96); g.lineCap = 'round';
  const shade = (k) => { const v = Math.round(255 * clamp(k)); return `rgb(${v},${v},${v})`; };
  const SHAPE = {
    leaf: (s) => { g.moveTo(0, 0); g.bezierCurveTo(s * 0.5, -s * 0.28, s * 0.36, -s * 0.82, 0, -s); g.bezierCurveTo(-s * 0.36, -s * 0.82, -s * 0.5, -s * 0.28, 0, 0); },
    blade: (s) => { g.moveTo(0, 0); g.quadraticCurveTo(s * 0.2, -s * 0.42, 0, -s * 1.15); g.quadraticCurveTo(-s * 0.2, -s * 0.42, 0, 0); },
    maple: (s) => { const P = [[0, 0], [0.1, -0.14], [0.42, -0.02], [0.33, -0.2], [0.62, -0.42], [0.4, -0.45], [0.45, -0.62], [0.2, -0.56], [0.16, -0.78], [0, -1]]; P.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * s, y * s)); [...P].reverse().forEach(([x, y]) => g.lineTo(-x * s, y * s)); },
    fan: (s) => { g.moveTo(0, 0); g.lineTo(0, -s * 0.3); g.bezierCurveTo(s * 0.2, -s * 0.38, s * 0.55, -s * 0.5, s * 0.62, -s * 0.72); g.quadraticCurveTo(s * 0.32, -s * 1.02, s * 0.05, -s * 0.94); g.lineTo(0, -s * 0.76); g.lineTo(-s * 0.05, -s * 0.94); g.quadraticCurveTo(-s * 0.32, -s * 1.02, -s * 0.62, -s * 0.72); g.bezierCurveTo(-s * 0.55, -s * 0.5, -s * 0.2, -s * 0.38, 0, -s * 0.3); },
  };
  const leaf = (x, y, a, s, k) => { g.save(); g.translate(x, y); g.rotate(a); if (kind === 'petal') { for (let p = 0; p < 5; p++) { const q = p / 5 * TAU; g.fillStyle = shade(k * (0.9 + r() * 0.12)); g.beginPath(); g.ellipse(Math.cos(q) * s * 0.3, Math.sin(q) * s * 0.3, s * 0.3, s * 0.23, q, 0, TAU); g.fill(); } g.fillStyle = shade(k * 0.66); g.beginPath(); g.arc(0, 0, s * 0.1, 0, TAU); g.fill(); } else { const G = g.createLinearGradient(-s * 0.4, 0, s * 0.4, 0); G.addColorStop(0, shade(k * 0.86)); G.addColorStop(0.49, shade(k * 0.94)); G.addColorStop(0.51, shade(k)); G.addColorStop(1, shade(k * 1.06)); g.fillStyle = G; g.beginPath(); SHAPE[kind](s); g.fill(); g.strokeStyle = shade(k * 0.72); g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -s * 0.88); g.stroke(); } g.restore(); };
  if (kind === 'pine') { g.lineWidth = 3; g.strokeStyle = shade(0.42); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -N * 0.84); g.stroke(); const spray = (x, y, a, L) => { g.save(); g.translate(x, y); g.rotate(a); for (let i = 0; i < L / 4.2; i++) { const t = i * 4.2; for (const s of [-1, 1]) { g.strokeStyle = shade(0.62 + r() * 0.38); g.lineWidth = 1.8; g.beginPath(); g.moveTo(0, -t); g.lineTo(s * (13 + r() * 5) * (1 - t / L * 0.4), -t - 11 - r() * 5); g.stroke(); } } g.restore(); }; for (let i = 0; i < 6; i++) for (const s of [-1, 1]) spray(0, -10 - i * 33 - (s > 0 ? 14 : 0), s * (0.9 - i * 0.05 + r() * 0.12), ((1 - i / 8) * 84 + 14) * (0.75 + r() * 0.35)); spray(0, -10, 0, N * 0.84); } else {
    const twig = (x, y, a, L, d) => { const ex = x + Math.sin(a) * L, ey = y - Math.cos(a) * L; g.strokeStyle = kind === 'petal' ? shade(0.34) : shade(0.46); g.lineWidth = d ? 2 : 3.4; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke(); const n = d ? 5 : 8, S = { blade: 46, leaf: 27, maple: 34, fan: 29, petal: 27 }[kind]; for (let i = 0; i < n; i++) { const t = (i + 0.8) / n, s = i % 2 ? 1 : -1; leaf(x + (ex - x) * t + (kind === 'petal' ? (r() - 0.5) * 22 : 0), y + (ey - y) * t + (kind === 'petal' ? (r() - 0.5) * 22 : 0), a + s * (0.95 + r() * 0.4), S * (0.75 + r() * 0.4), 0.7 + r() * 0.3); } leaf(ex, ey, a, S * 1.05, 0.95); };
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) twig(0, -22 - i * 40 - (s > 0 ? 17 : 0), s * (0.95 - i * 0.09 + r() * 0.2), (92 - i * 13) * (0.72 + r() * 0.42), 1); twig(0, 0, 0.05, N * 0.8, 0);
  }
  // 透明的地方填上中間色，縮小之後葉緣才不會發黑
  const d = g.getImageData(0, 0, N, N), D = new Uint8Array(d.data.length); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, o = ((N - 1 - y) * N + x) * 4, k = d.data[i + 3]; for (let q = 0; q < 3; q++) D[o + q] = k > 40 ? d.data[i + q] : 205; D[o + 3] = k; }
  const t = new THREE.DataTexture(D, N, N); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
