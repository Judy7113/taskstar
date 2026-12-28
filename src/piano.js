import * as THREE from 'three';
import * as st from './state.js';
import { save } from './state.js';
import { sfx, initAudio, pianoOn, pianoWarm } from './audio.js';
import { ic } from './ui.js';
import { HANDS } from './actors.js';
import { clamp, damp, wait } from './util.js';

/* 真的能彈的直立鋼琴：22 個白鍵（C3～C6），滑鼠、觸控、電腦鍵盤都可以，屋裡那台琴的鍵也會跟著壓下去 */
const SC = [0, 2, 4, 5, 7, 9, 11], NM = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'], WN = 22, LO = 48;
const wMidi = (i) => LO + Math.floor(i / 7) * 12 + SC[i % 7], isB = (m) => ![0, 2, 4, 5, 7, 9, 11].includes(m % 12), wIdx = (m) => Math.floor((m - LO) / 12) * 7 + SC.filter((s) => s < m % 12 + (isB(m) ? 0 : 0.5)).length - 1; // 黑鍵回傳它左邊的白鍵
const CODE = {}; [['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM'], ['KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU', 'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP']].forEach((r, i) => r.forEach((c, k) => { CODE[c] = LO + i * 12 + k; }));
const CAP = Object.fromEntries(Object.entries(CODE).map(([c, m]) => [m, c.replace(/Key|Digit/, '')]));
/* 都是沒有版權問題的老歌。音名後面的數字是拍長 */
const SONGS = [
  ['小星星', 0.46, 'C C G G A A G2 F F E E D D C2 G G F F E E D2 G G F F E E D2 C C G G A A G2 F F E E D D C2'],
  ['快樂頌', 0.42, 'E E F G G F E D C C D E E1.5 D.5 D2 E E F G G F E D C C D E D1.5 C.5 C2'],
  ['生日快樂', 0.5, 'G.75 G.25 A G c B2 G.75 G.25 A G d c2 G.75 G.25 g e c B A2 f.75 f.25 e c d c2'],
  ['小蜜蜂', 0.4, 'G E E2 F D D2 C D E F G G G2 G E E2 F D D2 C E G G C3'],
  ['倫敦鐵橋', 0.36, 'G1.5 A.5 G F E F G2 D E F2 E F G2 G1.5 A.5 G F E F G2 D2 G2 E C3'],
].map(([name, beat, s]) => ({ name, beat, n: s.split(' ').map((q) => { const c = q[0], up = c === c.toLowerCase(); return [60 + SC['CDEFGAB'.indexOf(c.toUpperCase())] + (up ? 12 : 0), +(q.slice(1) || 1)]; }) }));
const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; }, $ = (s, r) => r.querySelector(s);

