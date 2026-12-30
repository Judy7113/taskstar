import * as THREE from 'three';
import { S as D, sdfMesh } from './sdf.js';
import { starGeo, ROW } from './actors.js';
import { glassStar } from './jar.js';
import { REGIONS, heightAt } from './terrain.js';
import { clamp, damp, lerp, smooth, pick, TAU, U, wait } from './util.js';
import { sfx } from './audio.js';

/* 開場短片：夜裡划船 → 流星落海 → 小島升起、天亮 → 鯨魚把「任務島」噴出來，字浮在海上，再劃過一道流星 */
const CAST = [
  { ch: '任', x: -3.35, top: '#fff0a6', mid: '#ffc93f', low: '#ff9d52', star: 0, sx: -1.32, sy: 0.12, rz: 0.07 },
  { ch: '務', x: 0, top: '#ffd9ee', mid: '#ff93bd', low: '#b98af2', star: 2, sx: 1.34, sy: 0.02, rz: -0.02 },
  { ch: '島', x: 3.35, top: '#d2fbec', mid: '#6fdcd0', low: '#5a9df0', star: 1, sx: -1.3, sy: 0.02, rz: -0.07 },
];
const N = 120, H = 3.75, UP = 3.4, POP = 7.7, END = 10.6, v = (x, y, z) => new THREE.Vector3(x, y, z);

