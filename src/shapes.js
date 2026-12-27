import * as THREE from 'three';
import { TAU } from './util.js';
export const starShape = (R, r = R * 0.55, n = 5) => { const s = new THREE.Shape(); for (let i = 0; i <= n * 2; i++) { const a = (i / (n * 2)) * TAU + Math.PI / 2, q = i % 2 ? r : R; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } return s; };
const made = {};
/* 真正的五角星：直邊、尖角（尖端只磨圓一點點），每個角中間有一條稜線往中心隆起，像切磨過的玻璃 */
const edge = (() => { const M = 720, IN = 0.47, h = TAU / 10, raw = [...Array(M)].map((_, i) => { let t = (i / M * TAU) % (TAU / 5); if (t > h) t = TAU / 5 - t; return IN * Math.sin(h) / (Math.sin(t) + IN * Math.sin(h - t)); }), W = 9, out = raw.map((_, i) => { let q = 0, n = 0; for (let k = -W; k <= W; k++) { const w = 1 - Math.abs(k) / (W + 1); q += raw[(i + k + M) % M] * w; n += w; } return q / n; }), m = Math.max(...out); return (a) => out[Math.round(a / TAU * M) % M] / m; })();
const puffy = (R, T) => {
  // 角的尖端與凹處多放幾個點，線條才會直
  const D = R < 0.06 ? [0, 0.5] : R < 0.13 ? [0, 0.12, 0.5, 0.86] : [0, 0.05, 0.13, 0.3, 0.5, 0.7, 0.87, 0.95], A = [...Array(5)].flatMap((_, i) => D.map((d) => (i + d) * TAU / 5)), N = A.length, K = R < 0.06 ? 2 : R < 0.13 ? 4 : 8, pos = [], idx = [], id = (s, k, i) => (k === K ? 2 + 2 * (K - 1) * N + (i % N) : 2 + s * (K - 1) * N + (k - 1) * N + (i % N));
  const put = (k, i, s) => { const u = k / K, p = 1 - (1 - u) ** 1.35, r = R * edge(A[i]) * p; pos.push(Math.sin(A[i]) * r, Math.cos(A[i]) * r, s * T * (0.62 * (1 - p) + 0.38 * Math.sqrt(Math.max(0, 1 - p * p)))); };
  pos.push(0, 0, T, 0, 0, -T); for (const s of [1, -1]) for (let k = 1; k < K; k++) for (let i = 0; i < N; i++) put(k, i, s); for (let i = 0; i < N; i++) put(K, i, 1);
  for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) { const t = (a, b, c) => (s ? idx.push(a, b, c) : idx.push(a, c, b)); t(s, id(s, 1, i), id(s, 1, i + 1)); for (let k = 1; k < K; k++) { t(id(s, k, i), id(s, k + 1, i), id(s, k + 1, i + 1)); t(id(s, k, i), id(s, k + 1, i + 1), id(s, k, i + 1)); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
};
export const starGeo = (R, depth = R * 0.4, bevel = R * 0.2) => (made[R + '|' + depth + '|' + bevel] ||= puffy(R, (depth / 2 + bevel) * 1.12)).clone();
