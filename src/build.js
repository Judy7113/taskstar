import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLUEPRINTS, partsOf, MATS, HOLO, merged } from './blueprints.js';
import { dressPlot } from './plot.js';
import { heightAt, zoned, REGIONS } from './terrain.js';
import { S, save } from './state.js';
import { tween, backOut, uid, clamp, smooth, U, bus } from './util.js';
import { makeFlame } from './fx.js';
import { sfx } from './audio.js';

const local = (b, x, z) => { const c = Math.cos(b.rot), s = Math.sin(b.rot); return [b.x + x * c + z * s, b.z - x * s + z * c]; };
/* 兩個旋轉過的長方形有沒有重疊（分離軸），gap 是要留的空隙 */
const overlap = (a, sa, b, sb, gap) => { const ax = (r) => [[Math.cos(r), -Math.sin(r)], [Math.sin(r), Math.cos(r)]], A = ax(a.rot), B = ax(b.rot), dx = b.x - a.x, dz = b.z - a.z, ext = (X, s, n) => s[0] * Math.abs(X[0][0] * n[0] + X[0][1] * n[1]) + s[1] * Math.abs(X[1][0] * n[0] + X[1][1] * n[1]); return [...A, ...B].every((n) => Math.abs(dx * n[0] + dz * n[1]) < ext(A, sa, n) + ext(B, sb, n) + gap); };
export class Builder {
  constructor(w) { this.w = w; this.items = new Map(); this.ghost = null; this.smokeT = 0; }
  /* 地圖變大以後，跟著島搬家的東西可能壓到小遊戲場地或掉進水裡：在附近重新找一塊空地 */
  static settleOld(B, trees) {
    const done = [], spin = (x, z, ok) => { for (let r = 0; r < 16; r += 0.75) for (let i = 0, n = r ? 14 : 1; i < n; i++) { const a = i / n * Math.PI * 2, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (ok(X, Z)) return [X, Z]; } return [x, z]; };
    const flat = (x, z, q, hi) => { let lo = 99, up = -99; for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const h = heightAt(x + u * q, z + v * q); lo = Math.min(lo, h); up = Math.max(up, h); } return lo > 0.8 && up - lo < hi; };
    for (const d of [...B].sort((a, b) => !!a.moved - !!b.moved)) { const s = BLUEPRINTS[d.type].size, q = Math.max(...s); if (d.moved) { [d.x, d.z] = spin(d.x, d.z, (x, z) => flat(x, z, q * 0.8, BLUEPRINTS[d.type].deco ? 1 : 1.5) && !zoned(x, z, q * 0.7) && !done.some((o) => overlap({ x, z, rot: d.rot }, s, o, BLUEPRINTS[o.type].size, 0.1))).map((n) => Math.round(n * 20) / 20); if (d.h !== undefined) d.h = heightAt(d.x, d.z); delete d.moved; } done.push(d); }
    for (const t of trees) if (t.moved) { [t.x, t.z] = spin(t.x, t.z, (x, z) => heightAt(x, z) > 0.9 && !zoned(x, z, 0.9) && !done.some((o) => Math.hypot(o.x - x, o.z - z) < Math.max(...BLUEPRINTS[o.type].size) + 0.6)); delete t.moved; }
  }
  loadAll() { for (const d of S.buildings) this.make(d); }
  static pad(d) { const bp = BLUEPRINTS[d.type]; if (bp.deco || d.h === undefined) return null; return { x: d.x, z: d.z, r: Math.max(...bp.size), h: d.h }; }
  world(d, x, z, y = 0) { const [a, b] = local(d, x, z); return new THREE.Vector3(a, d.y + y, b); }
  make(d) { const bp = BLUEPRINTS[d.type]; if (this.isSite(d) && d.light >= (this.nextCost(d) ?? Infinity)) { d.tier++; d.light = 0; d.up = false; } const g = new THREE.Group(), it = { d, bp, g, piv: {}, flying: 0 }; this.items.set(d.id, it); this.w.scene.add(g); this.place(it); this.rebuild(it); return it; }
  place(it) { const { d, g, bp } = it; d.y = heightAt(d.x, d.z); g.position.set(d.x, d.y + (bp.flat ? 0.01 : 0), d.z); g.rotation.y = d.rot; this.w.grass.block(d.id, { x: d.x, z: d.z, rot: d.rot, w: bp.size[0] * 0.96, d: bp.size[1] * 0.96 }); this.w.flora.flowerSpots.forEach((f) => f.hide(d.x, d.z, Math.max(...bp.size))); }
  nextCost(d) { const c = BLUEPRINTS[d.type].cost; return d.tier < c.length ? c[d.tier] : null; }
  isSite(d) { return d.tier === 0 || !!d.up; }
  lists(d) { const T = d.tier, site = this.isSite(d), { parts } = partsOf(d.type, site ? T + 1 : T), cost = this.nextCost(d) || 1, next = parts.filter((p) => p.tier === T + 1).sort((a, b) => a.c.y - b.c.y), n = site ? Math.floor(clamp(d.light / cost) * next.length + 1e-6) : 0; return { base: parts.filter((p) => p.tier <= T && p.until > (site && d.light > 0 ? T + 1 : T)), next, n }; }
  rebuild(it) {
    const { d, g } = it, site = this.isSite(d), L = this.lists(d); this.free(g); g.clear(); it.piv = {}; const by = {}, pv = partsOf(d.type, 1).pivots; for (const p of [...L.base, ...L.next.slice(0, L.n)]) (by[p.grp + '|' + p.m] ||= []).push(p.g);
    for (const k in by) { const [grp, m] = k.split('|'), mesh = new THREE.Mesh(mergeGeometries(by[k]), MATS[m]); mesh.userData.own = 1; mesh.castShadow = m !== 'glass' && m !== 'pool'; mesh.receiveShadow = m !== 'pool'; if (grp !== 'main') { const v = pv[grp]; if (!it.piv[grp]) { it.piv[grp] = new THREE.Group(); it.piv[grp].position.set(...v); g.add(it.piv[grp]); } mesh.position.set(-v[0], -v[1], -v[2]); it.piv[grp].add(mesh); } else g.add(mesh); }
    if (site && L.n < L.next.length) { const h = new THREE.Mesh(mergeGeometries(L.next.slice(L.n).map((p) => p.g)), HOLO); h.userData.own = 1; h.renderOrder = 3; g.add(h); it.holo = h; } else it.holo = null;
    if (it.bp.fire && d.tier >= 1) { it.flame = makeFlame(); it.flame.position.set(...it.bp.fire); g.add(it.flame); } if (d.type === 'jar') this.w.dressJar?.(it); if (d.type === 'garden') { it.pl = null; dressPlot(it); }
  }
  /* 釋放顯示記憶體：shared 的是大家共用的，不能丟 */
  free(g) { g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.isMesh && o.userData.own) o.geometry.dispose(); }); }
  /* 星星打進工地：對應比例的零件從空中飛下來組好 */
  feed(it, v) {
    const { d, g } = it, cost = this.nextCost(d); if (!cost || !this.isSite(d)) return 0; const a = this.lists(d).n; const use = Math.min(v, cost - d.light); d.light += use; const L = this.lists(d), b = L.n, add = L.next.slice(a, b); save(); sfx('star', Math.round(d.light / cost * 8));
    if (it.holo) { g.remove(it.holo); it.holo.geometry.dispose(); it.holo = null; if (b < L.next.length) { const h = new THREE.Mesh(mergeGeometries(L.next.slice(b).map((p) => p.g)), HOLO); h.userData.own = 1; h.renderOrder = 3; g.add(h); it.holo = h; } }
    it.flying += add.length; const fin = d.light >= cost; const step = Math.min(0.045, 1.5 / Math.max(1, add.length));
    add.forEach((p, i) => { const m = new THREE.Mesh(p.g, MATS[p.m]); m.castShadow = true; const o = new THREE.Group(); m.position.copy(p.c).negate(); o.add(m); const an = Math.random() * 6.28, from = new THREE.Vector3(p.c.x + Math.cos(an) * 2.6, p.c.y + 2.6 + Math.random() * 1.6, p.c.z + Math.sin(an) * 2.6), sp = (Math.random() - 0.5) * 6; o.visible = false; g.add(o); tween(0.5, (k) => { o.visible = true; const e = 1 - (1 - k) ** 3; o.position.lerpVectors(from, p.c, e); o.rotation.set(sp * (1 - e), sp * (1 - e), 0); o.scale.setScalar(Math.max(0.01, backOut(Math.min(1, k * 1.05)))); }, () => { if (i % 3 === 0) sfx('build', i); if (i % 6 === 0) { const q = p.c.clone().applyEuler(g.rotation).add(g.position); this.w.fx.puff(q, 2, 0.35); } if (--it.flying === 0) this.settle(it); }, i * step); });
    if (!add.length && it.flying === 0) this.settle(it); this.finPending = fin; return use;
  }
  settle(it) { const { d } = it, cost = this.nextCost(d); if (this.isSite(d) && d.light >= cost) { d.tier++; d.light = 0; d.up = false; save(); this.rebuild(it); const c = new THREE.Vector3(d.x, d.y + 1, d.z); this.w.fx.sparkle(c, 40, '#ffd95e', 5); this.w.fx.puff(c, 14, 1.6); sfx('done'); const s0 = 1.0; tween(0.55, (k) => { const q = Math.sin(k * Math.PI * 2.5) * (1 - k) * 0.12; it.g.scale.set(s0 - q, s0 + q, s0 - q); }, () => it.g.scale.set(1, 1, 1)); bus.emit('built', it); } else this.rebuild(it); }
  /* 升到第 to 階還要多少星光 */
  upCost(d, to = d.tier + 1) { const c = BLUEPRINTS[d.type].cost; let s = this.isSite(d) ? -d.light : 0; for (let i = d.tier; i < Math.min(to, c.length); i++) s += c[i]; return Math.max(0, s); }
  top(d) { return BLUEPRINTS[d.type].cost.length; }
  /* 付過錢以後一次蓋到位：中間幾階直接換上，最後一階的零件飛過來組好 */
  raise(it, to) { const { d } = it; if (d.tier < to - 1) { d.tier = to - 1; d.light = 0; d.up = true; this.rebuild(it); } else if (!this.isSite(d)) this.startUpgrade(it); this.feed(it, 1e6); }
  /* 全島一起升：便宜的先升，升到星光用完為止 */
  plan(w) { const l = [...this.items.values()].map((it) => ({ it, to: it.d.tier, sum: 0 })), one = (q) => (q.to >= this.top(q.it.d) || q.it.flying ? Infinity : this.upCost(q.it.d, q.to + 1) - q.sum); for (;;) { const q = l.reduce((a, b) => (one(b) < one(a) ? b : a), l[0]); if (!q || one(q) > w) break; const c = one(q); w -= c; q.sum += c; q.to++; } const go = l.filter((q) => q.to > q.it.d.tier); return { go, cost: go.reduce((a, q) => a + q.sum, 0), left: l.some((q) => q.to < this.top(q.it.d)) }; }
  startUpgrade(it) { it.d.up = true; it.d.light = 0; save(); this.rebuild(it); }
  remove(it, refund = true) { const { d } = it; this.items.delete(d.id); this.free(it.g); this.w.scene.remove(it.g); this.w.grass.block(d.id, null); this.w.terrain.unflatten(d.id); S.buildings = S.buildings.filter((b) => b !== d); save(); this.w.reseat(); if (!refund) return 0; let v = d.light || 0; for (let i = 0; i < d.tier; i++) v += it.bp.cost[i]; return v; }

  /* ----- 擺放 ----- */
  begin(type, moving = null) { this.cancel(); const g = new THREE.Group(), t = moving ? Math.max(1, moving.d.tier) : 1; this.gm = HOLO.clone(); this.gm.uniforms.uTime = U.uTime; this.gm.uniforms.uA.value = 0.95; if (BLUEPRINTS[type].tree) { const sp = this.w.flora.sp[BLUEPRINTS[type].tree]; for (const q of [sp.wood, sp.leaf]) { const o = new THREE.Mesh(q, this.gm); o.renderOrder = 3; g.add(o); } } else for (const m of merged(type, t)) { const o = new THREE.Mesh(m.g, this.gm); o.renderOrder = 3; g.add(o); } const bp = BLUEPRINTS[type], pl = new THREE.Mesh(new THREE.PlaneGeometry(bp.size[0] * 2, bp.size[1] * 2).rotateX(-Math.PI / 2).translate(0, 0.06, 0), new THREE.MeshBasicMaterial({ color: '#7fe08a', transparent: true, opacity: 0.38, depthWrite: false, depthTest: false })); pl.renderOrder = 3; g.add(pl); this.w.scene.add(g); this.ghost = { type, bp, g, pl, moving, x: 0, z: 0, rot: moving ? moving.d.rot : 0, ok: false }; if (moving) moving.g.visible = false; }
  aim(x, z) { const G = this.ghost; if (!G) return; G.x = Math.round(x * 2) / 2; G.z = Math.round(z * 2) / 2; this.check(); }
  rotate(d = 1) { if (!this.ghost) return; this.ghost.rot += d * Math.PI / 4; sfx('ui'); this.check(); }
  check() {
    const G = this.ghost, [a, b] = G.bp.size; let lo = 99, hi = -99, why = ''; const d = { x: G.x, z: G.z, rot: G.rot }; for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const [x, z] = local(d, u * a, v * b), h = heightAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const F = this.w.flora; if (lo < (G.bp.deco ? 0.45 : 0.8)) why = '太靠近海邊了'; else if (this.w.pier.near(G.x, G.z, Math.max(a, b) * 0.8)) why = '會擋到木棧橋'; else if (zoned(G.x, G.z, Math.max(a, b) * 0.7)) why = '這塊是風景和小遊戲的場地'; else if (hi - lo > (G.bp.deco ? 0.8 : 1.25)) why = '這裡太斜了'; else for (const o of this.items.values()) { if (o === G.moving) continue; const deco = o.bp.deco && G.bp.deco; if (overlap(G, G.bp.size, o.d, o.bp.size, deco ? -0.12 : 0.15)) { why = '會跟「' + o.bp.name + '」疊在一起'; break; } }
    if (!why && G.bp.tree && !F.free(G.x, G.z, 0.75)) why = '離旁邊的樹太近了'; if (!why && G.bp.tree && S.planted.length >= 60) why = '已經種了 60 棵，先移走幾棵吧';
    G.ok = !why; G.why = why; G.cut = why || G.bp.tree ? [] : F.under(G, G.bp.size, G.bp.deco ? 0 : 0.35); F.preview(G.cut); const y = heightAt(G.x, G.z); G.g.position.set(G.x, y, G.z); G.g.rotation.y = G.rot; const c = G.ok ? '#7fe08a' : '#ff6b5e'; G.pl.material.color.set(c); this.gm.uniforms.uCol.value.set(G.ok ? '#a9f0b4' : '#ff8a7a'); return G.ok;
  }
  confirm() {
    const G = this.ghost; if (!G || !G.ok) { sfx('no'); return null; } const deco = G.bp.deco; let it; if (G.bp.tree) { this.plant(G.bp.tree, G.x, G.z); return { bp: G.bp }; } this.cut(G.cut); G.cut = [];
    if (G.moving) { it = G.moving; if (!deco) this.w.terrain.unflatten(it.d.id); this.w.grass.block(it.d.id, null); Object.assign(it.d, { x: G.x, z: G.z, rot: G.rot }); it.g.visible = true; if (!deco) it.d.h = this.w.terrain.flatten(it.d.id, G.x, G.z, Math.max(...G.bp.size)); this.place(it); G.moving = null; this.clear(); }
    else { const d = { id: uid(), type: G.type, x: G.x, z: G.z, rot: G.rot, tier: 0, light: 0 }; if (!deco) d.h = this.w.terrain.flatten(d.id, d.x, d.z, Math.max(...G.bp.size)); S.buildings.push(d); it = this.make(d); if (!deco) this.clear(); }
    save(); this.w.reseat(); this.w.fx.puff(new THREE.Vector3(it.d.x, it.d.y, it.d.z), 12, 1.1); sfx('land'); return it;
  }
  plant(sp, x, z) { const d = { sp, x, z, s: +(0.85 + Math.random() * 0.4).toFixed(2), rot: +(Math.random() * 6.28).toFixed(2) }; S.planted.push(d); save(); this.w.flora.plant(d); this.w.fx.puff(new THREE.Vector3(x, heightAt(x, z), z), 10, 0.8); this.w.fx.sparkle(new THREE.Vector3(x, heightAt(x, z) + 1.6, z), 16, '#ffd95e', 3); sfx('leaf'); if (this.ghost) this.check(); }
  cut(l) { if (!l.length) return; for (const t of l.filter((q) => q.planted)) { S.planted = S.planted.filter((q) => q !== t.planted); this.w.flora.uproot(t); } const F = this.w.flora; for (const t of l) { this.w.fx.leafFall(new THREE.Vector3(t.x, (t.y || heightAt(t.x, t.z)) + (t.sp ? 1.8 : 0.4), t.z), 16, t.sp === 'sakura' ? ['#ffc9da', '#ff9dc0'] : ['#8cc062', '#6fa950'], 1); if (!t.planted) S.cut.push(F.constructor.key(t)); } F.remove(l); F.pv = []; save(); }
  /* 讀檔或新地區長出來時：移走過的、壓在建築底下的都不長 */
  clearTrees() { const F = this.w.flora, l = new Set(F.all().filter((t) => !t.planted && (S.cut.includes(F.constructor.key(t)) || S.planted.some((p) => Math.hypot(p.x - t.x, p.z - t.z) < 0.9 + t.r)))); for (const it of this.items.values()) F.under(it.d, it.bp.size, it.bp.deco ? 0 : 0.35).forEach((t) => l.add(t)); const p = this.w.pier?.box; if (p) F.under(p, [1.6, 5.4], 0.2).forEach((t) => !t.planted && l.add(t)); F.remove([...l]); }
  clear() { this.w.flora.preview([]); if (this.ghost) { this.w.scene.remove(this.ghost.g); this.ghost = null; } }
  cancel() { if (this.ghost?.moving) this.ghost.moving.g.visible = true; this.clear(); }

  /* 圓形對圓形／旋轉方塊碰撞，把角色推出去 */
  push(p, r) {
    for (const { d, bp } of this.items.values()) {
      if (d.tier === 0 || bp.flat) continue; const dx = p.x - d.x, dz = p.z - d.z; if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      const circ = (cx, cz, cr) => { const ex = p.x - cx, ez = p.z - cz, l = Math.hypot(ex, ez), m = cr + r; if (l < m && l > 1e-4) { p.x = cx + ex / l * m; p.z = cz + ez / l * m; } };
      if (bp.box) for (const [bx, bz, hx, hz] of bp.walls ? bp.walls(d.tier) : [[0, 0, ...bp.box]]) { const c = Math.cos(d.rot), s = Math.sin(d.rot), ax = p.x - d.x, az = p.z - d.z, lx = ax * c - az * s - bx, lz = ax * s + az * c - bz, qx = clamp(lx, -hx, hx), qz = clamp(lz, -hz, hz); let ex = lx - qx, ez = lz - qz, l = Math.hypot(ex, ez), nx, nz; if (l >= r) continue; if (l < 1e-4) { const ox = hx + r - Math.abs(lx), oz = hz + r - Math.abs(lz); if (ox < oz) { nx = Math.sign(lx || 1) * (hx + r); nz = lz; } else { nz = Math.sign(lz || 1) * (hz + r); nx = lx; } } else { nx = qx + ex / l * r; nz = qz + ez / l * r; } nx += bx; nz += bz; p.x = d.x + nx * c + nz * s; p.z = d.z - nx * s + nz * c; }
      else if (bp.posts) for (const [x, z] of bp.posts) { const [a, b] = local(d, x, z); circ(a, b, 0.2); } else circ(d.x, d.z, bp.col || 0.4);
    }
  }
  update(dt, night, focus) {
    this.smokeT -= dt; const puff = this.smokeT < 0; if (puff) this.smokeT = 0.32; MATS.glow.emissiveIntensity = 0.35 + night * 1.5;
    for (const it of this.items.values()) {
      const { d, bp } = it; for (const k in bp.spin || {}) if (it.piv[k]) { const s = bp.spin[k]; it.piv[k].rotation.y += s[1] * dt; it.piv[k].rotation.z += s[2] * dt * (0.5 + U.uWind.value); }
      if (it.trim?.userData.ring) it.trim.userData.ring.rotation.y += dt * 0.35;
      if (d.type === 'swing' && it.piv.seat) { it.sw = (it.sw || 0) + ((it.amp || 0.03) - (it.sw || 0)) * dt * 0.9; it.ph = (it.ph || 0) + dt * 2.05; it.piv.seat.rotation.x = Math.sin(it.ph) * it.sw; }
      const near = Math.hypot(d.x - focus.x, d.z - focus.z) < 22; if (!near) continue; if (d.type === 'fountain' && d.tier && Math.random() < dt * 26) { const h = d.tier > 1 ? 1.7 : 1.05; this.w.fx.water(new THREE.Vector3(d.x, d.y + h, d.z), 1, 2.3); } if (puff && bp.smoke && d.tier >= 2) { const Q = typeof bp.smoke === 'function' ? bp.smoke(d.tier) : bp.smoke; this.w.fx.puffs.add({ p: this.world(d, Q[0], Q[2], Q[1] + 0.1), v: new THREE.Vector3(0.2, 0.75, 0.1), life: 2.4, s: 0.8, grow: 2.2, drag: 0.4, c: '#f3efe8' }); }
      if (d.type === 'jar' && Math.random() < dt * 1.4 && S.stars.length) this.w.fx.stars.add({ p: new THREE.Vector3(d.x + (Math.random() - 0.5) * 1.2, d.y + 1 + Math.random() * 1.2, d.z + (Math.random() - 0.5) * 1.2), v: new THREE.Vector3(0, 0.45, 0), life: 1.4, s: 0.5, c: '#ffe08a', lum: 1.8 });
    }
  }
}
