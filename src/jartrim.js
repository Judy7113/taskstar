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

/* 點進瓶子看到的地方也跟著升級：瓶底鋪的東西、瓶壁的燈、桌面和旁邊的擺設，一階比一階多 */
export const STAGE = [
  { bed: 0, table: '#a87a56', day: '#d3c79f', night: '#2a2438' },
  { bed: 0.16, table: '#b98c68', day: '#e6cdbb', night: '#33253a' },
  { bed: 0.16, table: '#7d5034', day: '#e8c48a', night: '#38261f' },
  { bed: 0.18, table: '#8d96a8', day: '#c3d6e6', night: '#1d2a48' },
  { bed: 0.2, table: '#4a4274', day: '#b9aee0', night: '#1c1440' },
];
const ring = (r0, r1, n = 90) => new THREE.RingGeometry(r0, r1, n).rotateX(-Math.PI / 2), noisy = (r, h, seed) => { const g = new THREE.CylinderGeometry(r, r - 0.1, h, 64, 1), top = new THREE.CircleGeometry(r, 64, 0, TAU).rotateX(-Math.PI / 2), P = top.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, h / 2 + 0.012 * Math.sin(P.getX(i) * 9 + seed) * Math.cos(P.getZ(i) * 8)); return [g, top]; };
const basic = (k, c, i) => m(k, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) }));
export function jarStage(t) {
  const inn = new THREE.Group(), out = new THREE.Group(), tick = [], S = STAGE[t - 1], y0 = 0.2, top = y0 + S.bed;
  if (t >= 2) {
    // 瓶底：苔蘚 → 苔蘚小花 → 雪地 → 夜空沙
    const [bc, bk] = [null, ['#7f9a5a', 'moss'], ['#6f8f52', 'moss3'], ['#f2f7fc', 'snow'], ['#5a4c94', 'dusk']][t - 1], bm = m(bk, () => std(bc, 0.95)); for (const g of noisy(1.44, S.bed, t)) put(inn, g, bm, [0, y0 + S.bed / 2, 0]);
    const n = 46, dots = (geo, mat, q, y, s0, s1) => { const o = new THREE.InstancedMesh(geo, mat, q), M = new THREE.Matrix4(); for (let i = 0; i < q; i++) { const a = i * 2.4 + t, r = 1.42 * Math.sqrt((i + 0.5) / q), s = s0 + (i * 7 % 5) / 5 * (s1 - s0); o.setMatrixAt(i, M.makeRotationY(a * 3).scale(new THREE.Vector3(s, s, s)).setPosition(Math.cos(a) * r, y, Math.sin(a) * r)); } o.receiveShadow = true; o.userData.own = 1; o.frustumCulled = false; inn.add(o); return o; };
    if (t <= 3) { dots(new THREE.SphereGeometry(1, 10, 8), bm, n * 2, top, 0.05, 0.1); const f = dots(new THREE.SphereGeometry(1, 10, 6).scale(1, 0.6, 1), m('petal', () => std('#ffffff', 0.7)), 34, top + 0.06, 0.028, 0.042); for (let i = 0; i < 34; i++) f.setColorAt(i, new THREE.Color(['#fff6e4', '#f7b9c4', '#ffd98a'][i % 3])); }
    if (t === 4) dots(new THREE.SphereGeometry(1, 12, 8).scale(1, 0.55, 1), bm, n, top, 0.08, 0.16);
    if (t === 5) dots(new THREE.SphereGeometry(1, 8, 6), basic('dust', '#ffd98a', 1.5), n * 2, top + 0.01, 0.009, 0.018);
  }
  if (t >= 3) {
    // 貼著瓶壁繞上去的小燈
    const turn = 3, pts = [], at = (k) => { const a = k * turn * TAU + 0.6; return new THREE.Vector3(Math.cos(a) * 1.485, 0.55 + k * 2.35, Math.sin(a) * 1.485); }; for (let i = 0; i <= 120; i++) pts.push(at(i / 120)); put(inn, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, 0.007, 5), m('wire', () => std('#b98b4a', 0.4, { metalness: 0.6 }))); const cols = t === 3 ? ['#ffd27a'] : t === 4 ? ['#cfe8ff', '#ffffff', '#ffe2a8'] : ['#ffd27a', '#c9b0ff', '#8ff0cf', '#ffb0d4'];
    const B = cols.map((c, i) => basic('bulb' + t + i, c, 2)); for (let i = 0; i < 34; i++) { const o = put(inn, new THREE.SphereGeometry(0.036, 12, 10), B[i % B.length], at((i + 0.5) / 34).toArray()); o.castShadow = false; } tick.push((T) => B.forEach((b, i) => b.color.set(cols[i]).multiplyScalar(1.7 + 0.7 * Math.sin(T * 1.6 + i * 2.1))));
  }
  if (t >= 4) {
    // 瓶裡慢慢飄的雪花／星塵
    const q = t === 4 ? 46 : 70, o = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshBasicMaterial({ color: t === 4 ? '#ffffff' : new THREE.Color(1.6, 1.3, 2), transparent: true, opacity: 0.85, depthWrite: false }), q), M = new THREE.Matrix4(); o.renderOrder = 7; o.frustumCulled = false; o.userData.own = 1; inn.add(o); tick.push((T) => { for (let i = 0; i < q; i++) { const a = i * 2.4 + T * 0.08 * (i % 2 ? 1 : -1), r = 1.36 * Math.sqrt(((i * 13) % q) / q), k = ((i * 0.618 + (t === 4 ? -T : T) * 0.028 * (1 + i % 3 * 0.4)) % 1 + 1) % 1, s = (0.011 + (i % 4) * 0.003) * Math.min(1, k * 8, (1 - k) * 8); o.setMatrixAt(i, M.makeScale(s, s, s).setPosition(Math.cos(a) * r, 0.5 + k * 2.6, Math.sin(a) * r)); } o.instanceMatrix.needsUpdate = true; });
  }
  if (t === 5) {
    // 瓶子上半部的一圈極光
    const g = new THREE.CylinderGeometry(1.3, 1.36, 0.95, 120, 1, true), A = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 v; uniform float t; void main(){ v=uv; vec3 p=position; float a=uv.x*6.2832; p.xz*=1.-.10*(.5+.5*sin(a*5.+t*.5)); p.y+=.14*sin(a*3.+t*.35); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }', fragmentShader: 'varying vec2 v; uniform float t; void main(){ float a=v.x*6.2832; float s=.55+.45*sin(a*23.+sin(a*4.+t*.4)*3.); vec3 c=mix(vec3(.25,1.,.68),vec3(.68,.42,1.),smoothstep(.1,.8,v.y+.15*sin(a*2.+t*.3))); gl_FragColor=vec4(c*s*smoothstep(0.,.12,v.y)*pow(1.-v.y,1.5)*.5,1.); }' }); const o = put(inn, g, A, [0, 2.75, 0]); o.castShadow = false; o.renderOrder = 7; tick.push((T) => { A.uniforms.t.value = T; });
  }
  // 桌上：亞麻墊 → 銅盤蠟燭 → 雪地小燈 → 星圖絨布
  const flat = (geo, mat, y) => { const o = put(out, geo, mat, [0, y, 0]); o.castShadow = false; o.receiveShadow = true; return o; }, candle = (x, z, h) => { put(out, new THREE.CylinderGeometry(0.3, 0.34, 0.07, 36), gold(), [x, 0.035, z]); put(out, new THREE.CylinderGeometry(0.17, 0.18, h, 28), m('wax', () => std('#fff4df', 0.6, { emissive: '#ffb765', emissiveIntensity: 0.22 })), [x, h / 2 + 0.06, z]); const f = put(out, new THREE.SphereGeometry(0.062, 14, 12).scale(1, 2.1, 1), basic('cfl', '#ffcf73', 2.4), [x, h + 0.24, z]); f.castShadow = false; tick.push((T) => f.scale.set(1 + 0.08 * Math.sin(T * 9 + x), 1 + 0.12 * Math.sin(T * 11 + z), 1)); };
  if (t === 2) { flat(ring(0, 2.35), m('linen', () => std('#f4ebdb', 1)), 0.008); flat(ring(2.18, 2.26), m('linen2', () => std('#e6a79c', 1)), 0.014); for (let i = 0; i < 60; i++) { const a = i / 60 * TAU; const o = put(out, new THREE.BoxGeometry(0.03, 0.01, 0.2), m('linen', () => std('#f4ebdb', 1)), [Math.sin(a) * 2.44, 0.01, Math.cos(a) * 2.44], [0, a, 0]); o.castShadow = false; } }
  if (t === 3) { flat(ring(0, 2.3), m('brass', () => std('#c9974e', 0.34, { metalness: 0.65 })), 0.01); put(out, new THREE.TorusGeometry(2.3, 0.06, 12, 96), gold(), [0, 0.05, 0], [Math.PI / 2, 0, 0]); }
  if (t === 4) { flat(ring(0, 2.5), m('frost', () => std('#eaf1f8', 0.95)), 0.008); flat(ring(2.28, 2.34), m('frost2', () => std('#9db8d6', 0.9)), 0.014); }
  if (t === 5) { flat(ring(0, 2.7), m('velvet', () => new THREE.MeshPhysicalMaterial({ color: '#2f2766', roughness: 0.95, sheen: 1, sheenColor: new THREE.Color('#8a78e0'), sheenRoughness: 0.5 })), 0.008); for (const r of [2.55, 2.3]) flat(ring(r, r + 0.025), gold(), 0.014); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; put(out, starGeo(i % 3 ? 0.055 : 0.1), lit(), [Math.sin(a) * 2.43, 0.03, Math.cos(a) * 2.43], [-Math.PI / 2, 0, 0]).castShadow = false; } }
  if (t >= 2) { // 後面的小花瓶
    const x = 2.7, z = -4.7; put(out, new THREE.LatheGeometry([[0, 0], [0.34, 0], [0.46, 0.4], [0.3, 0.85], [0.2, 1.05], [0.25, 1.15]].map((q) => new THREE.Vector2(...q)), 40), m('vase' + t, () => std(['', '#e9d9c8', '#5f7f78', '#b8cbe0', '#7a68b8'][t - 1], 0.4)), [x, 0, z]); const col = ['', '#e79aa6', '#f2c46a', '#ffffff', '#c7a6ff'][t - 1]; for (let i = 0; i < 11; i++) { const a = i * 2.4, l = 0.9 + (i % 4) * 0.18, s = 0.12 + (i % 3) * 0.1; const e = [x + Math.cos(a) * s * 2.2, 1.05 + l, z + Math.sin(a) * s * 1.6]; put(out, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(x, 0.9, z), new THREE.Vector3(x + Math.cos(a) * s * 0.7, 1.05 + l * 0.6, z + Math.sin(a) * s * 0.5), new THREE.Vector3(...e)]), 8, 0.014, 5), m('stem', () => std('#7d8f58', 0.9))); for (let j = 0; j < 7; j++) put(out, new THREE.SphereGeometry(0.052, 8, 6), m('fl' + t, () => std(col, 0.75)), [e[0] + Math.cos(j * 2.4) * 0.05, e[1] - j * 0.055 + 0.1, e[2] + Math.sin(j * 2.4) * 0.05]); } }
  if (t >= 3) { candle(-4.9, -4.7, 1.0); candle(-5.7, -4.9, 0.6); candle(-4.1, -5.1, 0.45); }
  if (t === 5) { const g = new THREE.Group(); g.position.set(-5.2, 4.3, -5.4); const q = new THREE.Shape(); q.absarc(0, 0, 0.75, 0.5, TAU - 0.5, false); q.absarc(0.42, 0, 0.5, TAU - 0.8, 0.8, true); put(g, new THREE.ExtrudeGeometry(q, { depth: 0.14, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 40 }), lit(), [0, 0, 0], [0, 0, 0.35]); out.add(g); tick.push((T) => { g.position.y = 4.3 + Math.sin(T * 0.6) * 0.08; g.rotation.y = Math.sin(T * 0.3) * 0.25; }); }
  return { inn, out, tick, ...S };
}