/* 把字畫到畫布，算出每一點離筆畫邊緣多遠 */
function field(ch) {
  const c = document.createElement('canvas'); c.width = c.height = N; const q = c.getContext('2d', { willReadFrequently: true }); q.fillStyle = q.strokeStyle = '#fff'; q.lineJoin = q.lineCap = 'round'; q.lineWidth = { 任: 6.5, 務: 2, 島: 1.4 }[ch]; q.font = `${N * 0.8}px Huninn, "Noto Sans TC", "Microsoft JhengHei", sans-serif`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(ch, N / 2, N * 0.53); q.strokeText(ch, N / 2, N * 0.53);
  const d = q.getImageData(0, 0, N, N).data, on = (x, y) => x >= 0 && y >= 0 && x < N && y < N && d[(y * N + x) * 4 + 3] > 127, edge = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (on(x, y) && !(on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1))) edge.push(x, y);
  const f = new Float32Array(N * N); let top = N, bot = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let m = 1e9; for (let i = 0; i < edge.length; i += 2) { const a = edge[i] - x, b = edge[i + 1] - y, l = a * a + b * b; if (l < m) m = l; } const o = on(x, y); if (o) { top = Math.min(top, y); bot = Math.max(bot, y); } f[y * N + x] = (o ? -1 : 1) * Math.sqrt(m) * (H / N); }
  for (let k = 0; k < 2; k++) { const o = f.slice(); for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; f[i] = (o[i] * 4 + (o[i - 1] + o[i + 1] + o[i - N] + o[i + N]) * 2 + o[i - N - 1] + o[i - N + 1] + o[i + N - 1] + o[i + N + 1]) / 16; } }
  const at = (x, y) => { const u = clamp((x / H + 0.5) * N, 0, N - 1.01), w = clamp((0.5 - y / H) * N, 0, N - 1.01), i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, k = j * N + i; return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + N] * (1 - a) + f[k + N + 1] * a) * b; };
  return { at, top: (0.5 - top / N) * H, bot: (0.5 - bot / N) * H };
}
/* 珠光的字，上到下三段漸層，角落黏著一顆玻璃星星 */
function letter({ ch, top, mid, low, star, sx, sy }, mat, white) {
  const f = field(ch), T = new THREE.Color(top), M = new THREE.Color(mid), L = new THREE.Color(low), g = new THREE.Group(), Y = f.top + sy, sd = (p, q) => Math.hypot(p[0] - sx, p[1] - Y) - q;
  const puff = (p) => { const a = f.at(p[0], p[1]), k = clamp(-a / 0.15), z = 0.3 * Math.sqrt(1 - (1 - k) ** 2); return p[2] < 0 ? Math.max(a, -p[2] - 0.2) : Math.max(a, (p[2] - z) * 0.6); };
  const rim = (p) => { const a = Math.min(f.at(p[0], p[1]) - 0.13, sd(p, 0.5)) + 0.09, b = Math.abs(p[2]) - 0.02; return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - 0.09; };
  const m = new THREE.Mesh(sdfMesh(puff, [-1.8, f.bot - 0.1, -0.3], [1.8, f.top + 0.1, 0.42], 0.034, (p, n) => { const k = clamp((p[1] - f.bot) / (f.top - f.bot)); return (k > 0.5 ? M.clone().lerp(T, (k - 0.5) * 2) : L.clone().lerp(M, k * 2)).multiplyScalar(0.8 + 0.2 * clamp(n[2] + n[1] * 0.4)); }), mat), r = new THREE.Mesh(sdfMesh(rim, [-2.05, f.bot - 0.35, -0.2], [2.05, f.top + 0.85, 0.2], 0.05), white);
  r.position.z = -0.17; m.castShadow = r.castShadow = m.receiveShadow = true; g.add(m, r); const q = new THREE.Mesh(starGeo(0.52), glassStar(GEM[star])); q.position.set(sx, Y, 0.2); q.rotation.z = sx * 0.16; g.add(q); g.children.forEach((o) => { o.position.y += -f.bot - 0.12; }); return g;
}
const GEM = ['#ffd400', '#ff7fae', '#b9a2ff', '#7cc4ff', '#7fe6d6'];
/* 一道流星從「任」劃過「島」：越到前面越粗的珠光彩帶，尾巴灑著小星星 */
function comet(mat, wide) {
  const g = new THREE.Group(), W = wide, P = (k) => v(-W + k * W * 2, Math.sin(k * Math.PI * 0.86 + 0.12) * 1.05, -0.35), n = 90, m = 9, pos = [], col = [], idx = [], C = GEM.map((c) => new THREE.Color(c));
  for (const [j, c] of [C[1], C[0], C[4], C[3], C[2]].entries()) { const o = pos.length / 3; for (let i = 0; i <= n; i++) { const k = i / n, p = P(k), q = P(k + 0.01).sub(p).normalize(), N = v(-q.y, q.x, 0), w = 0.078 * Math.min(1, k * 1.5) ** 0.8, off = (2 - j) * w * 1.75; for (let a = 0; a <= m; a++) { const t = a / m * TAU; pos.push(p.x + N.x * (off + Math.cos(t) * w), p.y + N.y * (off + Math.cos(t) * w), p.z + Math.sin(t) * w * 1.3); col.push(c.r, c.g, c.b); } } for (let i = 0; i < n; i++) for (let a = 0; a < m; a++) { const e = o + i * (m + 1) + a, h = e + m + 1; idx.push(e, e + 1, h, h, e + 1, h + 1); } }
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); b.setIndex(idx); b.computeVertexNormals(); const M = mat.clone(); M.side = THREE.DoubleSide; const t = new THREE.Mesh(b, M); t.castShadow = true; g.add(t);
  const hd = new THREE.Mesh(starGeo(0.92), glassStar(GEM[0])); hd.position.copy(P(1)).add(v(0.12, -0.05, 0.12)); hd.rotation.z = -0.3; g.add(hd); g.hd = hd; g.tw = [0.07, 0.2, 0.36, 0.55, 0.74].map((k, i) => { const s = new THREE.Mesh(starGeo([0.17, 0.2, 0.24, 0.2, 0.26][i]), glassStar(GEM[(i + 1) % 5])); s.position.copy(P(k)).add(v(0, i % 2 ? 0.62 : -0.5 + k * 0.1, 0.2)); g.add(s); return s; }); g.n = idx.length; g.rb = t; return g;
}
function whale(mat) {
  const g = new THREE.Group(), skin = new THREE.Color('#4a86e0'), dark = new THREE.Color('#2f63c4'), belly = new THREE.Color('#fff4e2');
  const f = D.join(0.35, D.egg(0, 0, 0.1, 1.35, 1.08, 1.9), D.cap(0, 0.05, -1.3, 0, 0.75, -2.7, 0.5, 0.14), D.mirror((p) => D.cap(0.05, 0.78, -2.75, 0.95, 1.05, -3.2, 0.2, 0.12)([p[0], (p[1] - 0.8) * 1.6 + 0.8, p[2]]) * 0.8), D.mirror(D.cap(1.15, -0.35, 0.5, 1.95, -0.6, -0.1, 0.27, 0.14)));
  const m = new THREE.Mesh(sdfMesh(f, [-2.3, -1.4, -3.6], [2.3, 1.6, 2.3], 0.085, (p) => skin.clone().lerp(dark, smooth(0.2, 1.1, p[1]) * 0.6).lerp(belly, smooth(-0.1, -0.28, p[1] - p[2] * 0.06) * smooth(-1.6, -0.6, p[2]) * smooth(1.5, 1.2, Math.abs(p[0])))), mat); m.castShadow = m.receiveShadow = true; g.add(m);
  const blk = new THREE.MeshStandardMaterial({ color: '#1c1a2e', roughness: 0.15 }), wh = new THREE.MeshBasicMaterial({ color: '#fff' }), pk = new THREE.MeshStandardMaterial({ color: '#ff9aa8', roughness: 0.7 });
  for (const s of [1, -1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 16), blk); e.position.set(s * 1.05, 0.12, 1.28); const h = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), wh); h.position.set(s * 1.08, 0.19, 1.41); const c = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12).scale(1, 0.62, 0.4), pk); c.position.set(s * 0.98, -0.16, 1.47); c.rotation.y = s * 0.55; g.add(e, h, c); }
  const mo = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 24, Math.PI * 0.8).rotateZ(Math.PI * 1.1), blk); mo.position.set(0, 0.1, 1.96); g.add(mo); return g;
}
function boat() {
  const g = new THREE.Group(), M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, side: THREE.DoubleSide, ...o }), add = (q, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(q, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const red = M('#ee5a43'), wood = M('#b67d4e'), cream = M('#fff1d4'); add(new THREE.SphereGeometry(1, 36, 14, 0, TAU, Math.PI / 2, Math.PI / 2).scale(1.02, 0.66, 1.8), red, 0, 0.42); add(new THREE.TorusGeometry(1, 0.075, 10, 48).rotateX(Math.PI / 2).scale(1.02, 1, 1.8), cream, 0, 0.42); add(new THREE.CylinderGeometry(0.93, 0.93, 0.06, 36).scale(1, 1, 1.78), wood, 0, 0.17); add(new THREE.CylinderGeometry(0.04, 0.05, 2.7, 10), wood, 0, 1.6, 1.42);
  const flag = add(starGeo(0.24), new THREE.MeshStandardMaterial({ color: '#ffcf4a', roughness: 0.4, emissive: '#a86a00', emissiveIntensity: 0.5 }), 0, 3.12, 1.42), lamp = add(new THREE.SphereGeometry(0.17, 18, 14), new THREE.MeshStandardMaterial({ color: '#ffe2a0', emissive: '#ffb648', emissiveIntensity: 2.2 }), 0.42, 2.05, 1.42); add(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6).rotateZ(Math.PI / 2), wood, 0.22, 2.28, 1.42); const L = new THREE.PointLight('#ffc070', 9, 9, 1.4); L.position.set(0.2, 2.2, 1); g.add(L);
  const oars = [1, -1].map((s) => { const o = new THREE.Group(); o.position.set(s * 1.0, 0.55, -0.1); const a = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2, 8).rotateZ(Math.PI / 2).translate(s * 0.45, 0, 0), wood), b = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10).scale(1.4, 0.2, 0.8).translate(s * 1.5, 0, 0), cream); a.castShadow = b.castShadow = true; o.add(a, b); g.add(o); return { o, s }; }); return { g, flag, lamp, L, oars };
}
export class TitleStage {
  constructor(w) { this.w = w; this.list = []; this.T = -1; this.fired = 0; this.away = false; this.next = 5; this.jump = null; this.wy = -5; this.spout = 0; this.hidden = []; }
  async build() {
    const w = this.w, r = w.en.r, front = Math.max(...REGIONS.filter((g) => g.up > 0.5 && Math.abs(g.x) < 26).map((g) => g.z + g.r * 1.25)); this.Z = front + 8.5;
    await Promise.race([document.fonts?.load(`${N}px Huninn`, '任務島') ?? 0, new Promise((q) => setTimeout(q, 2500))]).catch?.(() => {});
    const e = new THREE.Scene(), sp = new THREE.SphereGeometry(20, 24, 16), c = [], A = new THREE.Color('#5fb4f0'), B = new THREE.Color('#ffffff'), G = new THREE.Color('#2f9db4'); for (let i = 0; i < sp.attributes.position.count; i++) { const y = sp.attributes.position.getY(i) / 20, k = y > 0 ? B.clone().lerp(A, y) : B.clone().lerp(G, Math.min(1, -y * 3)); c.push(k.r, k.g, k.b); } sp.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); e.add(new THREE.Mesh(sp, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }))); for (const [x, y, z, s] of [[7, 11, 8, 5], [-9, 8, 6, 3]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.6, 7.8), side: THREE.DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); e.add(p); }
    const pm = new THREE.PMREMGenerator(r); this.env = pm.fromScene(e, 0.02); pm.dispose(); const vinyl = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, iridescence: 0.7, iridescenceIOR: 1.55, envMap: this.env.texture, envMapIntensity: 0.42 }), white = new THREE.MeshPhysicalMaterial({ color: '#fffdf6', roughness: 0.4, clearcoat: 0.6, envMap: this.env.texture, envMapIntensity: 0.5, side: THREE.DoubleSide }), skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.25, envMap: this.env.texture, envMapIntensity: 0.4 }); this.mats = [vinyl, white, skin];
    for (const k of CAST) { const g = letter(k, vinyl, white); g.visible = false; w.scene.add(g); this.list.push({ g, ...k, st: 0, t: 0, y: 0, sq: 1, sv: 0, hop: 0, hv: 0, tw: 0 }); await new Promise((q) => setTimeout(q)); }
    this.arc = comet(vinyl, w.en.w / w.en.h < 0.8 ? 4.2 : 4.9); this.arc.visible = false; w.scene.add(this.arc); this.wh = whale(skin); this.wh.visible = false; w.scene.add(this.wh); this.bo = boat(); w.scene.add(this.bo.g); this.star = new THREE.Mesh(starGeo(0.55), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.1, 1.4) })); this.star.visible = false; w.scene.add(this.star);
    w.bear.seat = true; w.player.a.play('sit'); w.bear.a.play('sit'); this.bp = v(0, 0, this.Z + 5); this.lay();
  }
  lay() { const a = innerWidth / innerHeight; this.nar = a < 0.8; this.D = Math.max(12.5, (this.nar ? 5.8 : 8.9) / (0.384 * a)); this.side = this.nar ? v(0, 0, this.Z + 7.3) : v(Math.min(7.2, 0.384 * a * (this.D - 1.5) - 1.9), 0, this.Z + 1.6); }
  /* 第一次來看完整版，回來的人從鯨魚開始 */
  begin(full) { const w = this.w; if (matchMedia('(prefers-reduced-motion: reduce)').matches) full = false; this.T = full ? 0 : 6.4; this.lift(full ? -13 : 0); w.sky.tod = full ? 2.2 : 7.2; this.ev = [[1.9, () => { this.star.visible = true; }], [UP, () => { this.star.visible = false; const p = v(0, 0.4, 0); w.fx.sparkle(p, 60, '#ffe08a', 13); w.fx.puff(p, 22, 6, '#ffeec2'); w.shake = 0.5; w.quake = 3; sfx('impact'); sfx('rumble'); w.bear.a.play('openarms', 2, 'sit'); w.player.a.play('star', 2.4, 'sit'); }], [6.6, () => { this.wh.visible = true; this.wy = 0.12; this.wx = 0; w.fx.water(v(0, 0.2, this.Z - 3.4), 40, 5); sfx('splash'); }], ...CAST.map((_, i) => [POP + i * 0.5, () => { const l = this.list[i]; l.st = 1; l.t = 0; l.g.visible = true; this.spout = 0.35; sfx('throw'); sfx('splash'); }]), [END - 0.5, () => { this.wy = -5; w.fx.sparkle(v(0, 3, this.Z + 0.6), 60, '#ffd95e', 6); sfx('done'); this.arcT = 0; this.arc.visible = true; this.list.forEach((l, i) => wait(i * 0.13, () => { l.hv = 5.5; })); w.bear.a.play('cheer', 2.4, 'sit'); w.player.a.play('clap', 2.4, 'sit'); }], [END, () => w.ui.titleIn()]].filter((q) => q[0] >= this.T); }
  lift(y) { const w = this.w; this.ly = y; for (const o of [w.terrain.mesh, w.grass.group, w.flora.group]) o.position.y = y; for (const it of w.builder.items.values()) it.g.visible = y > -3.5; for (const it of w.builder.items.values()) it.g.position.y = it.d.y + (it.bp.flat ? 0.01 : 0) + y; w.water.u.uLift.value = y; const on = y > -0.02; for (const n of w.npcs) n.a.group.visible = on; for (const s of w.shells) s.m.visible = on; }
  skip() { if (this.T >= END || this.T < 0) return; this.ev = []; this.T = END; this.lift(0); this.star.visible = false; this.w.quake = 0; this.w.sky.tod = 9; this.list.forEach((l) => { l.st = 2; l.g.visible = true; l.hv = 5; }); this.bp.copy(this.side); this.arcT = 0; this.arc.visible = true; this.wh.visible = true; this.wy = -5; this.w.ui.titleIn(); }
  tap(cam, x, y) {
    if (this.away) return this.hurry();
    if (this.T < END) return this.skip(); const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(x, y), cam); for (const l of this.list) if (r.intersectObject(l.g, true).length) { l.hv = 7; l.sv = -5; l.tw = (Math.random() - 0.5) * 1.4; sfx('jump'); this.w.fx.water(l.g.position.clone().setY(0.2), 16, 3.4); this.w.water.ripple(l.g.position.x, l.g.position.z, 1); return; }
    const q = this.bo.g.position.clone().setY(1.4).project(cam); if (Math.hypot(q.x - x, q.y - y) < 0.24) { this.w.bear.a.play('wave', 1.6, 'sit'); this.w.fx.love(this.w.bear.p.clone().setY(this.w.bear.p.y + 1.6), 6); } else if (!this.jump) this.next = 0;
  }
  view() {
    if (this.away) return this.chase();
    const T = this.T, D = this.D, a = Math.sin(U.uTime.value * 0.2) * 0.07, q = smooth(3.1, 6.6, T), b = this.bp, z = this.Z, t0 = Math.max(0, T);
    const A = v(5.6 - t0 * 0.25, 1.5 + t0 * 0.05, z + 1.6 + t0 * 0.55), B = v(Math.sin(a) * D, this.nar ? 8.5 : 4.3, z + Math.cos(a) * D), la = v(b.x - 0.4, 1.5 + smooth(1.6, 3, T) * 0.35, b.z - 0.2 - smooth(1.8, 3, T) * 1.6), lb = v(0, this.nar ? -4.4 : 0.72, z); return { pos: A.lerp(B, q), look: la.lerp(lb, q), focus: T < 5 ? v(b.x, 0.5, b.z) : v(0, 0.5, z) };
  }
  update(dt) {
    if (this.T < 0) return; const w = this.w, P = w.player, B = w.bear, Z = this.Z, t = U.uTime.value, sw = (x, z) => Math.sin(t * 1.3 + x * 0.5) * 0.09 + Math.sin(t * 0.9 + z * 0.7) * 0.06; this.T += dt; const T = this.T; if ((this.rs = (this.rs || 0) - dt) < 0) { this.rs = 0.5; this.lay(); }
    while (this.ev.length && this.ev[0][0] <= T) this.ev.shift()[1]();
    if (this.ly < 0) { const k = smooth(UP + 0.1, 6.9, T); this.lift(k >= 1 ? 0 : -13 * (1 - k)); if (k > 0.25 && k < 0.98) for (let i = 0; i < 2; i++) { const a = Math.random() * Math.PI, R = 15 + Math.random() * 4; w.fx.water(v(Math.cos(a) * R, 0.2, Math.sin(a) * R), 3, 6); } }
    if (!this.away) { if (w.sky.tod < 9) w.sky.tod = T < UP + 0.5 ? w.sky.tod : Math.min(9, Math.max(w.sky.tod, lerp(2.2, 9, smooth(UP + 0.3, 8, T)))); }
    if (this.star.visible) { const k = clamp((T - 1.9) / (UP - 1.9)), p = v(-10, 34, -30).lerp(v(0, 0, 0), k * k * 0.6 + k * 0.4); this.star.position.copy(p); this.star.rotation.set(t * 5, t * 6, 0); this.star.scale.setScalar(1.6); for (let i = 0; i < 2; i++) w.fx.stars.add({ p: p.clone().add(v(Math.random() - 0.5, Math.random() - 0.5, 0)), v: v(1.5, 1.5, -0.6), life: 0.9, s: 1.6 + Math.random() * 1.6, c: '#ffe08a', lum: 3 }); }
    // 小船
    const bo = this.bo; if (this.away) this.sail(dt, sw); else {
      const row = t * 2.6, mv = T < 7 ? 1 : 0.25; if (T > 3.6) this.bp.lerp(this.side, 1 - Math.exp(-dt * 0.9)); else this.bp.x = Math.sin(T * 0.5) * 0.4; bo.g.position.set(this.bp.x, sw(this.bp.x, this.bp.z), this.bp.z); const face = T < 5 ? Math.PI : this.nar ? 0.4 : -0.62; this.byaw = this.byaw === undefined ? face : damp(this.byaw, face, 1.1, dt); bo.g.rotation.set(Math.sin(t * 1.1) * 0.04, this.byaw, Math.sin(t * 1.5) * 0.05, 'YXZ');
      bo.oars.forEach(({ o, s }) => { o.rotation.set(0, s * Math.cos(row) * 0.45 * mv, -s * (0.32 + Math.sin(row) * 0.2 * mv)); }); if (mv === 1 && (this.rp = (this.rp || 0) - dt) < 0) { this.rp = 1.2; for (const s of [1, -1]) w.water.ripple(this.bp.x + s * 2, this.bp.z, 0.7); }
    }
    bo.flag.rotation.y = t * 1.2; bo.L.intensity = 2 + U.uNight.value * 22; bo.lamp.material.emissiveIntensity = 0.5 + U.uNight.value * 2.4;
    bo.g.updateMatrixWorld(); const put = (m, x, y, z, c) => { m.p.copy(bo.g.localToWorld(v(x, y, z))); m.yaw = this.byaw + (c || 0); }; if (!this.off?.B) put(B, 0, 0.42, -0.62); if (!this.off?.P) put(P, 0, 0.42, 0.62); w.sync(B); B.sp = 0; if (T > END && !this.away && Math.random() < dt * 0.28) { const [m, p] = pick([[B, 'wave'], [B, 'clap'], [P, 'wave'], [P, 'cheer'], [B, 'cheer']]); if (m.a.pose === 'sit') m.a.play(p, 2, 'sit'); }
    // 鯨魚
    const W = this.wh, hole = () => W.localToWorld(v(0, 1.1, 0.55)); if (W.visible) {
      if (this.jump) { const j = this.jump; j.t += dt / 2.5; const k = j.t, y = -3.4 + Math.sin(k * Math.PI) * 6.6, vy = Math.cos(k * Math.PI); W.position.set(j.s * (5.5 - k * 11), y, Z - 6.5); W.rotation.set(-vy * 0.95, -j.s * 1.25, 0); if (y > -0.6 !== j.up) { j.up = y > -0.6; const x = W.position.x; w.fx.water(v(x, 0.2, Z - 6), 46, 6); w.water.ripple(x, Z - 6, 1); sfx('splash'); if (!j.up) this.list.forEach((l) => { l.sv -= 1.4; }); } if (k > 0.35 && !j.sp) { j.sp = 1; this.spout = 0.5; } if (k >= 1) { this.jump = null; W.position.y = -6; } }
      else { this.wyy = damp(this.wyy ?? -5, this.wy, this.wy < -1 ? 0.9 : 3.4, dt); W.position.set(0, this.wyy + sw(0, 0), Z - 3.6); W.rotation.set(this.wy < -1 ? 0.35 : -0.16 + Math.sin(t * 2) * 0.05, Math.sin(t * 0.7) * 0.15, 0); if (T > END && !this.away && (this.next -= dt) < 0) { this.next = 6 + Math.random() * 5; this.jump = { t: 0, s: Math.random() < 0.5 ? 1 : -1, up: false }; } }
      W.updateMatrixWorld(); if (this.spout > 0) { this.spout -= dt; w.fx.water(hole(), 5, 6.5); }
    }
    // 三個字
    this.list.forEach((l, i) => {
      if (!l.st) return; l.t += dt; const g = l.g; if (this.away) l.px = damp(l.px ?? l.x, [-8.2, -4.7, 5.6][i], 1.5, dt); const x = l.px ?? l.x, fy = sw(x, Z) - 0.16; if (l.st === 1) { const k = clamp(l.t / 1.15), e = smooth(0, 1, k), h = hole(); g.position.set(lerp(h.x, x, e), lerp(h.y, fy, k) + Math.sin(k * Math.PI) * 4.6, lerp(h.z, Z, e)); g.scale.setScalar(0.12 + 0.88 * smooth(0, 0.8, k)); g.rotation.set(0, (1 - e) * 7, (1 - k) * (i - 1) * 1.2); if (k >= 1) { l.st = 2; l.sv = -7; w.fx.water(v(x, 0.2, Z + 0.4), 34, 5.4); w.water.ripple(x, Z, 1); w.shake = Math.max(w.shake, 0.16); sfx('splash'); sfx('pick', i + 1); } return; }
      l.hv -= 19 * dt; l.hop += l.hv * dt; if (l.hop <= 0) { if (l.hv < -2) { l.sv -= 5; w.fx.water(v(x, 0.15, Z + 0.4), 12, 3); w.water.ripple(x, Z, 0.9); } l.hop = 0; l.hv = 0; } l.sv += ((1 - l.sq) * 150 - l.sv * 7) * dt; l.sq = clamp(l.sq + l.sv * dt, 0.6, 1.35); l.tw *= Math.exp(-2.4 * dt); if (!this.away && T > END + 1 && Math.random() < dt * 0.13) l.hv = 4 + Math.random() * 2;
      g.position.set(x, fy + l.hop, Z + [0.35, 0, 0.35][i]); g.scale.set(1 / Math.sqrt(l.sq), l.sq, 1 / Math.sqrt(l.sq)); g.rotation.set(-0.06 + Math.sin(t * 1.1 + i) * 0.03, -x * 0.045 + l.tw + Math.sin(t * 0.8 + i * 2) * 0.07, l.rz + Math.sin(t * 1.25 + i * 1.4) * 0.045);
    });
    // 流星彩帶：從左邊劃出來，星星停在「島」的上面
    const R = this.arc; if (R.visible) { this.arcT += dt; const k = smooth(0, 1.1, this.arcT); R.rb.geometry.setDrawRange(0, Infinity); if (this.away) this.arcY = damp(this.arcY ?? 0, 9, 0.9, dt); R.position.set((k - 1) * 9, 3.85 + (1 - k) * 2.2 + Math.sin(t * 1.1) * 0.07 + (this.arcY || 0), Z - 0.35); R.rotation.z = Math.sin(t * 0.8) * 0.018; R.scale.setScalar(0.2 + 0.8 * k); R.hd.rotation.set(Math.sin(t * 1.3) * 0.12, Math.sin(t * 0.9) * 0.45, -0.3 + Math.sin(t * 1.7) * 0.08); R.tw.forEach((q, i) => { q.rotation.set(0, Math.sin(t * 1.1 + i) * 0.7, t * 0.25 * (i % 2 ? 1 : -1)); q.scale.setScalar(0.85 + 0.25 * Math.sin(t * 2.2 + i * 2)); }); }
  }
  /* 找一塊好靠岸的沙灘 */
  shore() { let best = null; for (let x = -7; x <= 7; x += 1) { let z = this.Z - 2; while (z > -10 && heightAt(x, z) < 0) z -= 0.2; if (![1.2, 2.2, 3.4, 5].every((d) => { const h = heightAt(x, z - d); return h > 0.05 && h < 2.4; })) continue; const s = -z + Math.abs(x) * 0.5; if (!best || s < best.s) best = { x, z, s }; } best ||= { x: 0, z: this.Z - 8 }; const h = (s) => Math.min(heightAt(best.x + s * 1.5, best.z - 2.3), heightAt(best.x + s * 1.5, best.z - 1.6)); best.sd = h(1) >= h(-1) ? 1 : -1; return best; }
  slope(x, z) { return Math.atan(Math.max(0, heightAt(x, z - 1.4) - Math.max(-0.1, heightAt(x, z))) / 1.4); }
  /* 上島：三個字往兩旁讓開，圓圓划著船繞一個彎，從中間穿過去靠岸 */
  leave(done) {
    if (this.away) return; this.byaw ??= Math.PI; const w = this.w, q = this.shore(), b = this.bp.clone().setY(0), f = v(Math.sin(this.byaw), 0, Math.cos(this.byaw)), sg = b.x >= 0 ? 1 : -1, Z = this.Z; this.done = done; this.away = true; this.to = q; this.jump = null; this.wy = -5; this.off = {};
    const pts = this.nar ? [b, b.clone().addScaledVector(f, 1.1), v(b.x + 0.5, 0, Z + 8.6), v(-0.5, 0, Z + 6.4)] : [b, b.clone().addScaledVector(f, 2.0), v(b.x * 0.42, 0, Z + 4.7), v(sg * 0.7, 0, Z + 3.4)]; this.path = new THREE.CatmullRomCurve3([...pts, v(0, 0, Z + 0.4), v(lerp(0, q.x, 0.45), 0, Z - 3.4), v(q.x, 0, q.z + 2.6), v(q.x, 0, q.z + 0.1)], false, 'centripetal'); this.len = this.path.getLength(); this.m = { s: 0, v: 0, ph: 0.62, t: 0, a: 0, pt: 0, pv: 0, rl: 0, roll: 0, dr: false, yaw: this.byaw }; this.cp = null;
    this.list.forEach((l, i) => wait(0.1 + i * 0.12, () => { l.hv = 5; l.tw = (i - 1) * 0.9; sfx('jump'); })); w.bear.a.play('row', 99); w.player.a.play('cheer', 1.3, 'sit'); wait(2.6, () => this.T >= 0 && !this.off.P && w.player.a.play('bow1', 1.8, 'sit')); if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.hurry();
  }
  /* 一槳一槳：入水時推、出水後靠慣性滑，水的阻力讓它慢慢慢下來 */
  sail(dt, sw) {
    const m = this.m, w = this.w, g = this.bo.g, t = U.uTime.value, left = this.len - m.s; m.t += dt; const rowing = left > 3.4 && !m.beach; if (rowing || m.ph % 1 > 0.02 && !m.beach) m.ph += dt / 1.42; const u = m.ph % 1, dr = u < 0.4 && rowing, k = u < 0.4 ? -Math.cos(u / 0.4 * Math.PI) : Math.cos((u - 0.4) / 0.6 * Math.PI), thr = dr ? Math.sin(u / 0.4 * Math.PI) * 17.5 : 0; ROW.k = k; ROW.d = dr ? 1 : 0; m.a = thr - m.v * 0.92; m.v = Math.max(0, m.v + m.a * dt); if (left < 3.4) m.v = Math.min(m.v, 1.35 + left * 0.95); if (!m.beach) m.v = Math.max(m.v, left < 3.4 ? 1.3 : 0); m.s = Math.min(this.len, m.s + (m.beach ? 0 : m.v * dt));
    const c = clamp(m.s / this.len), p = this.path.getPointAt(c), d = this.path.getTangentAt(c), yaw = Math.atan2(d.x, d.z); let dy = Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw)); const turn = dy * Math.min(1, dt * 7); m.yaw += turn; this.byaw = m.yaw; m.rl = damp(m.rl, clamp(turn / Math.max(dt, 0.004) * 0.13, -0.13, 0.13), 4, dt);
    m.pv += ((-m.a * 0.0062 - (m.beach ? 0.05 : 0)) - m.pt) * 46 * dt - m.pv * 5.5 * dt; m.pt += m.pv * dt; const sl = this.slope(p.x, p.z), gy = heightAt(p.x, p.z) + 0.3, y = Math.max(sw(p.x, p.z) - 0.02, gy); m.y = m.y === undefined ? g.position.y : damp(m.y, y, 9, dt); this.bp.copy(p); g.position.set(p.x, m.y, p.z); const calm = m.beach ? 0.15 : 1; m.sl = damp(m.sl || 0, sl, 7, dt); g.rotation.set(m.pt - m.sl + Math.sin(t * 1.1) * 0.025 * calm, m.yaw, m.rl + Math.sin(t * 1.5) * 0.035 * calm, 'YXZ');
    // 槳：划水時壓進水裡往後推，回來時抬高
    m.dip = damp(m.dip ?? 0.3, m.beach || left < 2.4 ? -0.25 : dr ? 0.36 : 0.04, 13, dt); this.bo.oars.forEach(({ o, s }) => { o.rotation.set(0, s * 0.55 * (m.beach ? 0.4 : k), -s * m.dip); }); g.updateMatrixWorld(); const tip = (s) => this.bo.oars[s > 0 ? 0 : 1].o.localToWorld(v(s * 1.6, 0, 0));
    if (dr !== m.dr) { m.dr = dr; for (const s of [1, -1]) { const q = tip(s); w.water.ripple(q.x, q.z, dr ? 0.8 : 0.6); w.fx.water(q.setY(0.1), dr ? 5 : 8, dr ? 1.7 : 2.2); } sfx(dr ? 'paddle' : 'stroke'); }
    if (!dr && u < 0.75 && rowing && Math.random() < dt * 22) w.fx.water(tip(Math.random() < 0.5 ? 1 : -1), 1, 0.3); if (!m.beach && m.v > 1.6 && (m.wk = (m.wk || 0) - dt * m.v) < 0) { m.wk = 1.25; const q = g.localToWorld(v(0, 0, -1.7)); w.water.ripple(q.x, q.z, 0.55); const r = g.localToWorld(v(0, 0.12, 1.75)); w.fx.water(r, 3, 1.1); }
    if (left < 0.05 && !m.beach) { m.beach = m.t; m.pv = -0.75; w.shake = 0.12; sfx('land'); sfx('sand'); w.fx.puff(g.localToWorld(v(0, 0, 1.7)), 12, 1.3, '#f3deb0'); w.bear.a.play('cheer', 1.2, 'sit'); w.player.a.play('cheer', 0.9, 'sit'); }
    if (m.beach) { const e = m.t - m.beach, x = this.to.x, z = this.to.z - 2.7, go = (K, M, at, gx, gz) => { const h = this.off[K]; if (e > at && !h) { this.off[K] = { a: M.p.clone(), t: 0 }; M.a.play('star', 0.62, 'idle'); sfx('jump'); } if (h && !h.end) { h.t = Math.min(1, h.t + dt / 0.68); const b = v(gx, heightAt(gx, gz), gz); M.p.lerpVectors(h.a, b, h.t); M.p.y += Math.sin(h.t * Math.PI) * 1.05; M.yaw = Math.PI; if (h.t >= 1) { h.end = 1; sfx('land'); w.fx.puff(b, 7, 0.7, '#f3deb0'); if (!m.kick) m.kick = m.pv += 0.3; } } }; go('P', w.player, 0.5, x, z); go('B', w.bear, 1.0, x + this.to.sd * 1.5, z + 0.1); if (e > 1.85) this.finish(); }
  }
  finish() { const f = this.done; this.done = null; f?.(this.to.x, this.to.z - 2.7, this.to.sd); }
  /* 趕時間的人點一下就直接到岸上 */
  hurry() { if (this.hur || !this.done) return; this.hur = true; const w = this.w; w.ui.fade(true); wait(0.6, () => { if (this.done) { const g = this.bo.g; g.position.set(this.to.x, heightAt(this.to.x, this.to.z + 0.1) + 0.3, this.to.z + 0.1); g.rotation.set(-0.05 - this.slope(this.to.x, this.to.z + 0.1), Math.PI, 0, 'YXZ'); w.camPos.set(this.to.x + 3, 5, this.to.z + 6); this.finish(); } w.ui.fade(false); }); }
  /* 鏡頭先目送小船轉彎，再跟到船的斜後方，一起看著小島靠近 */
  chase() {
    const m = this.m, b = this.bo.g.position, w = this.w, f = v(Math.sin(m.yaw), 0, Math.cos(m.yaw)), n = this.nar ? 1.35 : 1, q = smooth(0.5, 3.6, m.t), e = smooth(5, 0, this.len - m.s), pos = v(b.x + (this.nar ? 2.8 : 4.3) + e * 0.6, 2.5 * n + e * 0.7, b.z + 5.3 * n), look = v(b.x, 1.15, b.z).addScaledVector(f, 1.6 * q); if (!this.cp) { this.cp = w.camPos.clone(); this.cl = w.camLook.clone(); this.c0 = this.cp.clone(); this.l0 = this.cl.clone(); } this.cp.lerpVectors(this.c0, pos, q); this.cl.lerpVectors(this.l0, look, smooth(0, 1.8, m.t)); return { pos: this.cp.clone(), look: this.cl.clone(), focus: v(b.x, 0.5, b.z) };
  }
  /* keep：小船留在沙灘上 */
  dispose(keep) { this.T = -1; const at = this.bo.g.position.clone(); const w = this.w; w.bear.seat = false; for (const o of [...this.list.map((l) => l.g), this.arc, this.wh, ...(keep ? [] : [this.bo.g]), this.star]) { w.scene.remove(o); o.traverse((q) => { q.geometry?.dispose(); q.material?.dispose?.(); }); } this.env.dispose(); this.list = []; return at; }
}
