import * as THREE from 'three';
import * as st from './state.js';
import * as cloud from './cloud.js';
import { sfx } from './audio.js';
import { makePlayer } from './actors.js';
import { fixLook } from './outfit.js';
import { starGeo } from './shapes.js';
import { heightAt } from './terrain.js';
import { U, clamp, damp, dampAngle, wait, TAU } from './util.js';

/* 跟真的朋友待在同一座島：每座島一個房間，島主和來玩的好友都在裡面。
   房間只傳位置、動作、說的話和比賽進度，不會動到任何人的存檔。 */
const num = (x, a = -200, b = 200) => clamp(Number.isFinite(+x) ? +x : 0, a, b), txt = (x, n) => String(x ?? '').slice(0, n), MAX = 6;
const POSE = new Set('idle wave think star cheer clap dance sit work look throw openarms eat fish five hang happy hold hug kiss lean lie liftup pet play read ride row sad sleep spin sticks swing'.split(' '));
const PLAY = { co: ['一起收星光', 90, '九十秒內，兩個人合力把星光收完。'], vs: ['搶星光', 60, '六十秒，看誰收得多。'], race: ['賽跑', 100, '照順序跑過每個光圈，先跑完的贏。'] };
const LAN = 'taskisland.lan', local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

/* 本機測試用：同一台電腦開兩個分頁，不必連到 Supabase */
function lanRoom(topic, me, cb) {
  const c = new BroadcastChannel(topic), P = new Map([[me.id, me]]), tell = () => cb.who([...P.values()]); c.onmessage = ({ data: d }) => { if (d.k === 'hi' || d.k === 'here') { P.set(d.me.id, d.me); if (d.k === 'hi') c.postMessage({ k: 'here', me }); tell(); } else if (d.k === 'bye') { P.delete(d.id); tell(); } else cb.msg(d.m); }; c.postMessage({ k: 'hi', me }); setTimeout(tell, 0); const bye = () => c.postMessage({ k: 'bye', id: me.id }); addEventListener('pagehide', bye); return { send: (m) => c.postMessage({ k: 'm', m }), close: () => { bye(); removeEventListener('pagehide', bye); c.close(); } };
}

export class Mates {
  constructor(w) { this.w = w; this.M = new Map(); this.room = null; this.t = 0; this.g = null; this.L = []; }
  get lan() { if (!local) return null; try { return JSON.parse(sessionStorage.getItem(LAN)); } catch { return null; } }
  /* 該在哪個房間：自己的島，或正在拜訪的好友的島 */
  want() { const l = this.lan; if (l) return [l.owner, l.id]; if (!cloud.user || st.guest && !st.guest.uid || !st.guest && (st.S.open === 0 || !st.S.friends.some((f) => f.uid))) return null; return [st.guest?.uid || cloud.user.id, cloud.user.id]; }
  /* 每五秒看一次：登入、登出、換設定、斷線都從這裡接上 */
  sync() {
    const q = this.want(), key = q?.join(); if (this.key === key && !this.lost) return; this.close(); if (!q) return; this.key = key; this.owner = q[0]; this.lost = false; const S = st.S, me = this.me = { id: q[1], name: txt(S.name, 8), look: S.look, coat: S.coat }, n = this.tag = {}, live = () => this.tag === n, cb = { who: (l) => live() && this.who(l), msg: (m) => live() && this.msg(m), lost: () => { if (live()) this.lost = true; } };
    if (this.lan) this.room = lanRoom('isle:' + q[0], me, cb); else cloud.room(q[0], me, cb).then((r) => { if (live()) this.room = r; else r.close(); }).catch((e) => { console.warn('room', e?.message); cb.lost(); });
  }
  close() { if (this.g) this.stop(); this.tag = null; this.room?.close(); this.room = null; this.key = undefined; for (const id of [...this.M.keys()]) this.drop(id, true); }
  send(k, o = {}) { if (this.room && this.M.size) this.room.send({ k, id: this.me.id, ...o }); }
  who(list) {
    const L = list.filter((p) => p?.id && p.id !== this.me.id).slice(0, MAX), ids = new Set(L.map((p) => String(p.id))); for (const id of [...this.M.keys()]) if (!ids.has(id)) this.drop(id); for (const p of L) if (!this.M.has(String(p.id))) this.join(p);
  }
  join(p) {
    const w = this.w, id = txt(p.id, 40), name = txt(p.name, 8) || '島民', a = makePlayer(fixLook(p.look && typeof p.look === 'object' ? p.look : null, num(p.coat, 0, 5))), m = { id, name, a, p: new THREE.Vector3(0, -50, 0), to: new THREE.Vector3(), yaw: 0, ty: 0, sp: 0, on: false }; a.group.visible = false; w.scene.add(a.group); const e = m.e = document.createElement('div'); e.className = 'mtag'; e.textContent = name; e.hidden = true; w.ui.root.append(e); this.M.set(id, m); this.sent = 0;
    const n = w.npcs.find((q) => q.id === 'u' + id); if (n) { m.npc = n; n.a.group.visible = false; w.npcs = w.npcs.filter((q) => q !== n); w.movers = w.movers.filter((q) => q !== n); } sfx('bell'); w.ui.toast(id === this.owner ? `${name}現在也在島上，走過去就能一起玩。` : `${name}來島上了！`);
  }
  drop(id, quiet) { const w = this.w, m = this.M.get(id); if (!m) return; this.M.delete(id); if (m.on) w.fx.puff(m.p, 10, 1); w.scene.remove(m.a.group); m.e.remove(); if (m.npc) { m.npc.a.group.visible = true; w.npcs.push(m.npc); w.movers.push(m.npc); } if (this.ask === id) this.ask = null; if (this.g?.id === id) { this.stop(); if (!quiet) w.ui.toast(`${m.name}離開了，這局先到這裡。`); } else if (!quiet) w.ui.toast(`${m.name}回去了。`); }

