import * as st from './state.js';
import { heightAt } from './terrain.js';
import { sfx } from './audio.js';
import { U, tween, wait, pick, TAU } from './util.js';
import * as THREE from 'three';
import { EmoteArt } from './emoart.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), night = () => U.uNight.value > 0.5;
/* 個人動作選單：自己的動作、和圓圓一起、呼喚小生物 */
export const TAGS = { me: '我', bear: '圓圓', call: '呼喚' };
export class Emotes {
  constructor(w) { this.w = w; }
  list(tab) {
    const w = this.w, me = (n, f) => [n, () => this.self(f)], play = (p, d, o) => () => { w.player.a.play(p, d); o?.(); };
    if (tab === 'me') return [me('揮揮手', play('wave', 2.4)), me('歡呼', play('cheer', 2.4, () => sfx('done'))), me('鞠躬', play('bow', 1.7)), me('轉圈圈', () => this.spin()), me('跳舞', play('dance', 6, () => this.tune())), me('飛吻', play('kiss', 1.8, () => wait(0.7, () => this.hearts(6)))), me('伸懶腰', play('stretch', 2.6)), me('想一想', play('think', 4)), ['坐下來', () => this.ground('sit')], ['躺著看天空', () => this.ground('relax')], me('舉起星星', play('star', 2.6, () => { w.fx.sparkle(w.player.p.clone().add(V(0, 1.6, 0)), 26, '#ffe9a8', 2.6); sfx('star', 6); })), me('生悶氣', play('sad', 2.6))];
    if (tab === 'bear') return st.guest ? [] : [['抱抱', () => this.near(() => w.hug())], ['擊掌', () => this.near(() => this.five())], ['舉高高', () => this.near(() => this.lift())], ['摸摸頭', () => this.near(() => this.pat())], ['一起跳舞', () => this.near(() => w.dance())], ['一起轉圈', () => this.near(() => this.twirl())], ['背靠背坐', () => this.near(() => this.back2())], ['騎上去', () => this.near(() => w.ride(true))], ['碰鼻子', () => this.near(() => this.nose())]];
    return [[night() ? '螢火蟲' : '蝴蝶', () => this.self(() => w.nature.flies())], ['花瓣風', () => this.self(() => { w.player.a.play('openarms', 2.4); sfx('leaf'); w.nature.halo = { t: 10, c: ['#ffc9da', '#ffffff', '#ffe9a8'] }; })], ['吹泡泡', () => this.self(() => this.bubbles())], ['小螃蟹', () => this.self(() => { w.player.a.play('work', 0.8); for (let i = 0; i < 3; i++) wait(i * 0.3, () => w.nature.crab(this.front(0.8))); })], ['星光', () => this.self(() => this.glow())], ['叫圓圓過來', () => { w.bear.follow = true; w.player.a.play('wave', 1.4); sfx('bear', 2); w.ui.bubble(w.bear.a, '來了！', 1.6); }]];
  }
  front(d) { const P = this.w.player; const p = V(P.p.x + Math.sin(P.yaw) * d, 0, P.p.z + Math.cos(P.yaw) * d); p.y = Math.max(0.02, heightAt(p.x, p.z)); return p; }
  self(f) { const w = this.w; if (w.riding) return w.ui.toast('先從圓圓背上下來。'); if (w.perch) w.unsit(); w.moveTo = null; w.idle = 0; f(); }
  hearts(n) { const w = this.w; w.fx.love(w.player.p.clone().add(V(0, 1.3, 0)), n); sfx('heart'); }
  tune() { [0, 2, 4, 2, 5, 4, 7, 5, 4, 2, 4, 0].forEach((n, i) => wait(i * 0.4, () => sfx('star', n))); }
  spin() { const P = this.w.player, a = P.yaw; P.a.play('spin', 1.5); this.w.busy = 1.4; sfx('jump'); tween(1.35, (k) => { const e = k * k * (3 - 2 * k); P.yaw = a + e * TAU * 2; }, () => { P.yaw = a; P.a.play('openarms', 0.8); }); }
  ground(pose) { const w = this.w, P = w.player; if (w.riding || P.swim) return w.ui.toast('要站在地上才行。'); if (w.perch) w.unsit(); const p = P.p.clone(); w.sitAt({ p: p.clone(), yaw: P.yaw, out: p.clone(), pose: pose === 'sit' ? 'sit' : 'lie', rx: pose === 'sit' ? 0 : -Math.PI / 2, up: pose === 'sit' ? 0.02 : 0.2 }); if (pose !== 'sit') { P.a.hush = true; w.ui.bubble(P.a, pick(['雲在動。', '那朵像圓圓。', '什麼都不做也很好。']), 3); } }
  bubbles() { const w = this.w; w.player.a.play('kiss', 2.2); for (let i = 0; i < 26; i++) wait(0.3 + i * 0.07, () => { const p = this.front(0.45); p.y = w.player.p.y + 1.0; w.extras.bub.add(p, V(Math.sin(w.player.yaw) * (0.7 + Math.random() * 0.6) + Math.random() * 0.4 - 0.2, 0.35 + Math.random() * 0.4, Math.cos(w.player.yaw) * (0.7 + Math.random() * 0.6) + Math.random() * 0.4 - 0.2), 0.05 + Math.random() * 0.11, 3 + Math.random() * 2.5); if (i % 5 === 0) sfx('clink', i / 5); }); }
  glow() { const w = this.w, P = w.player; P.a.play('star', 3); [0, 3, 5, 8].forEach((n, i) => wait(i * 0.2, () => sfx('star', n))); for (let i = 0; i < 40; i++) wait(i * 0.06, () => { const a = i * 0.7, r = 0.75; w.fx.stars.add({ p: P.p.clone().add(V(Math.cos(a) * r, 0.1 + i * 0.045, Math.sin(a) * r)), v: V(-Math.sin(a) * 0.8, 0.5, Math.cos(a) * 0.8), g: 0, drag: 1.5, life: 1.3, s: 0.8, c: pick(['#ffe9a8', '#b9e6ff', '#ffd0e4']), lum: 1.7 }); }); }
  /* 圓圓離太遠就先跑過來，面對面站好再開始 */
  near(f) {
    const w = this.w, P = w.player, B = w.bear; if (w.riding) return w.ui.toast('先從圓圓背上下來。'); if (P.swim) return w.ui.toast('上岸再玩吧。'); if (w.perch) w.unsit(); if (B.p.distanceTo(P.p) > 5) { const q = this.front(2.2); if (q.y < 0.3) { q.x = P.p.x - Math.sin(P.yaw) * 1.8; q.z = P.p.z - Math.cos(P.yaw) * 1.8; } B.p.set(q.x, heightAt(q.x, q.z), q.z); w.fx.puff(B.p, 10, 0.8); sfx('bear', 2); }
    w.face(B); B.tgt = null; B.hold = 2; w.busy = 0.3; w.idle = 0; f();
  }
  /* 讓主角滑到圓圓面前 d 公尺處 */
  close(d, T, f) { const w = this.w, P = w.player, B = w.bear, a = Math.atan2(P.p.x - B.p.x, P.p.z - B.p.z), g = P.p.clone(), h = V(B.p.x + Math.sin(a) * d, 0, B.p.z + Math.cos(a) * d); h.y = heightAt(h.x, h.z); B.yaw = a; P.yaw = a + Math.PI; w.busy = T; w.noPush = T; B.hold = T; tween(0.35, (k) => P.p.lerpVectors(g, h, k), () => f(a)); }
  five() { const w = this.w, P = w.player, B = w.bear; this.close(0.95, 2.4, (a) => { P.a.play('five', 1); B.a.play('five', 1); wait(0.36, () => { const m = P.p.clone().lerp(B.p, 0.45).add(V(0, 1.35, 0)); w.fx.sparkle(m, 18, '#ffe08a', 2.6); sfx('impact'); sfx('star', 5); }); wait(1.05, () => { P.a.play('cheer', 1.2); B.a.play('cheer', 1.2); w.love(1); }); void a; }); }
  pat() { const w = this.w; this.close(0.85, 2.8, () => { w.player.a.play('pet', 2.4); w.bear.a.play('happy', 2.4); wait(0.5, () => w.love(1)); w.ui.bubble(w.bear.a, pick(['嘿嘿。', '再摸一下。', '耳朵後面也要。']), 2); }); }
  nose() { const w = this.w; this.close(0.8, 2.2, () => { w.player.a.play('lean', 1.8); w.bear.a.play('lean', 1.8); wait(0.6, () => { w.love(2); }); }); }
  twirl() { const w = this.w, P = w.player, B = w.bear; this.close(1.0, 5, (a0) => { P.a.play('hold', 4.4); B.a.play('hold', 4.4); this.tune(); const c = P.p.clone().lerp(B.p, 0.5); tween(4.4, (k) => { const a = a0 + (k * k * (3 - 2 * k)) * TAU * 3; for (const [m, s] of [[P, 1], [B, -1]]) { m.p.x = c.x + Math.sin(a) * 0.5 * s; m.p.z = c.z + Math.cos(a) * 0.5 * s; m.p.y = heightAt(m.p.x, m.p.z); m.yaw = a + (s > 0 ? Math.PI : 0); } }, () => { P.a.play('cheer', 1); B.a.play('cheer', 1); w.love(2); }); }); }
  lift() { const w = this.w, P = w.player, B = w.bear; this.close(0.8, 0.4, () => { B.a.play('liftup', 60); const top = () => V(B.p.x, B.p.y + 1.62, B.p.z); w.sitAt({ p: top(), yaw: B.yaw, pose: 'star', out: P.p.clone(), end: () => { B.a.play('idle'); B.hold = 0.6; }, tick: (dt, s) => { B.hold = 1; P.p.copy(top()); P.p.y += Math.abs(Math.sin(s.t * 1.6)) * 0.45; P.yaw = B.yaw += dt * 0.9; } }); sfx('bear', 3); w.love(1); w.ui.bubble(P.a, '好高！', 1.6); }); }
  back2() { const w = this.w, P = w.player, B = w.bear; this.close(0.62, 0.4, (a) => { B.yaw = a + Math.PI; B.a.play('sit', 600); w.sitAt({ p: P.p.clone(), yaw: a, pose: 'sit', out: V(P.p.x + Math.sin(a) * 0.6, P.p.y, P.p.z + Math.cos(a) * 0.6), up: 0.02, end: () => { B.a.play('idle'); B.hold = 0.4; }, tick: () => { B.hold = 1; } }); w.love(1); w.ui.bubble(B.a, pick(['風好舒服。', '這樣就很好。']), 2.6); }); }
}
/* 每個動作的小圖要擺什麼 */
const ART = {'揮揮手': { p:'wave' }, '歡呼': { p:'cheer' }, '鞠躬': { p:'bow',yaw:-0.45 }, '轉圈圈': { p:'spin',spin:1 }, '跳舞': { p:'dance' }, '飛吻': { p:'kiss',x:'heart' }, '伸懶腰': { p:'stretch' }, '想一想': { p:'think' }, '坐下來': { p:'sit',yaw:-0.6 }, '躺著看天空': { p:'lie',flat:1 }, '舉起星星': { p:'star',x:'star' }, '生悶氣': { p:'sad' }, '抱抱': { p:'hug',b:'hug',d:.36 }, '擊掌': { p:'five',b:'five',d:.5 }, '舉高高': { p:'star',b:'liftup',as:'lift' }, '摸摸頭': { p:'pet',b:'happy',d:.5 }, '一起跳舞': { p:'dance',b:'dance',side:1,d:.62 }, '一起轉圈': { p:'hold',b:'hold',as:'twirl' }, '背靠背坐': { p:'sit',b:'sit',as:'back' }, '騎上去': { p:'ride',b:'idle',as:'ride' }, '碰鼻子': { p:'lean',b:'lean',d:.44 }, '花瓣風': { p:'openarms',x:'petal' }, '吹泡泡': { p:'kiss',x:'bubble',yaw:.5 }, '小螃蟹': { p:'cheer',x:'crab' }, '星光': { p:'star',x:'spark' }, '叫圓圓過來': { b:'wave' }, '蝴蝶': { p: 'openarms', x: 'fly' }, '螢火蟲': { p: 'openarms', x: 'spark' } };
for (const k in ART) ART[k].k = k;
/* 選單面板：每顆按鈕是一張會動的角色小圖 */
export function emotePanel(ui, tab = 'me') {
  const old = ui.emo; ui.emo = null; old?.remove(); if (old && tab === true) return; const w = ui.w, d = document.createElement('div'); d.className = 'emo'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', '動作'); ui.emo = d; ui.root.append(d); let t = tab === true ? ui.emoTab || 'me' : tab, L;
  const draw = () => { ui.emoTab = t; L = w.emotes.list(t); d.innerHTML = `<div class="tabs">${Object.entries(TAGS).filter(([k]) => k !== 'bear' || !st.guest).map(([k, n]) => `<button data-k="${k}" aria-selected="${t === k}">${n}</button>`).join('')}</div><div class="tags">${L.map(([n], i) => `<button data-i="${i}" aria-label="${n}"><span>${n}</span></button>`).join('')}</div>`; (w.emoArt ||= new EmoteArt(w)).fill([...d.querySelectorAll('[data-i]')].map((b, i) => [b, ART[L[i][0]]])); };
  d.onclick = (e) => { const k = e.target.closest('[data-k]')?.dataset.k, i = e.target.closest('[data-i]')?.dataset.i; if (k) { t = k; sfx('ui'); return draw(); } if (i !== undefined) { const f = L[+i][1]; sfx('ui'); if (innerWidth < 760) { ui.emo = null; d.remove(); } f(); } }; draw();
}
