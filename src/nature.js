import * as THREE from 'three';
import * as st from './state.js';
import { heightAt } from './terrain.js';
import { replies } from './replies.js';
import { S as D, sdfMesh } from './sdf.js';
import { sfx } from './audio.js';
import { U, tween, wait, pick, TAU } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const TREE_ACT = { oak: '搖蘋果樹', amber: '抖落紅葉', pine: '搖松樹', palm: '敲一顆椰子', ginkgo: '跟銀杏許願', sakura: '搖櫻花樹', star: '聽星星樹', cactus: '小心地敲一敲', glowcap: '拍一拍大蘑菇', redcap: '拍一拍大蘑菇' };
/* 樹、石頭、蝴蝶：每一種都有自己的反應 */
export class Nature {
  constructor(w) { this.w = w; this.toys = []; this.piles = []; this.halo = null; }
  shake(t) {
    const w = this.w, P = w.player, top = V(t.x, heightAt(t.x, t.z) + 2.3 * t.s, t.z), side = Math.atan2(P.p.x - t.x, P.p.z - t.z);
    if (t.sp === 'amber') { if (!this.piles.some((p) => p.tree === t)) { const a = side + 1.1, x = t.x + Math.sin(a) * 1.7, z = t.z + Math.cos(a) * 1.7; wait(0.9, () => this.pile(x, z, t)); } }
    if (t.sp === 'pine') { for (let i = 0; i < 4; i++) this.toy(this.cone(), top.clone().add(V((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 1.6)), 0.1, i * 0.13, 14); wait(0.95, () => { P.a.play('sad', 0.9); sfx('build', 1); w.ui.bubble(P.a, pick(['好痛，是松果！', '松果可以踢著玩。']), 2); }); if (st.S.season === 'winter' || st.S.sky === 'snow') w.fx.puff(top, 22, 1.4, '#ffffff'); }
    if (t.sp === 'palm') { const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), new THREE.MeshStandardMaterial({ color: '#7a5433', roughness: 0.9 })); this.toy(m, top.clone().add(V(Math.sin(side) * 0.9, 0.6, Math.cos(side) * 0.9)), 0.2, 0.2, 2.2, () => { w.fx.water(m.position.clone(), 16, 2.4); sfx('eat'); P.a.play('eat', 1); w.fast = 14; w.ui.bubble(P.a, '椰子水！跑得好快！', 2.4); }); }
    if (t.sp === 'ginkgo') { this.halo = { t: 9, c: ['#ffe065', '#ffd23c', '#e0a51e'] }; P.a.play('star', 1.6); sfx('bell'); w.ui.bubble(P.a, pick(replies.cheer), 4); }
    if (t.sp === 'sakura') { this.halo = { t: 14, c: ['#ffc9da', '#ff9dc0', '#ffffff'] }; sfx('heart'); }
    if (t.sp === 'star') { [0, 3, 5, 7, 9].forEach((n, i) => wait(i * 0.16, () => { sfx('star', n); w.fx.sparkle(top, 9, ['#b9e6ff', '#ffe9a8', '#c9b8ff'][i % 3], 2.6); })); if (st.onceToday('startree')) w.starfall(1, '星星樹掉下來的', 'rest', 0.9); }
  }
  cone() { if (!this.cg) { const k = []; this.cg = new THREE.IcosahedronGeometry(0.13, 2); const p = this.cg.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), q = 1 + Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 6 + y * 40) * 0.14; p.setXYZ(i, p.getX(i) * q * 0.8, y * 1.25, p.getZ(i) * q * 0.8); } this.cg.computeVertexNormals(); this.cm = new THREE.MeshStandardMaterial({ color: '#8a5f3c', roughness: 0.95 }); void k; } return new THREE.Mesh(this.cg, this.cm); }
  toy(m, p, r, delay, life, end) { m.position.copy(p); m.castShadow = true; m.visible = false; this.w.scene.add(m); this.toys.push({ m, r, t: -delay, life, end, v: V((Math.random() - 0.5) * 1.2, 0.5, (Math.random() - 0.5) * 1.2) }); }
  pile(x, z, tree) { if (!this.pg) { const N = 420, g = new THREE.PlaneGeometry(0.17, 0.13); this.pg = [g, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), N]; } const [g, mt, N] = this.pg, m = new THREE.InstancedMesh(g, mt, N), o = new THREE.Object3D(), c = new THREE.Color(), y = heightAt(x, z); for (let i = 0; i < N; i++) { const r = Math.sqrt(Math.random()) * 0.95, a = Math.random() * TAU; o.position.set(x + Math.cos(a) * r, y + 0.04 + (1 - r * r) * 0.42 * Math.random() ** 0.4, z + Math.sin(a) * r); o.rotation.set(-1.2 + Math.random() * 0.9, Math.random() * TAU, Math.random()); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(pick(['#e8762c', '#ffb14d', '#d9482b', '#f2c14e']))); } m.receiveShadow = m.castShadow = true; this.w.scene.add(m); this.piles.push({ x, z, m, tree, t: 90 }); }
  jumpPile(p) { const w = this.w, P = w.player; w.leap(p.x, p.z, 6.4); wait(0.72, () => { this.dropPile(p); w.fx.leafFall(V(p.x, heightAt(p.x, p.z) + 0.6, p.z), 90, ['#e8762c', '#ffb14d', '#d9482b'], 0.9); sfx('leaf'); P.a.play('cheer', 1.6); w.did('pile'); if (w.bear.follow) { w.bear.a.play('cheer', 1.6); } }); }
  dropPile(p) { this.w.scene.remove(p.m); p.m.dispose(); this.piles = this.piles.filter((q) => q !== p); }
  /* 石頭：大的坐上去，小的翻開看看 */
  rockTop(r) { return heightAt(r.x, r.z) + r.s * 0.76; }
  sit(r) { const w = this.w, P = w.player, a = Math.atan2(P.p.x - r.x, P.p.z - r.z), o = V(r.x + Math.sin(a) * (r.r + 0.5), 0, r.z + Math.cos(a) * (r.r + 0.5)); o.y = heightAt(o.x, o.z); w.sitAt({ p: V(r.x, this.rockTop(r), r.z), yaw: Math.atan2(r.x, r.z), out: o, pose: 'dangle' }); w.did('rock'); }
  flip(r) {
    const w = this.w, P = w.player, at = V(r.x, heightAt(r.x, r.z) + 0.15, r.z); P.a.play('work', 0.7); w.busy = 0.7; sfx('build', 0); w.fx.puff(at, 6, 0.6); const n = (st.S.used.flipN?.[0] === new Date().toDateString() ? st.S.used.flipN[1] : 0); wait(0.5, () => { const k = Math.random(); if (k < 0.4 && n < 3) { st.S.used.flipN = [new Date().toDateString(), n + 1]; w.give('shell', 1); w.ui.bubble(P.a, '底下藏了一個貝殼！', 2); } else if (k < 0.85) { this.crab(at); w.ui.bubble(P.a, '是小螃蟹！', 2); } else w.ui.bubble(P.a, pick(['只有泥土，和一隻很忙的螞蟻。', '石頭：我還想睡。']), 2.4); });
  }
  crab(p) {
    if (!this.kg) { const { join: J, egg: E, cap: C, ball: B, mirror: X } = D, c = new THREE.Color('#ef6a4a'), b = new THREE.Color('#ffd9c0'), k = new THREE.Color('#2a2030'); this.kg = sdfMesh(J(0.03, E(0, 0.12, 0, 0.17, 0.09, 0.12), X(B(0.27, 0.18, 0.1, 0.065)), X(C(0.13, 0.12, 0.05, 0.25, 0.17, 0.09, 0.025)), X(C(0.06, 0.2, 0.06, 0.06, 0.27, 0.08, 0.018)), X(B(0.06, 0.28, 0.08, 0.03)), ...[0, 1, 2].map((i) => X(C(0.12, 0.09, -0.06 + i * 0.05, 0.26, 0.01, -0.1 + i * 0.07, 0.02)))), [-0.4, -0.04, -0.25], [0.4, 0.36, 0.25], 0.02, (q) => (q[1] > 0.262 ? k : q[1] < 0.08 && Math.abs(q[0]) < 0.13 ? b : c)); this.km = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }); }
    const m = new THREE.Mesh(this.kg, this.km), a = Math.random() * TAU; m.castShadow = true; m.position.copy(p); this.w.scene.add(m); let l = 0; tween(4.2, (k) => { const d = k * 5, x = p.x + Math.sin(a) * d + Math.sin(k * 14) * 0.2, z = p.z + Math.cos(a) * d; m.position.set(x, heightAt(x, z) + Math.abs(Math.sin(k * 60)) * 0.04, z); m.rotation.set(0, a + Math.PI / 2, Math.sin(k * 60) * 0.12); if (k - l > 0.06) { l = k; sfx('sand'); } m.scale.setScalar(Math.min(1, (1 - k) * 8)); }, () => this.w.scene.remove(m));
  }
  flies() { const w = this.w, n = U.uNight.value > 0.5; w.fx.playT = 26; w.player.a.play('play', 4.5); w.busy = 0.4; sfx('heart'); [0, 2, 4, 7].forEach((k, i) => wait(i * 0.2, () => sfx('star', k))); w.did('fly'); w.ui.bubble(w.player.a, n ? '好像把星星帶在身邊。' : pick(['停在我頭上了！', '跟我一起走吧。']), 3); }
  candidates(add) {
    const w = this.w, P = w.player.p; for (const p of this.piles) add(p.x, p.z, 1.9, { label: '跳進落葉堆', act: () => this.jumpPile(p), y: 1.2, id: 'pile' + p.x, pri: 0.3 });
    for (const r of w.flora.rocks) if (!r.gone && Math.abs(r.x - P.x) < 3 && Math.abs(r.z - P.z) < 3 && heightAt(r.x, r.z) > -0.3) { if (r.s > 0.42) add(r.x, r.z, r.r + 0.95, { label: '坐到石頭上', act: () => this.sit(r), y: r.s + 0.9, id: 'r' + r.x }); else add(r.x, r.z, 1.05, { label: '翻開石頭', act: () => this.flip(r), y: 0.9, id: 'r' + r.x, pri: -0.1 }); }
  }
  update(dt) {
    const w = this.w, P = w.player; for (const p of [...this.piles]) if ((p.t -= dt) < 0) this.dropPile(p);
    for (const a of [...this.toys]) { a.t += dt; if (a.t < 0) continue; const q = a.m.position; a.m.visible = true; a.v.y -= 12 * dt; q.addScaledVector(a.v, dt); const h = heightAt(q.x, q.z) + a.r; if (q.y < h) { q.y = h; if (a.v.y < -1.5) sfx('step'); a.v.y *= -0.45; a.v.x *= 0.985; a.v.z *= 0.985; const e = 0.3; a.v.x += (heightAt(q.x - e, q.z) - heightAt(q.x + e, q.z)) * dt * 6; a.v.z += (heightAt(q.x, q.z - e) - heightAt(q.x, q.z + e)) * dt * 6; a.v.x *= 1 - dt; a.v.z *= 1 - dt; } const dx = q.x - P.p.x, dz = q.z - P.p.z, l = Math.hypot(dx, dz); if (l < 0.45 && P.sp > 0.5 && a.t > 0.8) { a.v.set(dx / (l + 0.01) * (2 + P.sp), 2.4, dz / (l + 0.01) * (2 + P.sp)); sfx('step'); } a.m.rotation.x += a.v.z * dt * 5; a.m.rotation.z -= a.v.x * dt * 5; if (a.t > a.life) { w.scene.remove(a.m); this.toys.splice(this.toys.indexOf(a), 1); a.end?.(); } }
    if (this.halo) { this.halo.t -= dt; const n = this.halo.t; for (let i = 0; i < 2; i++) if (Math.random() < dt * 22) { const a = U.uTime.value * 3 + i * Math.PI + Math.random() * 0.5, r = 0.6 + Math.random() * 0.4; w.fx.leaves.add({ p: V(P.p.x + Math.cos(a) * r, P.p.y + 0.2 + Math.random() * 1.2, P.p.z + Math.sin(a) * r), v: V(-Math.sin(a) * 2.4, 0.6, Math.cos(a) * 2.4), g: 0.2, drag: 1.2, sway: 1, life: 1.5, s: 0.8, spin: 3, c: pick(this.halo.c) }); } if (n < 0) this.halo = null; }
    if (w.fast > 0) { w.fast -= dt; if (P.sp > 2 && Math.random() < dt * 14) w.fx.puff(P.p, 1, 0.3, '#d8f4ff'); }
  }
}
