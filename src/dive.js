import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as st from './state.js';
import { Kit } from './blueprints.js';
import { kitMesh } from './pier.js';
import { heightAt, HALF, REGIONS } from './terrain.js';
import { Reef, wetMat } from './reef.js';
import { Sea } from './sea.js';
import { fishMesh, FISH } from './fish.js';
import { sfx } from './audio.js';
import { U, clamp, damp, dampAngle, smooth, dayKey, rng, tween, pick, GLSL_NOISE, TAU } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const SCH = ['sardine', 'clown', 'damsel', 'butter', 'mackerel', 'angel', 'fusilier', 'jelly'], BIG = ['ray', 'sunfish', 'dorado'], N = 9;

/* 潛水：WASD 往前後左右游，空白鍵往上、Shift 往下，放開就停在原地的深度 */
export class Dive {
  constructor(w) { this.w = w; this.k = 0; }
  build() {
    if (this.g) return; const g = this.g = new THREE.Group(), fogged = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, ...o }); g.visible = false; this.w.scene.add(g); this.mat = wetMat(); this.reef = new Reef(g);
    this.top = new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNight: U.uNight, uF: { value: (this.fog = new THREE.Color()) } }, vertexShader: 'varying vec3 p; void main(){ p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }', fragmentShader: `varying vec3 p; uniform float uTime,uNight; uniform vec3 uF;${GLSL_NOISE} void main(){ vec2 q=p.xz*.55; float t=uTime*.6; float a=vn(q+vec2(t,t*.5)+vn(q*2.)*.6),b=vn(q*1.4-vec2(t*.8,t)+7.); float c=pow(1.-abs(a-b),7.); float d=distance(p,cameraPosition); vec3 k=mix(vec3(.22,.72,.84),vec3(.95,1.,.98),c*.8)*mix(1.,.24,uNight); gl_FragColor=vec4(mix(k,uF,smoothstep(5.,30.,d)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); g.add(this.top);
    // 水色：往上亮、往下深，遠方是柔和的湖水綠
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(70, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uF: { value: this.fog }, uNight: U.uNight }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 d; uniform vec3 uF; uniform float uNight; void main(){ float y=normalize(d).y; vec3 c=mix(uF,mix(vec3(.62,.93,.90),vec3(.10,.26,.44),uNight),smoothstep(.02,.55,y)); c=mix(c,uF*.62,smoothstep(0.,-.5,y)); gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.dome.renderOrder = -9; this.dome.frustumCulled = false; g.add(this.dome);
    // 魚群：同一種共用一個網格，眼睛也合併進去
    const inst = (id, n) => { const f = fishMesh(id, { low: true }), l = []; f.updateMatrixWorld(true); f.traverse((o) => { if (!o.isMesh) return; const q = o.geometry.clone().applyMatrix4(o.matrixWorld); q.deleteAttribute('uv'); if (!q.attributes.color) { const c2 = o.material.color, a = new Float32Array(q.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = c2.r; a[i + 1] = c2.g; a[i + 2] = c2.b; } q.setAttribute('color', new THREE.BufferAttribute(a, 3)); } l.push(q); }); const o = new THREE.InstancedMesh(mergeGeometries(l), this.fm ||= fogged({ roughness: 0.35, emissive: '#ffffff', emissiveIntensity: 0.06 }), n); o.frustumCulled = false; g.add(o); return o; };
    this.schools = [...SCH.map((id) => ({ id, m: inst(id, N), n: N, s: id === 'jelly' ? 0.42 : 0.34, r: 1.5 })), ...BIG.map((id) => ({ id, m: inst(id, 1), n: 1, s: 1.15, r: 6 })), ...[['marsh', -3.5, -5], ['marsh', 2.5, -1.5]].map(([reg, x, z], i) => ({ id: ['clown', 'butter'][i], m: inst(['clown', 'butter'][i], 7), n: 7, s: 0.3, r: 1.2, pond: { reg, x, z } }))].map((s, i) => ({ ...s, c: V(0, 0, 0), o: i * 1.7, f: 0, q: [...Array(s.n)].map((_, j) => ({ p: V(0, -3, 0), a: j / s.n * TAU, r: 0.5 + (j * 0.37) % 1, y: ((j * 0.61) % 1 - 0.5) * 1.2, h: 0 })) }));
    // 寶箱與大貝殼
    const mats = { matte: this.mat, shiny: fogged({ roughness: 0.25, metalness: 0.4 }), glow: new THREE.MeshStandardMaterial({ color: '#fff3d0', emissive: '#ffd98a', emissiveIntensity: 0.9, roughness: 0.2 }) };
    this.chests = [0, 1, 2].map(() => { const k = new Kit(4); k.box(0.8, 0.38, 0.52, '#9a6a42', [0, 0.19, 0], [0, 0, 0], 'matte', 0.03); for (const x of [-0.3, 0.3]) k.box(0.07, 0.4, 0.55, '#ffcf5c', [x, 0.2, 0], [0, 0, 0], 'shiny'); k.group('lid', [0, 0.38, -0.25]).add(new THREE.CylinderGeometry(0.265, 0.265, 0.8, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(0), '#a87648', [0, 0.38, 0], [-Math.PI / 2 + Math.PI / 2, 0, 0]); for (const x of [-0.3, 0.3]) k.add(new THREE.TorusGeometry(0.272, 0.028, 6, 18, Math.PI).rotateY(Math.PI / 2), '#ffcf5c', [x, 0.38, 0], [0, 0, 0], 'shiny'); k.box(0.12, 0.14, 0.05, '#ffcf5c', [0, 0.38, 0.27], [0, 0, 0], 'shiny').group('main').ball(0.16, '#ffe9a8', [0, 0.28, 0], 'glow', [1.9, 0.5, 1.2]); return { g: g.add(kitMesh(k, mats)).children.at(-1), kind: 'chest', o: 0 }; });
    this.clams = [0, 1, 2, 3].map(() => { const k = new Kit(6), shell = (up) => { for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.3; k.ball(0.13, i % 2 ? '#e6c4f0' : '#f6e2f8', [Math.sin(a) * 0.26, up ? 0.13 : 0.05, 0.05 + Math.cos(a) * 0.24], 'matte', [0.75, 0.5, 2], [0, a, 0]); } }; shell(false); k.ball(0.1, '#fffaf0', [0, 0.16, 0.16], 'glow').group('lid', [0, 0.08, -0.12]); shell(true); return { g: g.add(kitMesh(k, mats)).children.at(-1), kind: 'clam', o: 0 }; });
    this.sea = new Sea(this);
  }
  /* 依現在的地形撒景物；島長大之後會重新撒一次 */
  place() {
    const key = REGIONS.map((r) => (r.up > 0.99 ? 1 : 0)).join('') + dayKey(); if (this.key === key) return; this.key = key; const r = rng(77), spot = (deep, tries = 200) => { for (let i = 0; i < tries; i++) { const a = r() * TAU, d = 19 + r() * 62, x = Math.cos(a) * d, z = Math.sin(a) * d, h = heightAt(x, z); if (h < deep) return [x, h, z]; } return null; };
    this.reef.place(); this.sea.place(); const B = this.reef.beds;
    for (const s of this.schools) { if (s.pond) { const R = REGIONS.find((q) => q.id === s.pond.reg), x = R.x + s.pond.x, z = R.z + s.pond.z; s.m.visible = R.up > 0.99; s.c.set(x, Math.min(-1.2, heightAt(x, z) * 0.55), z); s.home = s.c.clone(); for (const q of s.q) q.p.copy(s.c); continue; } const b = B[(this.schools.indexOf(s) * 3 + 5) % Math.max(1, B.length)], p = b ? [b.x, b.h, b.z] : spot(-2.2) || [0, -3, 27]; s.c.set(p[0], Math.min(-1.5, p[1] * 0.5), p[2]); s.home = s.c.clone(); for (const q of s.q) q.p.copy(s.c); }
    const d = rng([...dayKey()].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 5) >>> 0), old = r; void old; [...this.chests, ...this.clams].forEach((c, i) => { let p = null; for (let k = 0; k < 500 && !p; k++) { const b = B[c.kind === 'chest' && k < 60 ? i : Math.floor(d() * B.length)] || { x: 0, z: 28, r: 3 }, a = d() * TAU, e = b.r + 0.9 + d() * 0.8, x = b.x + Math.cos(a) * e, z = b.z + Math.sin(a) * e, h = heightAt(x, z); if (h < -2.6) p = [x, h, z]; } p ||= [0, -3, 28]; c.id = c.kind + i; c.p = V(...p); c.g.position.copy(c.p); c.g.rotation.y = d() * TAU; c.done = st.S.used[c.id] === dayKey(); c.o = c.done ? 1 : 0; });
  }
  /* 離這裡最近、夠深的海 */
  hole(x, z, R = 26) { for (let d = 1.5; d < R; d += 1.5) for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; if (Math.hypot(X, Z) < HALF - 8 && heightAt(X, Z) < -1.9 && heightAt(X + 1, Z) < -1.6 && heightAt(X, Z + 1) < -1.6 && this.open2(x, z, X, Z, d)) return { x: X, z: Z, d }; } return null; }
  /* 下水之後就一路都是水，不會越過陸地跑到另一片海 */
  open2(x, z, X, Z, d) { let wet = false; for (let s = 0; s <= d; s += 0.4) { const k = s / d, h = heightAt(x + (X - x) * k, z + (Z - z) * k); if (h < -0.35) wet = true; else if (wet && h > -0.1) return false; } return true; }
  /* 站在岸邊就能跳：助跑、一個弧線、噗通 */
  leap() { const w = this.w, P = w.player, q = this.hole(P.p.x, P.p.z); if (!q || w.mode !== 'play') return w.ui.toast('這附近的水太淺，換個海邊試試。'); if (w.riding) w.ride(false); const a = P.p.clone(), T = clamp(0.55 + q.d * 0.055, 0.7, 1.7), top = 1.1 + q.d * 0.09; this.build(); this.place(); w.mode = 'cinema'; w.moveTo = null; P.yaw = Math.atan2(q.x - a.x, q.z - a.z); w.orb.yaw = P.yaw + Math.PI; P.a.play('openarms', T); sfx('jump'); tween(T, (k) => { P.p.set(a.x + (q.x - a.x) * k, a.y + (-0.7 - a.y) * k * k + Math.sin(k * Math.PI) * top, a.z + (q.z - a.z) * k); }, () => { w.mode = 'play'; P.vy = 0; P.sp = 1.5; this.down(); }); }
  get deep() { const p = this.w.player.p; return heightAt(p.x, p.z) < -1.5; }
  down() { const P = this.w.player, o = this.w.orb; this.build(); this.place(); P.dive = true; P.swim = true; P.ground = true; this.v = V(Math.sin(P.yaw) * P.sp, -2.2, Math.cos(P.yaw) * P.sp); this.sink = 0.55; this.goal = null; this.w.moveTo = null; o.pitch = Math.min(o.pitch, 0.22); P.a.play('idle'); document.body.classList.add('diving'); sfx('plunge'); this.w.fx.water(P.p.clone().setY(0.05), 18, 3); this.w.water.ripple(P.p.x, P.p.z, 1); this.w.did('dive'); if (!this.told) { this.told = 1; this.w.ui.toast(this.w.ui.touch ? '搖桿往四面八方游，右邊兩個按鈕是往上和往下。' : 'WASD 游泳，空白鍵往上，Shift 往下。放開就會停住。', 6); } }
  /* 回到水面 */
  up() { const P = this.w.player; if (!P.dive) return; P.dive = false; this.sea.leave(); this.goal = null; this.w.orb.pitch = Math.max(this.w.orb.pitch, 0.24); document.body.classList.remove('diving'); this.w.fx.water(P.p.clone().setY(0.05), 12, 2.4); this.w.water.ripple(P.p.x, P.p.z, 1); sfx('surface'); }
  /* 自由游泳：想去哪就去哪，放開後滑一小段停下 */
  swim(dt, wx, wz, mag, locked) {
    const w = this.w, P = w.player, K = w.keys, p = P.p, v = this.v; let up = !locked && ((K[' '] || w.touchUp ? 1 : 0) - (K.shift || w.touchDn ? 1 : 0)), go = wx || wz ? Math.max(0.35, mag) : 0; if (locked) up = 0;
    if (go || up) this.goal = null; if (this.sink > 0) { this.sink -= dt; if (!up) up = -0.8; } const sp = this.sea.ride ? 6.8 : 3.9; let hx = wx * go * sp, hz = wz * go * sp, vy = up * (this.sea.ride ? 3.6 : 2.7);
    if (this.goal && !locked) { const d = this.goal.clone().sub(p), l = d.length(); this.gt -= dt; if (l < 0.35 || this.gt < 0) { this.goal = null; if (this.gid && this.cand()?.id === this.gid) w.near = this.cand(), w.act(); } else { const s = Math.min(sp, l * 2.2 + 0.4) / l; hx = d.x * s; hz = d.z * s; vy = d.y * s; } }
    const k = hx || hz || vy ? 5.5 : 4, e = 1 - Math.exp(-k * dt); v.x += (hx - v.x) * e; v.z += (hz - v.z) * e; v.y += (vy - v.y) * e; p.addScaledVector(v, dt);
    for (const s of this.reef.solids) { const dx = p.x - s.x, dy = p.y + 0.5 - s.y, dz = p.z - s.z, l = Math.hypot(dx, dy, dz), q = s.r + 0.42; if (l < q && l > 0.01) { const f = (q - l) / l; p.x += dx * f; p.y += dy * f; p.z += dz * f; } } w.collide(p, 0.32, null);
    const R = Math.hypot(p.x, p.z); if (R > HALF - 4) { p.x *= (HALF - 4) / R; p.z *= (HALF - 4) / R; } const h = heightAt(p.x, p.z) + 0.3; if (p.y < h) { p.y = h; v.y = Math.max(0, v.y); }
    if (p.y > -0.95) { if (up > 0 && !(this.sink > 0) || h > -1.05) return this.up(); p.y = damp(p.y, Math.min(p.y, -0.98), 8, dt); v.y = Math.min(0, v.y); }
    P.swim = P.ground = true; P.vy = 0; P.sp = Math.hypot(v.x, v.z); const y0 = P.yaw; if (Math.hypot(hx, hz) > 0.2) P.yaw = dampAngle(P.yaw, Math.atan2(hx, hz), 7, dt); this.turn = damp(this.turn || 0, clamp(Math.atan2(Math.sin(P.yaw - y0), Math.cos(P.yaw - y0)) / Math.max(dt, 0.001), -3, 3), 5, dt); w.camT = 1; w.idle = 0; w.near = w.ui.modal ? null : this.cand();
  }
  /* 點畫面：往點的方向游過去，點到寶箱就游去打開 */
  tap(e) {
    const w = this.w, r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), w.cam); const o = r.ray.origin, d = r.ray.direction; this.gid = null; this.gt = 9;
    for (const c of [...this.chests, ...this.clams]) if (!c.done && r.ray.distanceToPoint(c.p.clone().setY(c.p.y + 0.3)) < 0.6) { this.gid = c.id; this.goal = c.p.clone().add(V((w.player.p.x - c.p.x), 0, (w.player.p.z - c.p.z)).normalize().multiplyScalar(0.9)).setY(c.p.y + 0.35); if (w.near?.id === c.id) w.act(); return; }
    for (const s of this.sea.spots()) if (r.ray.distanceToPoint(s.p) < s.r) { if (w.near?.id === s.id) return w.act(); this.gid = s.id; this.goal = s.p.clone().setY(Math.min(-1, s.p.y - 0.4)); return; }
    let t = 1; const m = w.orb.dist + 7; while (t < m && o.y + d.y * t > heightAt(o.x + d.x * t, o.z + d.z * t) + 0.5 && o.y + d.y * t < -0.9) t += 0.25; this.goal = o.clone().addScaledVector(d, t); this.goal.y = clamp(this.goal.y - 0.4, heightAt(this.goal.x, this.goal.z) + 0.35, -1);
  }
  cand() {
    const w = this.w, P = w.player, p = P.p; if (!P.dive) return p.y > -1.2 && !st.guest && (this.deep || this.hole(p.x, p.z, 7)) ? { label: '潛水', act: () => (this.deep ? this.down() : this.leap()), x: p.x, z: p.z, y: 1.5, id: 'dive', d: 0 } : null;
    let b = null; for (const c of [...this.chests, ...this.clams]) if (!c.done && c.p.distanceTo(p) < 2.1) b = { label: c.kind === 'chest' ? '打開寶箱' : '打開大貝殼', act: () => this.open(c), x: c.p.x, z: c.p.z, y: 1.1, abs: c.p.y, id: c.id, d: 0 }; return b || this.sea.cand();
  }
  open(c) { const w = this.w; if (!st.onceToday(c.id)) return; c.done = true; w.player.a.play('work', 0.7); sfx('build', 3); tween(0.8, (k) => { c.o = k; }); const at = c.p.clone().add(V(0, 0.6, 0)); setTimeout(() => { w.fx.sparkle(at, 30, '#ffe9a8', 2.4); if (c.kind === 'chest') { sfx('done'); w.got(st.mkStar('rest', { t: '海底的寶箱', d: Date.now(), k: 'rest' })); w.ui.toast('寶箱裡有一顆星星！今天一共有三個寶箱。'); } else { w.give('shell', 1); w.gain('pearl'); } }, 500); }
  /* 浮在水面 */
  float(P, dt) { const h = heightAt(P.p.x, P.p.z), v = clamp((-0.72 - P.p.y) * 3.2, -2.3, 2.5); return Math.max(h + 0.08, P.p.y + v * dt); }
  /* 身體順著游的方向傾斜，以腰為中心，不會忽然翻倒 */
  pose(P, dt) {
    const on = !!P.dive; if (!on && P.a.dive) document.body.classList.remove('diving'); P.a.dive = on; this.k = damp(this.k, on ? 1 : 0, on ? 4 : 7, dt); P.a.gog.visible = on; if (this.k < 0.01) return; if (this.sea.ride) { const t = this.sea.tur; P.a.group.position.set(0, 0.36, -0.12).applyEuler(t.rotation).add(t.position); P.a.group.rotation.copy(t.rotation); this.tl = 0.12; return; } const v = this.v, sp = v.length(), f = smooth(0.25, 1.8, sp), a0 = Math.min(2.15, Math.atan2(Math.hypot(v.x, v.z) + 0.001, v.y)); this.tl = damp(this.tl ?? 0.12, (0.12 + (a0 - 0.12) * f) * (on ? 1 : 0), 5, dt); const a = this.tl * this.k, H = 0.6, g = P.a.group; g.rotation.set(a, P.yaw, -clamp((this.turn || 0) * 0.16, -0.45, 0.45) * this.k * f, 'YXZ');
    const b = V(0, H, 0).applyEuler(g.rotation); g.position.x -= b.x * this.k; g.position.z -= b.z * this.k; g.position.y += (H - b.y + Math.sin(U.uTime.value * 1.5) * 0.05 * (1 - f)) * this.k;
    const st0 = Math.floor(P.a.t * 3.6 / (Math.PI * 2)); if (on && st0 !== this.st0 && sp > 0.8) sfx('stroke'); this.st0 = st0; // 手往後划的那一刻
    this.bb = (this.bb || 0) - dt; if (on && this.bb < 0) { this.bb = 1.6 + Math.random() * 1.8; sfx('bubbles'); const m = V(0, 1.05, 0.35).applyEuler(g.rotation).add(g.position); for (let i = 0; i < 4; i++) this.w.extras.bub.add(m.clone().add(V((Math.random() - 0.5) * 0.15, i * 0.05, (Math.random() - 0.5) * 0.15)), V((Math.random() - 0.5) * 0.25, 0.9 + Math.random() * 0.5, (Math.random() - 0.5) * 0.25), 0.03 + Math.random() * 0.05, Math.min(3, -m.y / 0.9)); }
  }
  /* 鏡頭在水下時換成水下的顏色 */
  update(dt) {
    const w = this.w, sc = w.scene, under = w.cam.position.y < -0.04 && !!this.g; if (under !== this.on) { this.on = under; w.sky.dome.visible = w.water.mesh.visible = !under; if (this.g) this.g.visible = under; document.body.classList.toggle('under', under); if (!under) sc.background = null; } if (!under) return;
    const n = U.uNight.value, t = U.uTime.value, P = w.player.p, F = sc.fog; this.fog.set('#52b6c2').lerp(new THREE.Color('#123256'), n * 0.92); F.color.copy(this.fog); F.near = 5; F.far = 33; sc.background = this.fog; w.sky.sun.intensity *= 0.72; w.sky.hemi.color.set('#c4eef0').lerp(new THREE.Color('#5f8fd0'), n); w.sky.hemi.groundColor.set('#8fb8a8').lerp(new THREE.Color('#27486c'), n); w.sky.hemi.intensity *= 1.15; this.dome.position.copy(w.cam.position); this.reef.cull(w.cam.position); this.top.position.set(P.x, -0.02, P.z);
    // 靠近一群魚停一下，牠們會自己跟過來玩
    for (const s of this.schools) { const jl = s.id === 'jelly', big = s.n === 1; s.cd = Math.max(0, (s.cd || 0) - dt); if (w.player.dive && !big && !jl && !(s.f > 0) && !s.cd) { s.nr = s.c.distanceTo(P) < 2.8 ? (s.nr || 0) + dt : 0; if (s.nr > 1) { s.nr = 0; s.f = 13; s.cd = 40; sfx('heart'); } } const pose = this.sea.cam?.s === s && this.sea.cam.at; if (pose) s.c.lerp(pose, Math.min(1, dt * 1.5)); else if (s.f > 0) { s.f -= dt; s.c.lerp(V(P.x, P.y + 0.6, P.z), Math.min(1, dt * 1.6)); if (s.f <= 0) s.home.copy(s.c); } else { const h = heightAt(s.home.x, s.home.z); s.c.set(s.home.x + Math.sin(t * 0.09 + s.o) * 3, s.home.y + Math.sin(t * 0.3 + s.o) * 0.35, s.home.z + Math.cos(t * 0.07 + s.o) * 3); void h; }
      s.q.forEach((q, i) => { const sp = jl ? 0.12 : big ? 0.16 : 0.75, a = q.a + t * sp + s.o, R = big ? (pose ? 0.7 : s.r) : (0.7 + q.r) * (pose ? 0.8 : s.f > 0 ? 0.95 : 1.25), tx = s.c.x + Math.cos(a) * R, tz = s.c.z + Math.sin(a) * R; let ty = s.c.y + q.y + Math.sin(t * 1.1 + i) * 0.15; ty = Math.max(ty, heightAt(tx, tz) + 0.35); if (ty > -0.35) ty = -0.35; const ox = q.p.x, oz = q.p.z; q.p.x = damp(ox, tx, 2.4, dt); q.p.z = damp(oz, tz, 2.4, dt); q.p.y = damp(q.p.y, ty, 2.4, dt); const dx = q.p.x - P.x, dz = q.p.z - P.z, l = Math.hypot(dx, dz); if (l < 0.75 && !(s.f > 0)) { q.p.x += dx / (l + 0.01) * dt * 2.5; q.p.z += dz / (l + 0.01) * dt * 2.5; } const vx = q.p.x - ox, vz = q.p.z - oz; if (Math.hypot(vx, vz) > 1e-4) q.h = Math.atan2(vx, vz); const w2 = Math.sin(t * (big ? 2.5 : 11) + i * 2) * (jl ? 0 : 0.16); M.compose(q.p, Q.setFromEuler(E.set(0, q.h + w2, 0)), V(s.s, s.s * (jl ? 1 + Math.sin(t * 3 + i) * 0.13 : 1), s.s)); s.m.setMatrixAt(i, M); }); s.m.instanceMatrix.needsUpdate = true; }
    this.sea.update(dt);
    for (const c of this.chests) c.g.userData.piv.lid.rotation.x = -c.o * 1.5; for (const c of this.clams) c.g.userData.piv.lid.rotation.x = -(c.done ? 0.9 : 0.25 + Math.sin(t * 0.8 + c.p.x) * 0.2);
  }
}
void pick;