  msg(d) {
    const m = d && this.M.get(String(d.id)); if (!m) return; const w = this.w, g = this.g, me = this.me.id;
    if (d.k === 's' && Array.isArray(d.s)) { const [x, y, z, yaw, sp, f, pose] = d.s; m.to.set(num(x), num(y, -20, 60), num(z)); m.ty = num(yaw, -1e4, 1e4); m.sp = num(sp, 0, 12); m.f = num(f, 0, 63) | 0; if (!m.on || m.p.distanceTo(m.to) > 9) { m.p.copy(m.to); m.yaw = m.ty; if (!m.on) w.fx.puff(m.p, 12, 1); m.on = true; } if (pose !== m.pose && POSE.has(pose)) { m.pose = pose; m.a.play(pose); } }
    if (d.k === 'say') { w.ui.bubble(m.a, txt(d.t, 40), 5); sfx('bell'); }
    if (d.to !== me) return;
    if (d.k === 'ask' && PLAY[d.g]) this.asked(m, d); if (d.k === 'no' && this.ask === m.id) { this.ask = null; w.ui.toast(d.b ? `${m.name}正在忙，等一下再問。` : `${m.name}說等一下再玩。`); }
    if (d.k === 'yes' && this.ask === m.id && this.plan) { this.ask = null; if (this.free()) this.begin(m, this.plan); else this.send('end', { to: m.id }); }
    if (g?.id === m.id) { if (d.k === 'got') this.claim(d.i | 0, m.id, num(d.t, 0, 999)); if (d.k === 'at') { g.his = num(d.n, 0, g.P.length); if (g.his >= g.P.length) { g.hisT = num(d.t, 0, 999); this.judge(); } this.hud(); } if (d.k === 'end') { this.stop(); w.ui.toast(`${m.name}先不玩了。`); } }
  }
  free() { const w = this.w; return w.mode === 'play' && !w.ui.modal && !w.games.cur && !this.g && !w.peek && !(w.host?.toy?.on) && !w.player.dive; }
  asked(m, d) {
    const P = (Array.isArray(d.P) ? d.P : []).slice(0, 24).map((q) => [num(q?.[0]), num(q?.[1])]); if (P.length < 4 || !this.free()) return this.send('no', { to: m.id, b: 1 }); let ok = false; const [n, , how] = PLAY[d.g]; sfx('bell'); m.a.play('wave', 2);
    this.w.ui.dialog({ name: m.name, text: `想跟你玩「${n}」。${how}`, close: () => setTimeout(() => { if (!ok) this.send('no', { to: m.id }); }, 0), options: [['好啊', () => { ok = true; this.send('yes', { to: m.id }); this.begin(m, { g: d.g, P }); }], ['等一下再玩', () => {}]] });
  }
  /* 走近朋友：聊天、邀他玩 */
  candidates(add) { if (this.g) return; for (const m of this.M.values()) if (m.on && m.a.group.visible) add(m.p.x, m.p.z, 2.2, { label: `跟${m.name}玩`, act: () => this.talk(m), y: 1.9, id: 'm' + m.id, pri: 0.3 }); }
  talk(m) {
    const w = this.w, P = w.player; P.yaw = Math.atan2(m.p.x - P.p.x, m.p.z - P.p.z); w.moveTo = null; w.ui.dialog({ name: m.name, text: '想一起做什麼？', options: [...Object.entries(PLAY).map(([k, [n]]) => [n, () => this.invite(m, k)]), ['說句話', () => this.write()], ['揮揮手', () => { P.a.play('wave', 2.4); this.sent = 0; }]] });
  }
  write() {
    const w = this.w; document.querySelector('.msay')?.remove(); const f = document.createElement('form'); f.className = 'msay'; f.innerHTML = '<input maxlength="40" autocomplete="off" aria-label="想說的話" placeholder="想說什麼？"><button class="btn">說</button>'; w.ui.root.append(f); const i = f.firstChild, end = () => f.remove(); i.focus(); i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') end(); }; f.onsubmit = (e) => { e.preventDefault(); const t = i.value.trim(); end(); if (!t) return; this.send('say', { t }); w.ui.bubble(w.player.a, t, 5); sfx('bell'); }; f.addEventListener('focusout', () => setTimeout(() => { if (!f.contains(document.activeElement)) end(); }, 150));
  }
  invite(m, g) {
    const P = this.spots(g); if (P.length < 6) return this.w.ui.toast('這附近太擠了，換個空曠一點的地方再玩。'); this.plan = { g, P }; this.ask = m.id; this.send('ask', { to: m.id, g, P }); this.w.ui.toast(`問${m.name}要不要玩「${PLAY[g][0]}」……`); const p = this.plan; wait(25, () => { if (this.ask === m.id && this.plan === p) { this.ask = null; this.w.ui.toast(`${m.name}還沒回答，等一下再問。`); } });
  }
  /* 出題的人排好位置傳給對方，兩邊看到的才會一樣 */
  spots(g) {
    const w = this.w, c = w.player.p, L = [], B = [...w.builder.items.values()].filter((i) => !i.bp.flat), ok = (x, z) => { const h = heightAt(x, z); return h > 0.6 && Math.abs(h - heightAt(x + 0.8, z)) < 0.8 && Math.abs(h - heightAt(x, z + 0.8)) < 0.8 && w.flora.free(x, z, 0.9) && B.every((i) => Math.hypot(i.d.x - x, i.d.z - z) > Math.max(...i.bp.size) + 0.9); }, put = (x, z) => L.push([Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
    if (g === 'race') { const s = Math.random() * TAU, d = Math.random() < 0.5 ? 1 : -1; for (let i = 0; i < 12; i++) { const a = s + d * i / 12 * TAU * 1.5; for (let t = 0; t < 30; t++) { const r = 9 + Math.random() * 11, b = a + (Math.random() - 0.5) * 0.3, x = c.x + Math.sin(b) * r, z = c.z + Math.cos(b) * r; if (ok(x, z)) { put(x, z); break; } } } return L; }
    for (let t = 0; t < 900 && L.length < 20; t++) { const a = Math.random() * TAU, r = 3 + Math.sqrt(Math.random()) * 22, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r; if (ok(x, z) && L.every((q) => Math.hypot(q[0] - x, q[1] - z) > 3)) put(x, z); } return L;
  }

  /* ---------- 一局 ---------- */
  begin(m, { g, P }) {
    const w = this.w; document.querySelector('.toast')?.remove(); w.ui.closeDialog(true); w.ui.closeAll(); w.moveTo = null; w.near = null; const G = this.g = { k: g, id: m.id, name: m.name, P, own: P.map(() => null), t: -3, n: 0, his: 0, T: PLAY[g][1], o: new THREE.Group() }; w.scene.add(G.o); this.sm ||= new THREE.MeshStandardMaterial({ color: '#ffd95e', emissive: '#ffb52e', emissiveIntensity: 1.3, roughness: 0.3 }); this.rm ||= new THREE.MeshBasicMaterial({ color: '#ffe9a0', transparent: true, opacity: 0.85 }); this.sg ||= starGeo(0.34); this.rg ||= new THREE.TorusGeometry(1.15, 0.07, 12, 60);
    G.S = P.map(([x, z]) => { const q = new THREE.Mesh(g === 'race' ? this.rg : this.sg, g === 'race' ? this.rm : this.sm); q.position.set(x, Math.max(0, heightAt(x, z)) + (g === 'race' ? 1.3 : 0.9), z); G.o.add(q); return q; }); const e = this.el = document.createElement('div'); e.className = 'mhud'; e.innerHTML = `<b></b><span></span><i></i><button class="btn soft">結束</button>`; e.querySelector('button').onclick = () => { this.send('end', { to: G.id }); this.stop(); }; w.ui.root.append(e); document.body.classList.add('gaming'); this.hud(); sfx('bell');
  }
  hud() { const g = this.g, e = this.el; if (!g || !e) return; const t = g.t < 0 ? `${Math.ceil(-g.t)}` : `${Math.max(0, Math.ceil(g.T - g.t))} 秒`, s = g.k === 'co' ? `收了 ${g.n + g.his}／${g.P.length}` : g.k === 'vs' ? `你 ${g.n}　${g.name} ${g.his}` : `你 ${g.n}／${g.P.length}　${g.name} ${g.his}／${g.P.length}`; const [b, q, i] = e.children; b.textContent = PLAY[g.k][0]; if (q.textContent !== s) q.textContent = s; if (i.textContent !== t) i.textContent = t; }
  /* 兩人同時碰到同一顆：先碰到的算，完全同時就比代號，兩邊會得到一樣的答案 */
  claim(i, id, t) { const g = this.g, o = g.own[i]; if (i < 0 || i >= g.P.length || g.k === 'race' || o && (o.t < t || o.t === t && o.id <= id)) return; g.own[i] = { id, t }; g.S[i].visible = false; g.n = g.own.filter((q) => q?.id === this.me.id).length; g.his = g.own.filter((q) => q && q.id !== this.me.id).length; this.w.fx.sparkle(g.S[i].position.clone(), 14, id === this.me.id ? '#ffd95e' : '#a8d4ff', 2.2); this.hud(); if (g.n + g.his === g.P.length && !g.all) { g.all = 1; wait(0.6, () => { if (this.g === g) this.finish(); }); } }
  judge() { const g = this.g; if (g.myT != null || g.hisT != null) { if (g.end) return; g.end = 1; wait(0.7, () => { if (this.g === g) this.finish(); }); } }
  finish() {
    const g = this.g, w = this.w; if (!g) return; const m = this.M.get(g.id), a = g.k === 'race' ? g.hisT == null ? g.myT != null ? 1 : g.n - g.his : g.myT == null ? -1 : g.hisT - g.myT : g.n - g.his, all = g.n + g.his >= g.P.length, win = g.k === 'co' ? all : a > 0, tie = g.k !== 'co' && a === 0; const T = g.k === 'co' ? all ? `全部收完了！你收了 ${g.n} 顆，${g.name}收了 ${g.his} 顆。` : `時間到，還差 ${g.P.length - g.n - g.his} 顆。再一次一定可以。` : tie ? '平手！' : g.k === 'race' ? win ? '你先跑完，贏了！' : `${g.name}先跑完了。` : win ? `你贏了，${g.n} 比 ${g.his}！` : `${g.name}贏了，${g.his} 比 ${g.n}。`; this.stop(); sfx(win ? 'done' : 'heart'); w.player.a.play(win ? 'cheer' : 'clap', 2.4); this.sent = 0;
    if (st.onceToday('mate')) wait(0.8, () => w.got(st.mkStar('rest', { t: `跟${g.name}玩了一局`, d: Date.now(), k: 'rest' }))); if (m) w.ui.dialog({ name: PLAY[g.k][0], text: T, options: [['再來一次', () => this.invite(m, g.k)], ['玩別的', () => this.talk(m)]] });
  }
  stop() { const g = this.g; if (!g) return; this.g = null; this.w.scene.remove(g.o); this.el?.remove(); this.el = null; document.body.classList.remove('gaming'); }

  update(dt) {
    const w = this.w; this.t -= dt; if (this.t < 0) { this.t = 5; if (w.mode !== 'title' && w.ui.entered) this.sync(); } if (!this.M.size) return; const P = w.player, now = U.uTime.value;
    const inn = !['play', 'swing', 'fish', 'build', 'focus', 'cinema'].includes(w.mode), f = (P.ground || P.swim ? 0 : 1) | (P.swim ? 2 : 0) | (P.dive ? 4 : 0) | (inn ? 8 : 0), s = [P.p.x, P.p.y, P.p.z, P.yaw, P.sp, f, P.a.pose].map((q) => (typeof q === 'number' ? Math.round(q * 100) / 100 : q)), key = s.join(); if (now - (this.sent || 0) > (key !== this.last ? 0.12 : 2)) { this.sent = now; this.last = key; this.send('s', { s }); }
    for (const m of this.M.values()) { if (!m.on) continue; const a = m.a, d = m.p.distanceTo(m.to), sp = Math.min(6, Math.max(m.sp, d * 2.5)); m.p.lerp(m.to, 1 - Math.exp(-9 * dt)); m.yaw = dampAngle(m.yaw, m.ty, 11, dt); a.group.position.copy(m.p); a.group.rotation.y = m.yaw; a.speed = damp(a.speed || 0, d > 0.05 || m.sp > 0.1 ? sp : 0, 10, dt); a.air = m.f & 1 ? 1 : 0; a.vy = 0; a.swim = m.f & 2 ? 1 : 0; a.group.visible = !(m.f & 8) && ['play', 'swing', 'fish', 'build', 'focus', 'cinema'].includes(w.mode); if (a.group.visible) a.update(dt); const B = w.bear, bx = B.p.x - m.p.x, bz = B.p.z - m.p.z, bd = Math.hypot(bx, bz); if (bd < 1 && bd > 0.01 && !w.riding && !B.seat && a.group.visible) { const k = Math.min(0.06, 1 - bd); B.p.x += bx / bd * k; B.p.z += bz / bd * k; } const q = a.group.visible && !w.ui.zen && !w.peek && w.near?.id !== 'm' + m.id ? w.ui.project(m.p, 1.95) : null, on = q && q.x > 0 && q.x < innerWidth && q.y > 0 && q.y < innerHeight && q.ok && m.p.distanceTo(w.cam.position) < 60; m.e.hidden = !on; if (on) m.e.style.transform = `translate(${q.x}px,${q.y}px) translate(-50%,-100%)`; }
    const g = this.g; if (!g) return; const c = Math.ceil(-g.t); g.t += dt; if (g.t < 0) { if (Math.ceil(-g.t) !== c) sfx('clink', 3); return this.hud(); } if (g.t >= g.T) return this.finish();
    g.S.forEach((q, i) => { if (g.k === 'race') { q.visible = i === g.n || i === g.n + 1; q.scale.setScalar(i === g.n ? 1 + Math.sin(now * 5) * 0.05 : 0.6); q.quaternion.copy(w.cam.quaternion); } else { q.rotation.y = now * 1.8 + i; q.position.y += Math.sin(now * 2.4 + i) * 0.002; } });
    if (w.mode === 'play') { const hit = (i) => { const q = g.S[i]; return Math.hypot(q.position.x - P.p.x, q.position.z - P.p.z) < 1.35 && Math.abs(q.position.y - P.p.y) < 2.6; }; if (g.k === 'race') { if (g.n < g.P.length && hit(g.n)) { w.fx.sparkle(g.S[g.n].position.clone(), 16); g.n++; sfx('star', g.n % 9); this.send('at', { to: g.id, n: g.n, t: g.t }); if (g.n === g.P.length) { g.myT = g.t; this.judge(); } } } else g.S.forEach((q, i) => { if (!g.own[i] && hit(i)) { const t = Math.round(g.t * 100) / 100; sfx('star', g.n % 9); this.send('got', { to: g.id, i, t }); this.claim(i, this.me.id, t); } }); } this.hud();
  }
}
