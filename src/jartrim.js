import * as THREE from 'three';
import { starGeo } from './shapes.js';
import { TAU } from './util.js';

const std = (c, r = 0.8, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...o }), M = {}, m = (k, f) => (M[k] ||= f());
const gold = () => m('gold', () => std('#ffd17a', 0.24, { metalness: 0.75 })), twine = () => m('twine', () => std('#cfae7c', 1)), rib = () => m('rib', () => new THREE.MeshPhysicalMaterial({ color: '#f3a7a0', roughness: 0.5, sheen: 1, sheenRoughness: 0.4, side: THREE.DoubleSide })), crys = () => m('crys', () => new THREE.MeshPhysicalMaterial({ color: '#e6f6ff', emissive: '#7fb4e6', emissiveIntensity: 0.28, roughness: 0.04, metalness: 0, clearcoat: 1, iridescence: 0.7, flatShading: true })), aur = () => m('aur', () => new THREE.MeshPhysicalMaterial({ color: '#d6c8ff', roughness: 0.12, metalness: 0.35, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [180, 520] })), lit = () => m('lit', () => std('#ffe9a8', 0.3, { emissive: '#ffbe4d', emissiveIntensity: 0.8 }));
const put = (g, geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = 1) => { const o = new THREE.Mesh(geo, mat); o.position.set(...p); o.rotation.set(...r); Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); o.castShadow = true; o.userData.own = 1; g.add(o); return o; };
const hoop = (g, R, t, y, mat) => put(g, new THREE.TorusGeometry(R, t, 10, 72), mat, [0, y, 0], [Math.PI / 2, 0, 0]);
/* 每升一階，瓶子就換一套打扮：麻繩 → 緞帶 → 金邊 → 水晶切面 → 極光 */
export const JARNAMES = ['麻繩玻璃瓶', '緞帶玻璃瓶', '鎏金玻璃瓶', '水晶切面瓶', '極光許願瓶'];
export function jarTrim(t) {
  const g = new THREE.Group();
  if (t === 1) for (let i = 0; i < 4; i++) hoop(g, 1.145, 0.035, 3.79 + i * 0.058, twine());
  if (t === 2) { put(g, new THREE.CylinderGeometry(1.165, 1.175, 0.24, 64, 1, true), rib(), [0, 3.87, 0]); for (const s of [1, -1]) { put(g, new THREE.SphereGeometry(1, 24, 16), rib(), [-0.36 * s, 3.92, 1.24], [0, s * 0.3, -s * 0.25], [0.36, 0.21, 0.11]); const q = new THREE.PlaneGeometry(0.24, 0.95, 4, 14), P = q.attributes.position; for (let i = 0; i < P.count; i++) { const k = 0.5 - P.getY(i) / 0.95; P.setZ(i, Math.sin(k * 6) * 0.06 + k * 0.42); if (k > 0.99) P.setY(i, P.getY(i) + (0.12 - Math.abs(P.getX(i))) * 0.9); } q.computeVertexNormals(); put(g, q, rib(), [-0.17 * s, 3.45, 1.2], [0.1, 0, -s * 0.28]); } put(g, new THREE.SphereGeometry(0.13, 18, 14), rib(), [0, 3.92, 1.28], [0, 0, 0], [1, 1.1, 0.8]); }
  if (t === 3 || t === 4) { hoop(g, 1.15, 0.055, 3.78, gold()); hoop(g, 1.15, 0.055, 4.0, gold()); put(g, new THREE.CylinderGeometry(1.14, 1.14, 0.2, 64, 1, true), gold(), [0, 3.89, 0]); hoop(g, 1.55, 0.085, 0.08, gold()); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; if (t === 3) { put(g, new THREE.CylinderGeometry(0.008, 0.008, 0.3 + (i % 2) * 0.16, 5), gold(), [Math.sin(a) * 1.4, 3.44 - (i % 2) * 0.08, Math.cos(a) * 1.4]); put(g, starGeo(0.11), lit(), [Math.sin(a) * 1.68, 3.18 - (i % 2) * 0.2, Math.cos(a) * 1.68], [0, a, 0]); } else put(g, new THREE.OctahedronGeometry(0.12), crys(), [Math.sin(a) * 1.18, 3.89, Math.cos(a) * 1.18], [0, a, 0], [0.8, 1.1, 0.6]); } }
  if (t === 5) { hoop(g, 1.16, 0.07, 3.8, aur()); hoop(g, 1.16, 0.05, 4.0, gold()); hoop(g, 1.56, 0.1, 0.09, aur()); const r = new THREE.Group(); r.position.y = 2.1; r.rotation.set(0.3, 0, 0.16); const k = new THREE.Group(); r.add(k); hoop(k, 2.25, 0.028, 0, aur()); hoop(k, 2.38, 0.014, 0, gold()); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; put(k, starGeo(i % 3 ? 0.1 : 0.17), lit(), [Math.cos(a) * 2.3, 0, Math.sin(a) * 2.3], [0, -a + Math.PI / 2, 0]); } g.add(r); g.userData.ring = k; }
  return g;
}
export function stopper(t, cork) {
  const g = new THREE.Group(); if (t < 4) { put(g, new THREE.CylinderGeometry(1.04, 0.94, 0.72, 48), cork); if (t === 2) hoop(g, 1.03, 0.05, 0.2, rib()); if (t === 3) { hoop(g, 1.04, 0.06, 0.3, gold()); put(g, starGeo(0.34, 0.06, 0.08), lit(), [0, 0.47, 0], [-Math.PI / 2, 0, 0]); } return g; }
  put(g, new THREE.CylinderGeometry(0.95, 0.9, 0.42, t === 4 ? 14 : 48), t === 4 ? crys() : aur(), [0, -0.12, 0]); hoop(g, 1.0, 0.07, 0.12, gold()); if (t === 4) { put(g, new THREE.IcosahedronGeometry(0.72, 1), crys(), [0, 0.72, 0], [0.2, 0.3, 0], [1, 1.1, 1]); } else { put(g, new THREE.SphereGeometry(0.42, 32, 20), aur(), [0, 0.42, 0]); put(g, starGeo(0.62, 0.12, 0.14), lit(), [0, 1.15, 0]); } return g;
}
export const GLASS = [{}, {}, {}, { attenuationColor: '#d8ecff', iridescence: 0.35 }, { attenuationColor: '#e2d4ff', iridescence: 1 }];
