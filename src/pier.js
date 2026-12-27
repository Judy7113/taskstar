import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, MATS } from './blueprints.js';
import { heightAt } from './terrain.js';
import { fishMesh, rodMesh } from './fish.js';
import * as st from './state.js';
import { U } from './util.js';

const A = 348 / 180 * Math.PI, DX = Math.cos(A), DZ = Math.sin(A), Y = 0.74, S0 = 12.6, S1 = 22.2, HW = 0.95, EW = 1.95, E0 = 18.9;
export const YAW = Math.atan2(DX, DZ);
/* 依群組與材質合併零件，不必每片木板一個物件 */
export function kitMesh(k, mats = MATS) { const g = new THREE.Group(), by = {}, piv = {}; for (const p of k.parts) (by[p.grp + '|' + p.m] ||= []).push(p.g); for (const q in by) { const [grp, m] = q.split('|'), o = new THREE.Mesh(mergeGeometries(by[q]), mats[m] || mats.matte); o.castShadow = m !== 'glass' && m !== 'glow'; o.receiveShadow = true; if (grp === 'main') { g.add(o); continue; } const v = k.pivots[grp], P = (piv[grp] ||= new THREE.Group()); P.position.set(...v); o.position.set(-v[0], -v[1], -v[2]); P.add(o); if (!P.parent) g.add(P); } g.userData.piv = piv; return g; }

