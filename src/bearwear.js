import * as THREE from 'three';
import { starGeo } from './shapes.js';
import { glassStar, halos } from './jar.js';
import * as st from './state.js';
import { TAU } from './util.js';
import { softMat, soft, hem, COL } from './cloth.js';

/* 圓圓的穿搭：毛色、星星、脖子、帽子，每一格是選項的編號 */
export const FUR = [['奶白', '#ffffff'], ['奶茶', '#ecd0b0'], ['蜂蜜', '#f7d08e'], ['櫻花', '#ffdadd'], ['雪灰', '#d3d8e2'], ['可可', '#b88d70']];
export const BD = [['奶油黃', '#ffe2a0'], ['櫻花粉', '#ffc9c6'], ['天空藍', '#bcd9f2'], ['抹茶綠', '#c9e3c1'], ['薰衣草', '#d8c9f2'], ['牛奶白', '#fff8ec'], ['蜜桃', '#f7b79c'], ['霧藍', '#8fa8d0']];
export const BSTAR = ['肚子上', '圍巾上', '不要星星'];
export const NECK = [['圍巾', 0], ['蝴蝶結', 0], ['小披風', 6], ['星星項圈', 6], ['花圈', 8], ['什麼都不戴', 0]];
export const BHAT = [['不戴帽子', 0], ['小葉子', 0], ['睡帽', 4], ['花冠', 6], ['草帽', 6], ['派對帽', 8], ['小皇冠', 14]];
const LIM = [FUR.length, 3, NECK.length, BD.length, BHAT.length, BD.length];
export const fixBear = (l) => LIM.map((n, i) => { const v = Math.floor(+(l?.[i] ?? 0)); return v >= 0 && v < n ? v : 0; });
export const bid = (k, i) => 'b' + k + i;
const LIST = { 2: NECK, 4: BHAT }, own = (k, i) => !LIST[k][i][1] || st.owns(bid(k, i));
const softBy = (m, A) => softMat(m, A.C);
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, side: THREE.DoubleSide, ...o }), sph = new THREE.SphereGeometry(1, 18, 14);
const put = (g, geo, m, p = [0, 0, 0], r = [0, 0, 0], s = 1) => { const o = new THREE.Mesh(geo, m); o.position.set(...p); o.rotation.set(...r); Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); o.castShadow = true; g.add(o); return o; };
const ring = (g, n, R, y, tilt, cols) => { for (let i = 0; i < n; i++) { const a = i / n * TAU, x = Math.cos(a) * R, z = Math.sin(a) * R, Y = y + Math.sin(a) * tilt, m = mat(cols[i % cols.length]); for (let k = 0; k < 5; k++) { const b = k / 5 * TAU; put(g, sph, m, [x + Math.cos(b) * 0.038 * Math.sin(a) + Math.cos(a) * 0.02, Y + Math.sin(b) * 0.042, z - Math.cos(b) * 0.038 * Math.cos(a) + Math.sin(a) * 0.02], [0, 0, 0], 0.03); } put(g, sph, mat('#ffe08a'), [x * 1.09, Y, z * 1.09], [0, 0, 0], 0.024); put(g, sph, mat('#9cc983'), [x * 0.99, Y - 0.035, z * 0.99], [0, -a, 0], [0.03, 0.02, 0.06]); } };
export function neckItem(i, c, A) {
  const g = new THREE.Group(), m = A ? softBy(mat(c), A) : mat(c), d = mat(new THREE.Color(c).multiplyScalar(0.86));
  if (i === 0) put(g, new THREE.TorusGeometry(0.4, 0.092, 12, 32), m, [0, 0.55, 0.05], [Math.PI / 2 - 0.13, 0, 0], [1, 1, 1.25]);
  if (i === 1) { for (const s of [1, -1]) { put(g, sph, m, [0.13 * s, 0.5, 0.5], [0, s * 0.25, s * 0.28], [0.13, 0.085, 0.05]); put(g, sph, d, [0.055 * s, 0.4, 0.53], [0, 0, s * 0.35], [0.04, 0.1, 0.02]); } put(g, sph, d, [0, 0.5, 0.53], [0, 0, 0], [0.05, 0.052, 0.045]); put(g, new THREE.TorusGeometry(0.4, 0.024, 8, 36), d, [0, 0.55, 0.05], [Math.PI / 2 - 0.13, 0, 0]); }
  if (i === 2) { const L = new THREE.LatheGeometry([[0.36, 0.6], [0.45, 0.5], [0.56, 0.28], [0.63, 0.04], [0.68, -0.14]].map((p) => new THREE.Vector2(...p)), 40, Math.PI * 0.42, Math.PI * 1.16), P = L.attributes.position; for (let k = 0; k < P.count; k++) { const a = Math.atan2(P.getZ(k), P.getX(k)), q = 1 + Math.sin(a * 13) * 0.03 * (0.62 - P.getY(k)); P.setX(k, P.getX(k) * q); P.setZ(k, P.getZ(k) * q); } L.computeVertexNormals(); soft(L, hem(0.55, -0.14), COL); put(g, L, m); put(g, new THREE.TorusGeometry(0.4, 0.05, 10, 36), d, [0, 0.55, 0.05], [Math.PI / 2 - 0.13, 0, 0]); }
  if (i === 3) { put(g, new THREE.TorusGeometry(0.41, 0.034, 8, 40), m, [0, 0.54, 0.05], [Math.PI / 2 - 0.13, 0, 0]); put(g, starGeo(0.085), glassStar('#ffe08a'), [0, 0.42, 0.55], [-0.1, 0, 0]); }
  if (i === 4) ring(g, 13, 0.43, 0.54, 0.05 * -1, [c, '#ffffff', c]);
  return g;
}
export function hatItem(i, c) {
  const g = new THREE.Group(), m = mat(c), w = mat('#fffaf0');
  if (i === 1) { put(g, new THREE.CylinderGeometry(0.012, 0.016, 0.14, 8), mat('#8fbf7c'), [0, 0.92, 0]); for (const s of [1, -1]) put(g, sph, mat('#a5d18d'), [0.085 * s, 1.0, 0], [0, 0, s * 0.45], [0.09, 0.022, 0.05]); }
  if (i === 2) { const T = new THREE.CatmullRomCurve3([[0, 0.76, 0], [0.02, 1.0, -0.02], [0.18, 1.14, -0.05], [0.36, 1.06, -0.04]].map((p) => new THREE.Vector3(...p))), q = new THREE.TubeGeometry(T, 24, 1, 20), P = q.attributes.position; for (let k = 0; k < P.count; k++) { const u = Math.floor(k / 21) / 24, C = T.getPointAt(u), r = 0.31 * (1 - u) ** 0.8 + 0.03; P.setXYZ(k, C.x + (P.getX(k) - C.x) * r, C.y + (P.getY(k) - C.y) * r, C.z + (P.getZ(k) - C.z) * r); } q.computeVertexNormals(); put(g, q, m); put(g, new THREE.TorusGeometry(0.31, 0.055, 10, 32), w, [0, 0.79, 0], [Math.PI / 2, 0, 0]); put(g, sph, w, [0.4, 1.03, -0.04], [0, 0, 0], 0.075); }
  if (i === 3) ring(g, 12, 0.33, 0.84, 0, [c, '#ffffff', '#ffc9d6']);
  if (i === 4) { const s = mat('#f3dca6'); put(g, new THREE.LatheGeometry([[0, 0.28], [0.14, 0.27], [0.24, 0.2], [0.27, 0.06], [0.3, 0.01], [0.5, -0.03], [0.51, -0.01], [0.3, 0.03]].map((p) => new THREE.Vector2(...p)), 40), s, [0, 0.8, 0], [-0.08, 0, 0]); put(g, new THREE.CylinderGeometry(0.275, 0.285, 0.07, 36, 1, true), m, [0, 0.865, 0], [-0.08, 0, 0]); }
  if (i === 5) { put(g, new THREE.ConeGeometry(0.19, 0.42, 28), m, [0, 1.03, 0]); for (let k = 0; k < 9; k++) { const a = k * 2.4, y = 0.05 + k * 0.03; put(g, sph, w, [Math.cos(a) * 0.19 * (1 - y / 0.42), 0.84 + y, Math.sin(a) * 0.19 * (1 - y / 0.42)], [0, 0, 0], 0.024); } put(g, sph, w, [0, 1.25, 0], [0, 0, 0], 0.055); }
  if (i === 6) { const s = mat('#ffd98a', { metalness: 0.45, roughness: 0.3 }); put(g, new THREE.CylinderGeometry(0.21, 0.19, 0.1, 30, 1, true), s, [0, 0.88, 0]); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; put(g, new THREE.ConeGeometry(0.07, 0.13, 12), s, [Math.cos(a) * 0.2, 0.98, Math.sin(a) * 0.2]); put(g, sph, mat(k % 2 ? '#ffffff' : c), [Math.cos(a) * 0.2, 1.05, Math.sin(a) * 0.2], [0, 0, 0], 0.03); } }
  return g;
}
export function dressBear(A, look) {
  const l = fixBear(look), j = A.j, c = BD[l[3]][1]; (A.gear || []).forEach((g) => g.removeFromParent()); A.gear = []; const on = (p, g) => { p.add(g); A.gear.push(g); };
  A.limb = [0.42, 0.3, 0.17, 0.2]; A.group.traverse((o) => { if (o.userData.fur) { o.material.color.set(FUR[l[0]][1]); o.userData.fur.material.color.set(FUR[l[0]][1]); } });
  A.scarf.forEach((o) => { o.visible = l[2] === 0; }); A.scarfM.color.set(c); A.scarfM.sheenColor.set('#ffffff'); if (l[2] && l[2] < 5) on(j.body, neckItem(l[2], c, A)); if (l[4]) on(j.head, hatItem(l[4], BD[l[5]][1]));
  if (l[1] < 2) { const g = new THREE.Group(), t = l[1] === 0; put(g, starGeo(t ? 0.17 : 0.1, t ? 0.03 : 0.03, t ? 0.055 : 0.035), glassStar('#ffdf8c'), t ? [0, 0.2, 0.545] : [0, 0.47, 0.6], [t ? 0.02 : 0.05, 0, 0]); const h = halos(1, 1); h.setMatrixAt(0, new THREE.Matrix4().makeScale(t ? 0.62 : 0.4, 0.4, 0.4).setPosition(0, t ? 0.2 : 0.47, t ? 0.6 : 0.66)); h.setColorAt(0, new THREE.Color('#ffd98a')); h.count = 1; g.add(h); on(j.body, g); }
}
/* 衣櫃的「圓圓」分頁 */
export function bearHTML(ui, L, ic) {
  const sw = (n, C) => `<div class="sw">${C.map(([nm, c], i) => `<button type="button" data-bn="${n}" data-i="${i}" style="--c:${c}" aria-label="${nm}" aria-pressed="${L[n] === i}"></button>`).join('')}</div>`, grid = (n, A) => `<div class="fits">${A.map(([nm, c], i) => `<button type="button" data-bn="${n}" data-i="${i}" aria-pressed="${L[n] === i}">${(n === 4 ? i : i < 5) ? `<img alt="" src="${shot(ui, n, i, BD[L[n === 2 ? 3 : 5]][1])}">` : '<i class="none"></i>'}<b>${nm}</b>${own(n, i) ? '' : `<span>${ic('star')}${c}</span>`}</button>`).join('')}</div>`;
  const k = lackBear(L), it = k && LIST[k][L[k]], d = it && it[1] - st.wealth();
  return `<h3>毛色</h3>${sw(0, FUR)}<h3>星星</h3><div class="seg">${BSTAR.map((n, i) => `<button data-bn="1" data-i="${i}" aria-pressed="${L[1] === i}">${n}</button>`).join('')}</div><h3>脖子</h3>${sw(3, BD)}${grid(2, NECK)}<h3>帽子</h3>${sw(5, BD)}${grid(4, BHAT)}${k ? `<div class="buy"><span>試穿中<b>${it[0]}</b></span>${d > 0 ? `<em>還差 ${d} 星光</em>` : `<button class="btn" data-bbuy="${k}">花 ${it[1]} 星光買下</button>`}</div>` : ''}`;
}
const shots = {}; const shot = (ui, n, i, c) => (shots[n + '|' + i + c] ||= ui.shot(n === 2 ? neckItem(i, c) : hatItem(i, c), 120, 100));
export const lackBear = (L) => [2, 4].find((k) => !own(k, L[k]));
export const buyBear = (L, k) => { const it = LIST[k][L[k]]; return st.unlock(bid(k, L[k]), it[1]) && it[0]; };
