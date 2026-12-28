/* 裙襬和斗篷的布料模擬：一圈 16 條、每條 5 節的質點，受慣性、空氣、手腳碰撞影響；
   算出來的位移交給著色器，把整件布平滑地帶過去 */
import * as THREE from 'three';
import { U, TAU, clamp, lerp } from './util.js';
export const K = 16, R = 5;
const I = new THREE.Matrix4(), V = new THREE.Vector3(), W = new THREE.Vector3(), A0 = new THREE.Vector3(), B0 = new THREE.Vector3();
export class Skirt {
  constructor(u) { this.u = u; this.n = K * R; this.p = new Float32Array(this.n * 3); this.q = new Float32Array(this.n * 3); this.t = new Float32Array(this.n * 3); this.o = new Float32Array(this.n * 3); this.r = new Float32Array(this.n * 3); this.on = false; }
  /* prof(v)：從腰到下襬的半徑 */
  fit(c) { this.on = !!c; this.u.on.value = c ? 1 : 0; if (!c) return; this.c = c; this.u.gy.value.set(c.y0, c.y1); for (let k = 0; k < R; k++) for (let i = 0; i < K; i++) { const a = i / K * TAU, v = k / (R - 1), r = c.prof(v), j = (k * K + i) * 3; this.r[j] = Math.sin(a) * r; this.r[j + 1] = lerp(c.y0, c.y1, v); this.r[j + 2] = Math.cos(a) * r * (c.sz || 0.94); } this.fresh = true; }
  step(A, dt) {
    if (!this.on) return; const j = A.j, B = j.body; B.updateWorldMatrix(true, false); const M = B.matrixWorld, s = V.setFromMatrixColumn(M, 1).length(), { p, q, t, o, r, n } = this;
    for (let i = 0; i < n * 3; i += 3) { V.set(r[i], r[i + 1], r[i + 2]).applyMatrix4(M); o[i] = t[i]; o[i + 1] = t[i + 1]; o[i + 2] = t[i + 2]; t[i] = V.x; t[i + 1] = V.y; t[i + 2] = V.z; }
    if (this.fresh || Math.hypot(t[0] - o[0], t[1] - o[1], t[2] - o[2]) > 1.2) { p.set(t); q.set(t); o.set(t); this.fresh = false; this.vy = 0; }
    dt = clamp(dt, 0.004, 0.04); const S = 3, h = dt / S, g = U.uWind.value, T = U.uTime.value, wx = Math.sin(T * 0.8) * 0.7 * g, wz = Math.cos(T * 0.57) * 0.5 * g; const caps = []; for (const [k, L, rad] of [['lL', 0.2, 0.1], ['lR', 0.2, 0.1], ['aL', 0.27, 0.075], ['aR', 0.27, 0.075]]) { if (k[0] === 'a' && !this.c.arms) continue; j[k].updateWorldMatrix(false, false); A0.set(0, 0, 0).applyMatrix4(j[k].matrixWorld); B0.set(0, -L, 0).applyMatrix4(j[k].matrixWorld); caps.push([A0.x, A0.y, A0.z, B0.x - A0.x, B0.y - A0.y, B0.z - A0.z, rad * s]); }
    const cx = M.elements[12], cz = M.elements[14], vy = (t[1] - o[1]) / dt; this.vy = (this.vy || 0) + (vy - (this.vy || 0)) * Math.min(1, dt * 14); const puff = clamp(-this.vy, 0, 5) * 1.5;
    for (let z = 1; z <= S; z++) {
      const f = z / S;
      for (let k = 0; k < R; k++) for (let i = 0; i < K; i++) {
        const a = (k * K + i) * 3, X = lerp(o[a], t[a], f), Y = lerp(o[a + 1], t[a + 1], f), Z = lerp(o[a + 2], t[a + 2], f); if (!k) { p[a] = q[a] = X; p[a + 1] = q[a + 1] = Y; p[a + 2] = q[a + 2] = Z; continue; }
        const e = k / (R - 1), ks = lerp(230, this.c.k || 74, e ** 0.6), kd = 6.5, tx = (t[a] - o[a]) / dt, ty = (t[a + 1] - o[a + 1]) / dt, tz = (t[a + 2] - o[a + 2]) / dt, vx = (p[a] - q[a]) / h, vY = (p[a + 1] - q[a + 1]) / h, vz = (p[a + 2] - q[a + 2]) / h, rx = X - cx, rz = Z - cz, rl = Math.hypot(rx, rz) || 1, fl = Math.sin(T * 5.2 + i * 1.9 + k) * 0.6 * g;
        const ax = (X - p[a]) * ks + (tx - vx) * kd + (wx - vx) * 1.7 + rx / rl * (puff + fl) * e, ay = (Y - p[a + 1]) * ks + (ty - vY) * kd - vY * 2.4, az = (Z - p[a + 2]) * ks + (tz - vz) * kd + (wz - vz) * 1.7 + rz / rl * (puff + fl) * e, nx = p[a] + vx * h + ax * h * h, ny = p[a + 1] + vY * h + ay * h * h, nz = p[a + 2] + vz * h + az * h * h; q[a] = p[a]; q[a + 1] = p[a + 1]; q[a + 2] = p[a + 2]; p[a] = nx; p[a + 1] = ny; p[a + 2] = nz;
      }
      for (let it = 0; it < 3; it++) {
        for (let k = 1; k < R; k++) for (let i = 0; i < K; i++) { const a = (k * K + i) * 3, u = a - K * 3, L = Math.hypot(r[a] - r[u], r[a + 1] - r[u + 1], r[a + 2] - r[u + 2]) * s; let dx = p[a] - p[u], dy = p[a + 1] - p[u + 1], dz = p[a + 2] - p[u + 2]; const d = Math.hypot(dx, dy, dz) || 1e-5, w = k === 1 ? 1 : 0.62, c = (d - L) / d; p[a] -= dx * c * w; p[a + 1] -= dy * c * w; p[a + 2] -= dz * c * w; if (k > 1) { p[u] += dx * c * (1 - w); p[u + 1] += dy * c * (1 - w); p[u + 2] += dz * c * (1 - w); } }
        for (let k = 1; k < R; k++) for (let i = 0; i < K; i++) { const a = (k * K + i) * 3, b = (k * K + (i + 1) % K) * 3, L = Math.hypot(r[a] - r[b], r[a + 2] - r[b + 2]) * s, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.hypot(dx, dy, dz) || 1e-5, m = clamp(d, L * 0.62, L * 1.26), c = (d - m) / d * 0.5; if (!c) continue; p[a] += dx * c; p[a + 1] += dy * c; p[a + 2] += dz * c; p[b] -= dx * c; p[b + 1] -= dy * c; p[b + 2] -= dz * c; }
      }
      for (let a = K * 3; a < n * 3; a += 3) for (const c of caps) { const ex = p[a] - c[0], ey = p[a + 1] - c[1], ez = p[a + 2] - c[2], u = clamp((ex * c[3] + ey * c[4] + ez * c[5]) / (c[3] * c[3] + c[4] * c[4] + c[5] * c[5])), dx = ex - c[3] * u, dy = ey - c[4] * u, dz = ez - c[5] * u, d = Math.hypot(dx, dy, dz) || 1e-5; if (d < c[6]) { const m = (c[6] - d) / d; p[a] += dx * m; p[a + 1] += dy * m * 0.4; p[a + 2] += dz * m; } }
    }
    I.copy(M).invert(); const G = this.u.g.value; for (let i = 0; i < n; i++) { const a = i * 3; V.set(p[a], p[a + 1], p[a + 2]).applyMatrix4(I); W.set(V.x - r[a], V.y - r[a + 1], V.z - r[a + 2]); if (W.length() > 0.42) W.setLength(0.42); G[i].copy(W); }
  }
}
export const skirtU = () => ({ g: { value: [...Array(K * R)].map(() => new THREE.Vector3()) }, gy: { value: new THREE.Vector2(0, -1) }, on: { value: 0 } });
export const SKIRT_GLSL = `uniform vec3 uG[${K * R}]; uniform vec2 uGy; uniform float uGon;
vec3 gR(int k,float fa){ float i=floor(fa),f=fa-i; int a=int(mod(i-1.,${K}.)),b=int(mod(i,${K}.)),c=int(mod(i+1.,${K}.)),d=int(mod(i+2.,${K}.)); int o=k*${K}; float f2=f*f,f3=f2*f; return (uG[o+a]*(1.-3.*f+3.*f2-f3)+uG[o+b]*(4.-6.*f2+3.*f3)+uG[o+c]*(1.+3.*f+3.*f2-3.*f3)+uG[o+d]*f3)/6.; }
vec3 gO(float a,float y){ float fa=mod(a/6.2831853+1.,1.)*${K}., v=clamp((uGy.x-y)/(uGy.x-uGy.y),0.,1.)*${R - 1}.; int k=int(min(floor(v),${R - 2}.)); float f=v-float(k); return mix(gR(k,fa),gR(k+1,fa),f); }`;
