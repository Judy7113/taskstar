import * as THREE from 'three';
import { Kit, MATS } from './blueprints.js';
import { kitMesh } from './pier.js';
import { U, TAU } from './util.js';

/* 海上的小船和海鳥。天空保持乾淨，不放其他島 */
export class Vista {
  constructor(scene) {
    const mats = { matte: new THREE.MeshLambertMaterial({ vertexColors: true }), glow: MATS.glow, shiny: MATS.shiny };
    // 小船
    this.boats = [[130, 0.010, 0.6, '#fff6e4'], [146, -0.008, 2.9, '#f6cfc0'], [124, 0.009, 4.8, '#cfe3f0']].map(([R, v, o, c], i) => { const q = new Kit(i + 20); { const g = new THREE.SphereGeometry(1, 28, 14, 0, TAU, Math.PI / 2, Math.PI / 2), P = g.attributes.position; for (let j = 0; j < P.count; j++) { const x = P.getX(j), y = P.getY(j), z = P.getZ(j), e = Math.abs(z) ** 3; P.setXYZ(j, x * 0.72 * (1 - e * 0.25), y * 0.72 + e * 0.5 * (1 + y * 0.5), z * 2.1); } g.computeVertexNormals(); q.add(g, '#b58a5d', [0, 0.62, 0]); const r2 = []; for (let j = 0; j <= 40; j++) { const t = j / 40 * TAU, z = Math.sin(t), e = Math.abs(z) ** 3; r2.push([Math.cos(t) * 0.72 * (1 - e * 0.25), 0.62 + e * 0.5, z * 2.1]); } q.tube(r2, 0.07, '#fff6e4', 'matte', 60).box(1.2, 0.06, 0.3, '#e9d3ad', [0, 0.55, -0.7]).box(1.2, 0.06, 0.3, '#e9d3ad', [0, 0.55, 0.9]); } q.cyl(0.05, 0.07, 3.8, '#8a644a', [0, 2.3, 0.1]); for (const s of [1, -1]) { const S = new THREE.Shape(); S.moveTo(0, 0); S.quadraticCurveTo(s > 0 ? 1.9 : -1.3, 0.35, 0, s > 0 ? 3.2 : 2.5); q.add(new THREE.ExtrudeGeometry(S, { depth: 0.03, bevelEnabled: false }), c, [0, 0.95, 0.1], [0, -Math.PI / 2, 0]); } q.ball(0.13, '#ffe3a0', [0, 4.25, 0.1], 'glow'); const m2 = kitMesh(q, { ...mats, matte: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) }); m2.traverse((e) => { e.castShadow = false; }); m2.scale.setScalar(1.7); m2.userData = { R, v, o }; scene.add(m2); return m2; });
    // 海鳥
    const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.16, 0, 0, -0.16, 0.62, 0.05, -0.02, 0.62, 0.05, -0.02, 0, 0, -0.16, 0.62, 0.05, -0.02, 0.62, 0.05, 0.05, 0.62, 0.05, -0.08, 1.25, -0.03, -0.12], 3)); w.computeVertexNormals(); const wm = new THREE.MeshBasicMaterial({ color: '#fffaf0', side: THREE.DoubleSide }), bg = new THREE.SphereGeometry(0.13, 10, 8).scale(0.8, 0.7, 2.4); this.wm = wm;
    this.birds = [...Array(7)].map((_, i) => { const b2 = new THREE.Group(), L = new THREE.Mesh(w, wm), Rr = new THREE.Mesh(w, wm); Rr.scale.x = -1; b2.add(L, Rr, new THREE.Mesh(bg, wm)); b2.userData = { L, Rr, o: i * 0.55 + (i % 3) * 1.7, R: 26 + (i % 4) * 5, y: 12 + (i % 3) * 2.4 }; scene.add(b2); return b2; });
  }
  update() {
    const t = U.uTime.value, n = U.uNight.value; 
    this.boats.forEach((b, i) => { const { R, v, o } = b.userData, a = o + t * v; b.position.set(Math.cos(a) * R, Math.sin(t * 0.9 + i) * 0.14, Math.sin(a) * R); b.rotation.set(Math.sin(t * 0.8 + i) * 0.03, -a + (v > 0 ? 0 : Math.PI), Math.sin(t * 0.7 + i * 2) * 0.05); });
    this.wm.color.set('#fffaf0').multiplyScalar(1 - n * 0.65); for (const b of this.birds) { const u = b.userData, a = u.o + t * 0.1; b.position.set(Math.cos(a) * u.R, u.y + Math.sin(t * 0.4 + u.o) * 1.2, Math.sin(a) * u.R * 0.8); b.rotation.set(0, -a, Math.sin(t * 0.3 + u.o) * 0.12 + 0.12); const f = Math.sin(t * 5 + u.o * 7) * 0.42 * (0.35 + 0.65 * Math.max(0, Math.sin(t * 0.7 + u.o * 3))) + 0.12; u.L.rotation.z = f; u.Rr.rotation.z = -f; }
  }
}