/* 伸進海裡的木棧橋：盡頭可以坐下來釣魚，旁邊的水桶和釣竿就是釣魚商城 */
export class Pier {
  constructor(w) {
    this.w = w; const k = new Kit(5), P1 = '#c49a6c', P2 = '#b58a5d', P3 = '#d6b185', DK = '#7d573b';
    for (let s = S0, i = 0; s < E0; s += 0.31, i++) k.box(HW * 2 - (i % 3) * 0.05, 0.09, 0.27, [P1, P2, P3][(i * 2 + (i % 5)) % 3], [(i % 2 - 0.5) * 0.05, Y - 0.045, s], [0, (i % 4 - 1.5) * 0.012, 0], 'matte', 0.02);
    for (let s = E0 + 0.02, i = 0; s < S1; s += 0.31, i++) k.box(EW * 2 - (i % 3) * 0.06, 0.09, 0.27, [P1, P2, P3][(i * 2 + 1) % 3], [0, Y - 0.045, s], [0, 0, 0], 'matte', 0.02);
    for (const x of [-0.7, 0.7]) k.box(0.13, 0.14, S1 - S0, DK, [x, Y - 0.16, (S0 + S1) / 2]); for (const s of [E0 + 0.2, S1 - 0.25]) k.box(EW * 2 - 0.2, 0.14, 0.13, DK, [0, Y - 0.16, s]);
    const post = (x, z, up = 0.55) => { k.cyl(0.085, 0.1, 3.4 + up, DK, [x, Y + up - (3.4 + up) / 2, z]).cyl(0.1, 0.1, 0.05, P3, [x, Y + up + 0.02, z]); for (const d of [0, 0.045]) k.add(new THREE.TorusGeometry(0.1, 0.02, 6, 14), '#e8d3a6', [x, Y + 0.24 + d, z], [Math.PI / 2, 0, 0]); };
    const L = [14.6, 16.7, E0 - 0.1]; for (const x of [-HW + 0.02, HW - 0.02]) { L.forEach((z) => post(x, z)); for (let i = 0; i < 2; i++) k.tube([[x, Y + 0.44, L[i]], [x, Y + 0.24, (L[i] + L[i + 1]) / 2], [x, Y + 0.44, L[i + 1]]], 0.022, '#e8d3a6'); }
    for (const x of [-EW + 0.08, EW - 0.08]) { post(x, E0 + 0.25, 0.5); post(x, S1 - 0.15, 1.75); k.tube([[x, Y + 1.7, S1 - 0.15], [x * 0.93, Y + 1.88, S1 - 0.15], [x * 0.8, Y + 1.78, S1 - 0.15]], 0.028, DK).cyl(0.13, 0.05, 0.1, '#4e5a78', [x * 0.8, Y + 1.72, S1 - 0.15]).ball(0.12, '#ffe3a0', [x * 0.8, Y + 1.58, S1 - 0.15], 'glow').add(new THREE.TorusGeometry(0.13, 0.014, 6, 20), '#4e5a78', [x * 0.8, Y + 1.58, S1 - 0.15]); }
    // 坐墊與腳邊的小東西
    k.cyl(0.34, 0.36, 0.08, '#ef8f7d', [0.25, Y + 0.04, S1 - 0.42], [0, 0, 0], 'matte', 26).cyl(0.24, 0.24, 0.085, '#fff0d6', [0.25, Y + 0.042, S1 - 0.42], [0, 0, 0], 'matte', 26);
    // 商城角落：拱形招牌、木箱、裝魚的水桶
    const X = -1.32, Z = 20.3; for (const s of [1, -1]) k.cyl(0.05, 0.06, 1.7, P3, [X - 0.3, Y + 0.85, Z + s * 0.72]); k.tube([[X - 0.3, Y + 1.6, Z - 0.8], [X - 0.3, Y + 2.05, Z - 0.45], [X - 0.3, Y + 2.2, Z], [X - 0.3, Y + 2.05, Z + 0.45], [X - 0.3, Y + 1.6, Z + 0.8]], 0.05, DK); for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI; k.box(0.5, 0.035, 0.36, i % 2 ? '#fff0d6' : '#5aa7b8', [X - 0.02, Y + 1.62 + Math.sin(a) * 0.55, Z - Math.cos(a) * 0.72], [a - Math.PI / 2, 0, 0], 'matte', 0.012); }
    k.box(0.5, 0.42, 0.6, P2, [X - 0.12, Y + 0.21, Z + 0.55], [0, 0, 0], 'matte', 0.03).box(0.54, 0.05, 0.64, P3, [X - 0.12, Y + 0.44, Z + 0.55]); [['#ff9a8a', 0.4], ['#8fd3ff', 0.55], ['#a8f07a', 0.7]].forEach(([c, z]) => k.cyl(0.07, 0.065, 0.13, c, [X - 0.1, Y + 0.53, Z + z]).cyl(0.075, 0.075, 0.03, '#fff', [X - 0.1, Y + 0.6, Z + z])); k.lathe([[0, 0], [0.2, 0], [0.27, 0.36], [0.29, 0.37], [0.26, 0.35], [0.24, 0.3], [0, 0.3]], '#7fb9c9', [X + 0.1, Y, Z - 0.1], 'shiny').add(new THREE.CircleGeometry(0.235, 22).rotateX(-Math.PI / 2), '#8fe0f0', [X + 0.1, Y + 0.31, Z - 0.1], [0, 0, 0], 'pool').tube([[X + 0.1, Y + 0.36, Z - 0.37], [X + 0.1, Y + 0.56, Z - 0.22], [X + 0.1, Y + 0.62, Z - 0.1], [X + 0.1, Y + 0.56, Z + 0.02], [X + 0.1, Y + 0.36, Z + 0.17]], 0.014, '#e8d3a6'); k.box(0.1, 0.06, 1.2, DK, [X - 0.28, Y + 1.0, Z]);
    const g = this.g = kitMesh(k); g.rotation.y = YAW; [1, 2, 4].forEach((r, i) => { const m = rodMesh(r, 0.85); m.position.set(X - 0.18 + i * 0.05, Y, Z - 0.52 + i * 0.3); m.rotation.set(0.04 * (i - 1), 0, 0.13); g.add(m); }); this.fish = ['clown', 'damsel'].map((id, i) => { const m = fishMesh(id, { low: true }); m.scale.setScalar(0.3); m.rotation.x = -1.15; m.position.set(X + 0.04 + i * 0.12, Y + 0.33, Z - 0.14 + i * 0.1); g.add(m); return m; }); w.scene.add(g);
    this.shop = this.at(X + 0.1, Z); this.seat = this.at(0.25, S1 - 0.42); this.box = { x: DX * 17.3, z: DZ * 17.3, rot: YAW, w: 1.1, d: 5 }; this.lamp = this.at(1.4, S1 - 0.15, Y + 1.58);
  }
  at(x, s, y = Y) { return new THREE.Vector3(DX * s + DZ * x, y, DZ * s - DX * x); }
  loc(x, z) { return [x * DZ - z * DX, x * DX + z * DZ]; }
  /* 站在橋上時的地板高度；不在橋上或人在橋下就回傳 null */
  floor(x, z, y) { if (y < Y - 0.5) return null; const [a, s] = this.loc(x, z), b = Math.abs(a); return s > S0 && s < S1 && b < (s > E0 ? EW : HW) ? Y : null; }
  near(x, z, gap = 1) { const [a, s] = this.loc(x, z); return Math.abs(a) < 1 + gap && s > S0 - gap - 0.6; }
  seatPose() { return { p: this.seat, yaw: YAW, out: this.at(0.25, S1 - 1.3) }; }
  water() { const p = this.at(0.25, S1 + 2.6); return { x: p.x, z: p.z, a: YAW }; }
  candidates(add) {
    add(this.seat.x, this.seat.z, 1.25, st.guest ? { label: '坐在橋邊', act: () => this.rest(), y: 1.4, abs: Y, id: 'seat' } : { label: '坐下來釣魚', act: () => this.w.fishing.start(this), alt: () => this.rest(), altLabel: '坐著吹風', y: 1.4, abs: Y, id: 'seat', pri: 0.1 });
    if (!st.guest) add(this.shop.x, this.shop.z, 1.35, { label: '釣魚商城', act: () => this.w.ui.panel('fish'), y: 1.3, abs: Y, id: 'shop', pri: 0.15 });
  }
  rest() { const s = this.seatPose(); this.w.sitAt({ ...s, pose: 'dangle' }); }
  update() { const t = U.uTime.value; this.fish.forEach((m, i) => { m.position.y = Y + 0.33 + Math.sin(t * 2.2 + i * 2) * 0.03; m.rotation.z = Math.sin(t * 5 + i) * 0.25; }); }
}
void heightAt;