/* 屋裡那台琴的鍵：白鍵、黑鍵各一個 InstancedMesh */
export class Piano {
  constructor(house, x, D) {
    this.h = house; this.x = x; this.zk = -D + 0.6; this.g = new THREE.Group(); this.press = new Float32Array(37); this.vis = new Float32Array(37); this.arm = HANDS;
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, 0, d / 2), mk = (g, c, n, r) => { const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#fff', roughness: r }), n); m.userData.own = 1; m.receiveShadow = true; m.frustumCulled = false; for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(c)); this.g.add(m); return m; };
    this.W = mk(box(0.0562, 0.03, 0.17), '#fffdf6', 22, 0.3); this.B = mk(box(0.03, 0.03, 0.105), '#2f2830', 15, 0.35); this.map = []; let w = 0, b = 0; for (let i = 0; i < 37; i++) { const m = LO + i, k = isB(m); this.map.push(k ? { M: this.B, i: b++, x: x - 0.64 + (wIdx(m) + 1) * 0.0582, y: 0.706, c: '#2f2830' } : { M: this.W, i: w++, x: x - 0.611 + wIdx(m) * 0.0582, y: 0.68, c: '#fffdf6' }); }
    this.o = new THREE.Object3D(); this.c = new THREE.Color(); this.hint = -1; this.first = true; this.draw(1);
  }
  draw(dt) {
    let ch = this.first; for (let i = 0; i < 37; i++) { const v = damp(this.vis[i], this.press[i], this.press[i] ? 40 : 16, dt), hot = this.hint === LO + i ? 1 : 0; if (!this.first && Math.abs(v - this.vis[i]) < 1e-4 && this.map[i].h === hot) continue; this.vis[i] = v; const q = this.map[i]; q.h = hot; this.o.position.set(q.x, q.y, this.zk - 0.085); this.o.rotation.x = v * 0.085; this.o.updateMatrix(); q.M.setMatrixAt(q.i, this.o.matrix); q.M.setColorAt(q.i, this.c.set(q.c).lerp(new THREE.Color(hot ? '#ffc83d' : '#ffb38f'), hot ? 0.85 : v * 0.55)); ch = true; }
    this.first = false; if (ch) for (const m of [this.W, this.B]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }
  update(dt) { this.draw(dt); const a = this.arm; a.l = damp(a.l, 0, 11, dt); a.r = damp(a.r, 0, 11, dt); a.hy = damp(a.hy, a.to || 0, 5, dt); if (this.auto) this.play(dt); }

  /* 彈奏畫面 */
  open() {
    if (this.el) return; const h = this.h, w = h.w; initAudio(); pianoWarm(60, 72); this.held = new Map(); this.song = null; this.at = 0; this.auto = null; w.ui.modal = true; w.near = null; document.body.classList.add('gaming'); for (const k in w.keys) w.keys[k] = false; const touch = w.ui.touch;
    this.el = el(`<section class="pno" role="dialog" aria-label="彈鋼琴"><div class="top"><div class="songs" role="group" aria-label="選歌">${['自由彈', ...SONGS.map((s) => s.name)].map((n, i) => `<button data-s="${i - 1}" aria-pressed="${!i}">${n}</button>`).join('')}</div><button class="x" aria-label="離開鋼琴">${ic('close')}</button></div><p class="say" aria-live="polite"></p><div class="ctl"><button data-x="demo">聽一次</button><button data-x="re">從頭</button><button data-x="snd">打開聲音</button><button data-x="lt" aria-label="往低音">‹<span> 低音</span></button><button data-x="rt" aria-label="往高音"><span>高音 </span>›</button></div><div class="kb"></div></section>`);
    w.ui.root.append(this.el); const kb = this.kb = $('.kb', this.el); this.el.onclick = (e) => { const s = e.target.closest('[data-s]'), x = e.target.closest('[data-x]')?.dataset.x; if (e.target.closest('.x')) return this.close(); if (s) return this.pickSong(+s.dataset.s); if (x === 'demo') this.auto ? this.stopAuto() : this.demo(); if (x === 're') { this.stopAuto(); this.at = 0; this.say(); } if (x === 'lt') this.shift(-7); if (x === 'rt') this.shift(7); if (x === 'snd') { st.S.settings.sound = true; save(); initAudio(); this.say(); } document.activeElement?.blur?.(); };
    const at = (e) => { const k = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.pno [data-m]'); return k ? +k.dataset.m : null; };
    kb.onpointerdown = (e) => { e.preventDefault(); initAudio(); try { kb.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有指標可捕捉 */ } this.slide('p' + e.pointerId, at(e), true); }; kb.onpointermove = (e) => { if (this.held.has('p' + e.pointerId)) this.slide('p' + e.pointerId, at(e)); }; kb.onpointerup = kb.onpointercancel = (e) => { this.up('p' + e.pointerId); this.held.delete('p' + e.pointerId); }; kb.oncontextmenu = (e) => e.preventDefault();
    this.kd = (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return this.close(); } const m = CODE[e.code]; if (m === undefined) { if (!['Tab', 'Enter', 'Space'].includes(e.code)) return; return e.stopImmediatePropagation(); } e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.slide(e.code, m, true); }; this.ku = (e) => { if (CODE[e.code] === undefined) return; this.up(e.code); this.held.delete(e.code); }; this.bl = () => { for (const k of [...this.held.keys()]) this.up(k); this.held.clear(); };
    this.rs = () => { this.keys(); }; addEventListener('keydown', this.kd, true); addEventListener('keyup', this.ku, true); addEventListener('blur', this.bl); addEventListener('resize', this.rs); this.touch = touch; this.keys(); this.say();
  }
  close() { if (!this.el) return; this.stopAuto(); this.bl(); removeEventListener('keydown', this.kd, true); removeEventListener('keyup', this.ku, true); removeEventListener('blur', this.bl); removeEventListener('resize', this.rs); this.el.remove(); this.el = null; this.press.fill(0); this.hint = -1; this.arm.to = 0; this.h.w.ui.modal = false; document.body.classList.remove('gaming'); this.h.getOff(); }
  /* 依畫面寬度決定一次放幾個白鍵；選了歌就把整首會用到的音都放進來 */
  keys() {
    const W = Math.min(innerWidth, 1180) - 16; let n = clamp(Math.floor(W / 44), 8, WN), lo = this.lo ?? 7; if (this.song) { const L = this.song.n.map((q) => wIdx(q[0])), a = Math.min(...L), b = Math.max(...L); n = Math.max(n, b - a + 1); if (lo > a || lo + n - 1 < b) lo = a; } else if (n < 15) lo = this.lo ?? 7; lo = clamp(n >= WN ? 0 : lo, 0, WN - n); this.lo = lo; this.n = n; let s = '';
    for (let i = lo; i < lo + n; i++) { const m = wMidi(i); s += `<i class="w" data-m="${m}"><b>${NM[i % 7]}</b>${this.touch || !CAP[m] ? '' : `<kbd>${CAP[m]}</kbd>`}</i>`; } for (let i = lo; i < lo + n - 1; i++) { const m = wMidi(i) + 1; if (isB(m)) s += `<i class="b" data-m="${m}" style="left:${(i - lo + 1) / n * 100}%;width:${60 / n}%">${this.touch || !CAP[m] ? '' : `<kbd>${CAP[m]}</kbd>`}</i>`; }
    this.kb.innerHTML = s; for (const x of ['lt', 'rt']) $(`[data-x=${x}]`, this.el).hidden = n >= WN; $('[data-x=lt]', this.el).disabled = lo <= 0; $('[data-x=rt]', this.el).disabled = lo >= WN - n; this.mark();
  }
  shift(d) { this.lo = clamp(this.lo + d, 0, WN - this.n); this.keys(); }
  mark() { if (!this.el) return; const nx = this.song && this.at < this.song.n.length ? this.song.n[this.at][0] : -1; this.hint = nx; for (const k of this.kb.children) { const m = +k.dataset.m; k.classList.toggle('on', !!this.press[m - LO]); k.classList.toggle('next', m === nx); } }
  say(t) { const s = $('.say', this.el), S = this.song; $('[data-x=demo]', this.el).hidden = $('[data-x=re]', this.el).hidden = !S; $('[data-x=demo]', this.el).textContent = this.auto ? '停下來' : '聽一次'; $('[data-x=snd]', this.el).hidden = !!st.S.settings.sound; s.textContent = t || (!st.S.settings.sound ? '現在是靜音，打開聲音才聽得到。' : S ? (this.auto ? `先聽一次《${S.name}》` : `跟著亮起來的鍵彈，${this.at}／${S.n.length}`) : this.touch ? '隨便按按看，也可以滑過去。' : '用滑鼠點，或按鍵盤上標的字母。'); this.mark(); }
  pickSong(i) { this.stopAuto(); this.song = SONGS[i] || null; this.at = 0; for (const b of this.el.querySelectorAll('[data-s]')) b.setAttribute('aria-pressed', +b.dataset.s === i); this.keys(); this.say(); }

  down(m, v = 0.8) {
    const i = m - LO; if (i < 0 || i > 36) return null; this.press[i]++; const a = this.arm, h = this.h; if (i < 18) a.l = 1; else a.r = 1; a.to = (18 - i) / 18 * 0.32; const q = this.map[i]; if (h.puffs.length < 24) h.puff(new THREE.Vector3(q.x, 0.76, this.zk), ['#ff9dc0', '#ffd95e', '#9fd8ff', '#b9e6a4', '#cdb6ff'][m % 5], 0.02, new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.65, -0.05), 1.3); this.mark(); return pianoOn(m, v);
  }
  slide(id, m, force) { const o = this.held.get(id); if (o && o.m === m) return; this.up(id); if (m === null || m === undefined) { this.held.set(id, { m: null }); return; } if (this.auto) this.stopAuto(); this.held.set(id, { m, v: this.down(m, force ? 0.85 : 0.7) }); this.follow(m); }
  up(id) { const o = this.held.get(id); if (!o || o.m === null) return; this.lift(o.m, o.v); this.held.set(id, { m: null }); }
  lift(m, v) { const i = m - LO; if (i >= 0 && i < 37) this.press[i] = Math.max(0, this.press[i] - 1); v?.off(); this.mark(); }
  follow(m) {
    const S = this.song; if (!S) return; if (this.at >= S.n.length) this.at = 0; if (S.n[this.at][0] !== m) return; this.at++; if (this.at < S.n.length) return this.say(); const h = this.h, w = h.w; this.say(`《${S.name}》彈完了，好聽！`); wait(0.35, () => { if (!this.el) return; sfx('done'); for (let i = 0; i < 14; i++) h.puff(new THREE.Vector3(this.x + (Math.random() - 0.5) * 1.3, 1.2, this.zk), ['#ff9dc0', '#ffd95e', '#9fd8ff'][i % 3], 0.035, new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.8 + Math.random() * 0.4, 0.1), 1.8); if (h.bear) w.bear.a.play('cheer', 2.4, 'sit'); });
  }
  demo() { const S = this.song; if (!S) return; this.at = 0; this.auto = { i: 0, t: 0.25, off: 0 }; this.say(); }
  stopAuto() { const a = this.auto; if (!a) return; this.auto = null; if (a.m) this.lift(a.m, a.v); this.at = 0; if (this.el) this.say(); }
  play(dt) { const a = this.auto, S = this.song; a.t -= dt; if (a.m && a.t < a.off) { this.lift(a.m, a.v); a.m = 0; } if (a.t > 0) return; if (a.m) { this.lift(a.m, a.v); a.m = 0; } if (a.i >= S.n.length) { this.auto = null; this.at = 0; return this.say('換你了，跟著亮起來的鍵彈。'); } const [m, l] = S.n[a.i++]; this.at = a.i - 1; a.m = m; a.v = this.down(m, 0.7); a.t += l * S.beat; a.off = Math.min(0.07, l * S.beat * 0.2); }
}
