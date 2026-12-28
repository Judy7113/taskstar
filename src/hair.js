/* 頭髮：一束一束的髮絲，貼著頭往外長，尖尾巴、有亮帶 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, lerp } from './util.js';
const D = Math.PI / 180, O = [0, 0.272, -0.02], E = [0.318, 0.312, 0.318], X = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
/* az：0 是正前方、往角色左手邊為正；el：90 是頭頂 */
const on = (az, el, r) => new THREE.Vector3(O[0] + Math.sin(az * D) * Math.cos(el * D) * E[0] * r, O[1] + Math.sin(el * D) * E[1] * r, O[2] + Math.cos(az * D) * Math.cos(el * D) * E[2] * r);
function strand(pts, w, th, tone = 1, blunt = 0) {
  const c = new THREE.CatmullRomCurve3(pts), S = 12, M = 10, p = [], col = [], ix = [];
  for (let i = 0; i <= S; i++) {
    const t = i / S; c.getPoint(t, X); c.getTangent(t, T); N.set(X.x - O[0], (X.y - O[1]) * 0.8, X.z - O[2]).normalize(); N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N).normalize();
    const f = (t < 0.4 ? lerp(0.62, 1, Math.sin(t / 0.4 * Math.PI / 2)) : Math.max(0, 1 - ((t - 0.4) / 0.6) ** (blunt ? 5 : 1.9)) ** 0.75) + 0.001, W = w * f, H = th * (0.35 + 0.65 * f) * (t > 0.97 ? 0.2 : 1);
    for (let k = 0; k <= M; k++) { const a = k / M * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); p.push(X.x + B.x * x * W + N.x * y * H, X.y + B.y * x * W + N.y * y * H, X.z + B.z * x * W + N.z * y * H); const gl = Math.exp(-(((X.y - 0.475) / 0.034) ** 2)) * (0.45 + 0.55 * Math.abs(Math.sin(a * 2.5 + pts[0].x * 40))) * Math.max(0, y), q = tone * (0.74 + 0.3 * t + 0.12 * y + gl * 0.55); col.push(q, q * (1 + gl * 0.05), q); }
  }
  for (let i = 0; i < S; i++) for (let k = 0; k < M; k++) { const a = i * (M + 1) + k, b = a + M + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals(); const q = g.attributes.normal; for (let i = 0; i <= S; i++) { const a = i * (M + 1), b = a + M; for (const m of ['X', 'Y', 'Z']) { const u = (q['get' + m](a) + q['get' + m](b)) / 2; q['set' + m](a, u); q['set' + m](b, u); } } return g;
}
/* 沿著頭從一個方向長到另一個方向；drop 往下垂、flip 髮尾往外翹 */
const L = (a0, e0, a1, e1, w = 0.075, o = {}) => { const { th = 0.03, r0 = 1.0, r1 = 1.08, puff = 0.07, drop = 0, flip = 0, tone = 1, blunt } = o, pts = [0, 0.25, 0.5, 0.75, 1].map((t) => { const q = on(lerp(a0, a1, t), lerp(e0, e1, t ** 0.92), lerp(r0, r1, t) + Math.sin(t * Math.PI) * puff + flip * t ** 4); q.y -= drop * t * t; return q; }); return strand(pts, w, th, tone, blunt); };
const go = (f) => { const l = []; f(l, rng(5)); return mergeGeometries(l); };
const tail = (l, r, root, dir, len, n, w, out = 0) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = Math.cos(a) * w * 0.55, z = Math.sin(a) * w * 0.55, k = 0.85 + r() * 0.3; l.push(strand([new THREE.Vector3(root[0], root[1], root[2]), new THREE.Vector3(root[0] + dir[0] * 0.1 + x * 0.8, root[1] + dir[1] * 0.1, root[2] + dir[2] * 0.1 + z * 0.8), new THREE.Vector3(root[0] + dir[0] * 0.15 + x, root[1] - len * 0.4, root[2] + dir[2] * 0.15 + z), new THREE.Vector3(root[0] + dir[0] * 0.13 + x * 0.7 + out * 0.03, root[1] - len * 0.78 * k, root[2] + dir[2] * 0.12 + z * 0.7), new THREE.Vector3(root[0] + dir[0] * 0.13 + x * 0.2 + out * 0.09, root[1] - len * k, root[2] + dir[2] * 0.14 + z * 0.3)], w * 0.62, w * 0.42, 0.94 + (i % 3) * 0.05)); } };
const back = (l, end, w, o = {}, from = 78, step = 20) => { for (let a = from; a <= 360 - from + 0.1; a += step) l.push(L(a * 0.9 + 18, 82, a, end + (Math.round(a / step) % 2) * 5, w, { tone: 0.95 + (Math.round(a / step) % 3) * 0.04, ...o })); for (let a = from + step / 2; a < 360 - from; a += step) l.push(L(a, 70, a, end + 14, w * 0.95, { ...o, drop: (o.drop || 0) * 0.86, puff: (o.puff ?? 0.07) + 0.035, tone: 1.02 })); };
const temple = (l, end = -22, w = 0.05, o = {}) => { for (const s of [1, -1]) { l.push(L(s * 50, 58, s * 72, end, w, { r1: 1.07, ...o })); l.push(L(s * 62, 60, s * 90, end + 6, w * 1.1, { r1: 1.05, tone: 0.94, ...o })); } };
export const BANGS = {
  soft: () => go((l) => {
    for (const s of [1, -1]) { [[38, 9, 0.06], [52, 0, 0.064], [65, -10, 0.06], [76, -21, 0.05]].forEach(([a, e, w], i) => l.push(L(-10 + s * 5, 80 - i * 2, s * a, e, w, { tone: 0.96 + (i % 3) * 0.05, r1: 1.08 + i * 0.01, puff: 0.11 - i * 0.008, flip: 0.05 }))); l.push(L(s * 48, 56, s * 84, -30, 0.046, { r1: 1.07, flip: 0.06, tone: 0.93 })); }
    [[-32, 11, 0.044], [-21, 14, 0.042], [-10, 10, 0.04], [1, 15, 0.042], [13, 11, 0.042], [25, 13, 0.044]].forEach(([a, e, w], i) => l.push(L(-10 + a * 0.25, 78, a, e, w, { r1: 1.1, puff: 0.1, tone: 0.98 + (i % 3) * 0.05 }))); }),
  hood: () => go((l) => { [[-52, 9], [-34, 16], [-16, 11], [2, 17], [19, 10], [36, 17], [53, 8]].forEach(([a, e], i) => l.push(L(a * 0.4 + 6, 76, a, e + 5, 0.078, { tone: 0.97 + (i % 3) * 0.04, r1: 1.07, puff: 0.04 }))); for (const s of [1, -1]) l.push(L(s * 48, 40, s * 57, -20, 0.05, { r1: 1.05, puff: 0.02 })); }),
  flat: () => go((l) => { for (let i = 0; i < 9; i++) { const a = -52 + i * 13; l.push(L(a * 0.4, 80, a, 11 + (i % 2) * 2, 0.07, { blunt: 1, tone: 0.97 + (i % 3) * 0.035, r1: 1.1 })); } temple(l, -30, 0.052, { blunt: 1 }); }),
  side: () => go((l) => { [[-30, 20], [-46, 11], [-60, 3], [-74, -6]].forEach(([a, e], i) => l.push(L(26, 78 - i * 3, a, e, 0.085, { tone: 0.97 + i * 0.03, r1: 1.11, puff: 0.12 }))); [[-10, 26], [8, 24]].forEach(([a, e]) => l.push(L(28, 76, a, e, 0.075, { r1: 1.12, puff: 0.12 }))); [[44, 17], [60, 6], [74, -6]].forEach(([a, e]) => l.push(L(30, 78, a, e, 0.075, { r1: 1.09, puff: 0.08 }))); }),
};
export const STYLES = [
  () => go((l, r) => { back(l, -34, 0.08, { flip: 0.13, puff: 0.09 }, 78, 17); for (let i = 0; i < 9; i++) { const a = 100 + i * 20; l.push(L(a - 14, 74, a, -14 - (i % 3) * 7, 0.05, { r1: 1.15, puff: 0.13, flip: 0.12, tone: 1.05 + r() * 0.05 })); } }),
  () => go((l, r) => { back(l, -26, 0.08, { flip: 0.14 }); for (let i = 0; i < 15; i++) { const a = i * 137.5, e = 34 + (i * 37) % 46; l.push(L(a, e + 26, a + (r() - 0.5) * 24, e, 0.075, { r0: 0.98, r1: 1.3 + r() * 0.16, puff: 0.03, th: 0.042 })); } }),
  () => go((l) => { back(l, -42, 0.1, { puff: 0.13, r1: 1.04, th: 0.036 }, 68, 19); for (const s of [1, -1]) l.push(L(s * 48, 60, s * 60, -44, 0.07, { puff: 0.1, r1: 1.04 })); }),
  () => go((l, r) => { back(l, -26, 0.082, { puff: 0.05 }); for (const s of [1, -1]) tail(l, r, [s * 0.32, 0.36, -0.09], [s * 1.0, 0.15, -0.1], 0.46, 7, 0.095, s); }),
  () => go((l) => { back(l, -34, 0.092, { drop: 0.3, puff: 0.1, r1: 1.16 }, 84, 17); for (const s of [1, -1]) l.push(L(s * 56, 60, s * 66, -40, 0.055, { drop: 0.1, r1: 1.05 })); }),
  () => go((l) => { back(l, -24, 0.082, { puff: 0.04 }); for (const s of [1, -1]) { const c = [s * 0.21, 0.585, -0.05]; for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, P = (q, R, y) => new THREE.Vector3(c[0] + Math.cos(a + q) * R, c[1] + y, c[2] + Math.sin(a + q) * R); l.push(strand([P(0, 0.09, -0.08), P(0.35, 0.135, -0.02), P(0.8, 0.13, 0.06), P(1.3, 0.075, 0.115), P(1.9, 0.02, 0.12)], 0.05, 0.036, 0.96 + (i % 3) * 0.05)); } } }),
  () => go((l, r) => { back(l, -26, 0.082, { puff: 0.05 }); tail(l, r, [0, 0.5, -0.31], [0, 0.35, -1.0], 0.58, 9, 0.115); }),
  () => go((l, r) => { for (let i = 0; i < 46; i++) { const y = 1 - (i + 0.5) / 46 * 1.45, a = i * 137.5, e = Math.asin(y) / D; if (Math.cos(a * D) > 0.35 && e < 26) continue; const c = on(a, e, 1.1), R = 0.06 + r() * 0.02, u = r() * 6; l.push(strand([0, 1, 2, 3, 4, 5].map((k) => new THREE.Vector3(c.x + Math.cos(u + k * 1.25) * R * (1 - k * 0.1), c.y + Math.sin(u + k * 1.25) * R * (1 - k * 0.1), c.z + (k - 2) * 0.012 * Math.cos(a * D))), 0.04, 0.045, 0.94 + (i % 4) * 0.04)); } }),
  () => go((l) => back(l, -28, 0.088, { flip: 0.05, puff: 0.09 })),
];
