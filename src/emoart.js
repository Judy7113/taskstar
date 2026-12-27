import * as THREE from 'three';
import { makePlayer, makeCritter } from './actors.js';
import { dressBear } from './bearwear.js';
import { starGeo } from './shapes.js';
import { glassStar } from './jar.js';
import { bubbleMat } from './extras.js';
import * as st from './state.js';
import { TAU, wait } from './util.js';

const N = 8, PX = 168, PI = Math.PI, LUT = Uint8ClampedArray.from({ length: 256 }, (_, i) => 255 * (i / 255) ** (1 / 2.2));
/* 動作小圖：用你現在的穿搭擺出那個動作，拍成八格連續圖，按鈕上就會動 */
export class EmoteArt {
  constructor(w) { this.w = w; this.cache = {}; this.queue = []; }
  async stage() {
    if (this.sc) return; const sc = this.sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#ffffff', '#e8d6bd', 2.3)); const l = new THREE.DirectionalLight('#fff2da', 2.5); l.position.set(3, 6, 5); sc.add(l); this.cam = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
    this.man = makePlayer(st.S.look); this.bear = makeCritter({ kind: 'bear', shells: 7 }); this.prop = new THREE.Group(); sc.add(this.man.group, this.bear.group, this.prop); this.rt = new THREE.WebGLRenderTarget(PX, PX, { samples: 4 }); this.px = new Uint8Array(PX * PX * 4); const r = this.w.en.r;
    const lam = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, side: THREE.DoubleSide, ...o }), sph = new THREE.SphereGeometry(1, 16, 12); const grp = (f, n) => [...Array(n)].map((_, i) => { const g = new THREE.Group(); f(g, i); return g; }), ball = (g, m, p, s) => { const o = new THREE.Mesh(sph, m); o.position.set(...p); Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); g.add(o); return o; };
    this.P = {
      fly: grp((g, i) => { const m = lam(['#ffb25e', '#ff9dbb', '#7fb2ff', '#ffe07a', '#b9a2f2'][i % 5]); g.userData.w = [1, -1].map((s) => { const q = new THREE.Group(); ball(q, m, [0.13 * s, 0, 0.03], [0.13, 0.012, 0.1]); ball(q, m, [0.1 * s, 0, -0.1], [0.09, 0.012, 0.07]); g.add(q); return q; }); ball(g, lam('#4a3a44'), [0, 0, 0], [0.02, 0.02, 0.11]); }, 5),
      petal: grp((g, i) => ball(g, lam(['#ffc9da', '#fff4f0', '#ffe0a8'][i % 3]), [0, 0, 0], [0.085, 0.015, 0.055]), 14), bubble: grp((g, i) => { const o = new THREE.Mesh(sph, this.bm ||= bubbleMat()); o.scale.setScalar(0.09 + (i % 4) * 0.045); g.add(o); }, 9), spark: grp((g) => g.add(new THREE.Mesh(starGeo(0.1), lam('#ffe08a', { emissive: '#ffc04a', emissiveIntensity: 0.7 }))), 12), star: grp((g) => g.add(new THREE.Mesh(starGeo(0.24, 0.05, 0.07), glassStar('#ffd977'))), 1), heart: grp((g) => { const o = new THREE.Mesh(this.w.fx.hearts.m.geometry, lam('#ff8fa3')); g.add(o); }, 4),
      crab: grp((g) => { const m = lam('#ff8c6b'); ball(g, m, [0, 0.13, 0], [0.2, 0.12, 0.14]); for (const s of [1, -1]) { ball(g, m, [0.25 * s, 0.24, 0.06], [0.08, 0.1, 0.06]); ball(g, lam('#fff'), [0.07 * s, 0.29, 0.06], 0.04); ball(g, lam('#33262c'), [0.07 * s, 0.295, 0.092], 0.02); for (let i = 0; i < 3; i++) ball(g, m, [0.2 * s, 0.04, -0.09 + i * 0.09], [0.08, 0.025, 0.025]); } }, 2),
    }; for (const k in this.P) this.P[k].forEach((o) => { this.prop.add(o); o.visible = false; });
    try { await r.compileAsync(sc, this.cam); } catch { /* 直接畫也可以 */ }
  }
  pose(a, f) {
    const M = this.man, B = this.bear, s = f / N; M.group.visible = !!a.p; B.group.visible = !!a.b; const T = a.T || 1.3, ph = s * TAU; M.group.rotation.set(0, 0, 0, 'YXZ'); M.group.position.set(0, 0, 0); B.group.position.set(0, 0, 0); B.group.rotation.set(0, 0, 0);
    if (a.p && a.b) { const L = a.as; if (L === 'lift') { M.group.position.y = 1.62 + Math.abs(Math.sin(ph / 2)) * 0.3; } else if (L === 'ride') { M.group.position.set(0, a.y || 1.36, -0.1); M.group.rotation.y = B.group.rotation.y = 0.5; } else if (L === 'back') { B.group.position.x = -0.42; M.group.position.x = 0.32; B.group.rotation.y = -1.25; M.group.rotation.y = 1.25; } else if (L === 'twirl') { for (const [o, q] of [[M, 0], [B, PI]]) { o.group.position.set(Math.cos(ph + q) * 0.55, 0, Math.sin(ph + q) * 0.55); o.group.rotation.y = -ph - q - PI / 2; } } else { const d = a.d || 0.52; B.group.position.x = -d; M.group.position.x = d; B.group.rotation.y = a.side ? 0 : 1.05; M.group.rotation.y = a.side ? 0 : -1.05; } } else if (a.p) M.group.rotation.y = a.spin ? ph : a.yaw ?? -0.25; else B.group.rotation.y = 0.25;
    if (a.flat) { M.group.rotation.set(-PI / 2, PI / 2 + 0.25, 0, 'YXZ'); M.group.position.set(0.62, 0.2, 0); }
    for (const [A, p] of [[M, a.p], [B, a.b]]) { if (!p) continue; if (A.pose !== p || !f) { A.play(p); A.t = A.t0 = 0; A.blink = 99; for (let i = 0; i < 16; i++) A.update(0.045); } else for (let i = 0; i < 3; i++) A.update(T / N / 3); A.group.updateMatrixWorld(true); }
    for (const k in this.P) this.P[k].forEach((o, i) => { o.visible = k === a.x; if (!o.visible) return; const n = this.P[k].length, q = i / n * TAU; if (k === 'fly') { const t = q + ph / n; o.position.set(Math.cos(t) * 0.72, 0.75 + (i % 3) * 0.3 + Math.sin(ph + i) * 0.06, Math.sin(t) * 0.6 + 0.15); o.rotation.set(0.7, -t, 0); o.userData.w.forEach((g, j) => { g.rotation.z = (j ? -1 : 1) * (0.25 + Math.sin(ph * 2 + i) * 0.75); }); } else if (k === 'star') { o.position.set(0, 1.62 + Math.sin(ph) * 0.03, 0.12); o.rotation.set(0, Math.sin(ph) * 0.5, 0); } else if (k === 'crab') { o.position.set(-0.55 + i * 1.05 + Math.sin(ph + i) * 0.1, 0, 0.55); o.rotation.z = Math.sin(ph * 2) * 0.08; } else if (k === 'heart') { const u = (s + i / n) % 1; o.position.set(0.3 + Math.sin(i * 2 + u * 4) * 0.12 + u * 0.35, 0.75 + u * 0.85, 0.4); o.scale.setScalar(1.5 * Math.sin(u * PI)); } else if (k === 'bubble') { const u = (s + i / n) % 1; o.position.set(0.15 + u * 0.75, 0.72 + u * 0.85 + Math.sin(i * 3) * 0.16, 0.45 + Math.cos(i * 5) * 0.2); } else { const u = (s + i / n) % 1, t = i * 2.4 + u * 2.4; o.position.set(Math.cos(t) * 0.72, 0.1 + u * 1.55, Math.sin(t) * 0.6 + 0.1); o.rotation.set(t, t * 1.3, 0); o.scale.setScalar(Math.sin(u * PI)); } });
    const two = a.p && a.b, tall = a.as === 'lift' || a.as === 'ride', c = a.flat ? [0, 0.35, 4.6] : tall ? [0, a.as === 'lift' ? 1.5 : 1.3, a.as === 'lift' ? 7.6 : 6] : two ? [0, 0.78, 5.6] : a.b ? [0, 0.84, 5.4] : [0, a.x ? 0.82 : 0.72, a.x ? 4.6 : 4.1]; this.cam.position.set(0, c[1] + 0.45, c[2]); this.cam.lookAt(0, c[1], 0);
  }
  snap(ctx, f) {
    const r = this.w.en.r, old = r.getRenderTarget(), ca = r.getClearAlpha(), au = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.setClearAlpha(0); r.setRenderTarget(this.rt); r.clear(); r.render(this.sc, this.cam); r.readRenderTargetPixels(this.rt, 0, 0, PX, PX, this.px); r.setRenderTarget(old); r.setClearAlpha(ca); r.shadowMap.autoUpdate = au;
    const im = (this.im ||= ctx.createImageData(PX, PX)), D = im.data, S = this.px; for (let y = 0; y < PX; y++) { let i = (PX - 1 - y) * PX * 4, o = y * PX * 4; for (let x = 0; x < PX; x++, i += 4, o += 4) { D[o] = LUT[S[i]]; D[o + 1] = LUT[S[i + 1]]; D[o + 2] = LUT[S[i + 2]]; D[o + 3] = S[i + 3]; } } ctx.putImageData(im, f * PX, 0);
  }
  /* 把畫布塞進按鈕；第一格先全部畫好，再慢慢補上其他格 */
  async fill(btns) {
    const key = st.S.look.join() + '|' + st.S.bearLook.join(), run = (this.run = (this.run || 0) + 1); if (key !== this.key) { this.cache = {}; this.key = key; this.dirty = true; } await this.stage(); if (run !== this.run) return; if (this.dirty) { this.dirty = false; this.man.dress(st.S.look); dressBear(this.bear, st.S.bearLook); this.bear.group.traverse((q) => { if (q.material?.blending === THREE.AdditiveBlending) q.visible = false; }); }
    const L = btns.map(([el, a]) => { let c = this.cache[a.k]; if (!c) { const v = document.createElement('canvas'); v.width = PX * N; v.height = PX; c = this.cache[a.k] = { v, n: 0, x: v.getContext('2d') }; } const s = document.createElement('i'); s.append(c.v); el.prepend(s); return [c, a]; });
    const step = () => { if (run !== this.run || !btns[0]?.[0].isConnected) return; const e = L.find(([c]) => c.n === 0) || L.find(([c]) => c.n < N); if (!e) return; const [c, a] = e; if (c.n === 0) { this.pose(a, 0); this.snap(c.x, 0); for (let f = 1; f < N; f++) c.x.drawImage(c.v, 0, 0, PX, PX, f * PX, 0, PX, PX); c.n = 1; } else { if (c.n === 1) this.pose(a, 0); this.pose(a, c.n); this.snap(c.x, c.n); c.n++; } requestAnimationFrame(step); }; requestAnimationFrame(step);
  }
}
