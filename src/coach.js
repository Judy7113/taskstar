/* 帶路的：第一次上島的介紹、每個功能第一次打開的一句話、角色拜託的事和地上的指引 */
import * as THREE from 'three';
import * as st from './state.js';
import { save } from './state.js';
import * as W from './wishes.js';
import { ic } from './ui.js';
import { who } from './locals.js';
import { GAMES } from './games.js';
import { heightAt, REGIONS } from './terrain.js';
import { sfx } from './audio.js';
import { FID } from './fish.js';
import { flyTo, here } from './atlas.js';
import { clamp, dayKey, wait } from './util.js';

const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* 主畫面每顆按鈕是做什麼的，一次說一個：[指著誰, 標題, 一句話] */
const BUTTONS = [
  ['.dock [data-go=tasks]', '任務', '寫下今天要做的事，做完就有星星。'],
  ['.dock [data-go=map]', '地圖', '點一座島，直接飛過去。'],
  ['.dock [data-go=build]', '建造', '用星光蓋房子、種樹。'],
  ['.dock [data-go=shop]', '換風景', '換季節和天空，也能把島變大。'],
  ['.dock [data-go=wear]', '衣櫃', '幫你和圓圓換衣服。'],
  ['.dock [data-go=jar]', '星星瓶', '你的星星都住在這裡。'],
  ['.dock [data-go=friends]', '好友', '加朋友，去對方的島上玩。'],
  ['.dock [data-go=stars]', '星圖', '看最近兩週拿了幾顆星。'],
  ['.dock [data-go=settings]', '設定', '調時間、畫質和聲音。'],
  ['.emob', '動作', '揮手、坐下、跳舞。'],
  ['.eye:not(.emob)', '藏按鈕', '只留下風景，再按一次就回來。'],
];
/* 每個地方第一次進去時說的一句話 */
const TIPS = {
  map: '點一座島就會飛過去。寫著 Lv. 的，等小島升到那一級就會升起來。',
  tasks: '寫下想做的事，加進今天。做完按左邊的圓圈，星星就會飛進瓶子。',
  build: '挑一個想蓋的，放到島上，再用星光把它蓋好。之後還可以一直升級。',
  shop: '點一下就能先試看，喜歡再用星光解鎖。「擴島」可以買新的地。',
  wear: '點一下就會穿上。上面可以切換你和圓圓。',
  friends: '在「加好友」分頁加朋友，就能去對方的島上逛逛。',
  stars: '做完任務的日子會亮起一顆星。做得越多，星星越高。',
  house: '走到家具旁邊，會跳出可以做的事。升級小屋，裡面會越來越豐富。',
  fish: '浮標沉下去的時候按下去，再讓力道停在綠色的地方。',
  buildput: '移到喜歡的位置，綠色就是可以放。可以轉方向，再按放下。',
  dive: '把鏡頭轉向哪裡，就往哪裡游。大貝殼裡有珍珠，寶箱裡有星星。',
  focus: '坐下來專心一段時間。時間到了，圓圓會叫你。',
  swing: '抓準節奏往前盪，會越盪越高。',
};
const gift = (n) => Array.from({ length: n }, (_, i) => st.mkStar(Object.keys(st.KINDS)[i % 5], { t: '圓圓的見面禮', d: Date.now(), k: 'life' }));

export class Coach {
  constructor(ui) { this.ui = ui; this.w = ui.w; this.stage = ''; this.t = 0; this.v = V3(0, 0, 0); }

  /* ---------- 第一次上島 ---------- */
  begin(again = false) {
    if (st.guest || this.on) return; this.on = true; this.again = again; const ui = this.ui; ui.closeAll(); ui.look(false); ui.menu(false); ui.modal = true; ui.hud(); this.layer = el('<div class="coach" role="dialog" aria-modal="true" aria-label="認識小島"><i class="spot"></i><section class="glass"></section></div>'); ui.root.append(this.layer);
    this.layer.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') this.skip(); }); this.layer.addEventListener('click', (e) => { if (e.target === this.layer && this.i >= 0) this.layer.querySelector('.btn')?.click(); }); addEventListener('resize', this.fix = () => this.layer && this.step(this.i)); this.step(-1);
  }
  step(i) {
    const L = this.layer, c = L.querySelector('section'), sp = L.querySelector('.spot'), narrow = innerWidth <= 640, n = BUTTONS.length; this.i = i; if (i >= n) return this.shown();
    if (i < 0) { this.ui.menu(false); sp.hidden = true; L.classList.add('mid'); c.style.cssText = ''; c.innerHTML = `<h3>${this.again ? '再認識一次' : '歡迎來到你的島'}</h3><p>帶你認識每顆按鈕，一下子就好。</p><div class="cb"><button class="skip">先自己逛</button><button class="btn">開始</button></div>`; } else {
      const [q, t, d] = BUTTONS[i], menu = narrow && q.startsWith('.dock'); const was = !!this.ui.root.querySelector('.many.open'); this.ui.menu(menu); if (menu && !was) for (const ms of [250, 700]) setTimeout(() => this.layer === L && this.i === i && this.step(i), ms); const r = this.ui.root.querySelector(q)?.getBoundingClientRect(); if (!r?.width) return this.step(i + 1);
      sp.hidden = false; L.classList.remove('mid'); const R = Math.max(r.width, r.height) / 2 + 5, cx = r.left + r.width / 2; sp.style.cssText = `left:${cx - R}px;top:${r.top + r.height / 2 - R}px;width:${R * 2}px;height:${R * 2}px`;
      c.innerHTML = `<h3>${t}</h3><p>${d}</p><div class="cb"><button class="skip">跳過</button><span class="dots" role="img" aria-label="第 ${i + 1} 個，共 ${n} 個">${BUTTONS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</span><button class="btn">${i === n - 1 ? '好了' : '下一個'}</button></div>`;
      const w = c.offsetWidth, h = c.offsetHeight, up = r.top > innerHeight / 2, nav = menu ? this.ui.root.querySelector('.hud nav').getBoundingClientRect().bottom : 0, lab = r.bottom + (menu ? 0 : 22), x = clamp(cx - w / 2, 12, innerWidth - w - 12), y = up ? r.top - h - 18 : Math.max(nav, lab) + 14; c.style.cssText = `left:${x}px;top:${clamp(y, 10, innerHeight - h - 10)}px;--ax:${clamp(cx - x, 22, w - 22)}px`; c.classList.toggle('up', up); c.classList.toggle('na', !!menu); L.classList.toggle('inm', !!menu);
    }
    c.querySelector('.skip').onclick = () => { sfx('ui'); this.skip(); }; const go = c.querySelector('.btn'); go.onclick = () => { sfx('clink', Math.max(0, i + 1) % 8); this.step(i + 1); }; if (!this.ui.touch) go.focus({ preventScroll: true });
  }
  shut() { removeEventListener('resize', this.fix); this.layer?.remove(); this.layer = null; this.ui.menu(false); this.ui.modal = !!this.ui.open; }
  skip() { this.shut(); this.on = false; if ((st.S.tour || 0) < 2 && !this.again) { st.S.tour = 4; st.grant(gift(2)); wait(1, () => st.deposit(gift(8))); save(); } else if (!st.S.tour) { st.S.tour = 4; save(); } this.ui.hud(); if (!this.again) this.ui.toast('想再看介紹，到「設定」裡按一下。'); }
  shown() { this.shut(); if (this.again && (st.S.tour || 4) > 1) { this.on = false; return this.ui.hud(); } this.pick(true); }
  /* 走過去撿星星 */
  pick(drop) { this.on = true; this.stage = 'pick'; st.S.tour = 2; if (drop) st.grant(gift(2)); save(); this.hint(this.ui.touch ? '有星星掉下來了！推左下角的圓盤走過去。' : '有星星掉下來了！按 WASD，或點地面走過去。', { n: 1 }); }
  /* 流星雨：整片落下來，再一起收進口袋 */
  shower() {
    const w = this.w, P = w.player, M = w.meteors; this.stage = 'rain'; st.S.tour = 3; this.hint(''); this.ui.closeDialog(); w.moveTo = null; P.sp = 0; let a = w.orb.yaw; const ba = Math.atan2(w.bear.p.x - P.p.x, w.bear.p.z - P.p.z) - a, bd = Math.atan2(Math.sin(ba), Math.cos(ba)); if (Math.abs(bd) < 0.9) a += (bd > 0 ? -1 : 1) * (1.1 - Math.abs(bd)); /* 圓圓站在鏡頭前就換個角度 */ this.tod = w.sky.tod; w.goTod(20.8, 1.5); const back = V3(Math.sin(a), 0, Math.cos(a)); w.mode = 'cinema'; this.ui.letterbox(true); P.a.play('star', 4);
    w.cine = { t: 0, p0: w.camPos.clone(), l0: w.camLook.clone(), p1: P.p.clone().addScaledVector(back, 10.5).setY(P.p.y + 3.4), l1: P.p.clone().addScaledVector(back, -3).setY(P.p.y + 3.2), dur: 9 };
    const l = gift(8); st.S.falling.push(...l); save(); wait(0.7, () => { sfx('done'); w.rain(l); for (let i = 0; i < 16; i++) { const an = Math.random() * 6.28, d = 7 + Math.random() * 13, x = P.p.x + Math.cos(an) * d, z = P.p.z + Math.sin(an) * d; M.drop({ fake: true, tier: 1, kind: 'life' }, x, z, 0.2 + i * 0.17, ['#ffd05c', '#6fa8ff', '#ff8a73', '#b897ff', '#7fd49a'][i % 5]); } });
    wait(5.4, () => { M.list.forEach((s, i) => { if (s.star.fake) { this.w.fx.sparkle(s.g.position, 9, s.color, 2); M.scene.remove(s.g); s.dead = true; } else { s.state = 'get'; s.t = -i * 0.05; s.p0 = s.g.position.clone(); if (s.beam) s.g.remove(s.beam); } }); M.list = M.list.filter((s) => !s.dead); });
    wait(7.4, () => { w.cine = null; w.mode = 'play'; this.ui.letterbox(false); this.stage = 'jar'; w.openJar(); });
  }
  /* 到瓶子裡：星星從瓶口一顆顆掉進來，互相碰撞 */
  pour() { const w = this.w; if (this.tod !== undefined) { w.todOff?.(); w.todT = false; w.todOff = null; w.sky.tod = st.S.tod = this.tod; this.tod = undefined; } this.ui.jh?.classList.add('tour'); let i = 0; for (const it of this.w.jarView.items.values()) { const a = i * 2.4; it.b.setTranslation({ x: Math.cos(a) * 0.32, y: 4.3 + i * 0.85, z: Math.sin(a) * 0.32 }, true); it.b.setLinvel({ x: 0, y: -1, z: 0 }, true); i++; } this.stage = 'merge'; this.t = 0; }
  merged() { if (this.stage !== 'merge') return; this.stage = 'leave'; this.rings(null); this.hint('變成糖果星了！一直合下去，會越來越亮。看夠了，按叉叉回島上。', { mid: true, n: 2 }); this.ui.jh?.querySelector('.x')?.classList.add('look'); }
  done() {
    this.stage = ''; this.on = false; st.S.tour = 4; (st.S.seen ||= {}).jar = 1; this.hint(''); this.rings(null); save(); this.ui.hud(); const task = !st.S.tasks.length;
    this.ui.dialog({ name: '圓圓', text: task ? '最後一步！寫下一件今天要做的小事，像是「喝一杯水」。真的做完再按圓圈，星星就會飛進瓶子。' : '這樣你就會了！島上的朋友也會請你幫忙，去找他們說說話吧。', options: [task && ['寫下第一件事', () => this.ui.panel('tasks'), { k: 'task' }], ['等一下再寫，先逛逛', () => {}]].filter(Boolean) });
  }
  /* 兩顆一樣的星星，用圈圈標出來 */
  rings(p) { if (!p) { this.rg?.forEach((e) => e.remove()); this.rg = null; return; } this.rg ||= [0, 1].map(() => { const e = el('<i class="ring"></i>'); this.ui.root.append(e); return e; }); p.forEach((q, i) => { this.rg[i].style.transform = `translate(${q.x}px,${q.y}px)`; }); }
  pair() { const L = [...this.w.jarView.items.values()]; for (let t = 1; t < 5; t++) { const q = L.filter((x) => x.star.tier === t).sort((a, b) => b.b.translation().z - a.b.translation().z); if (q.length > 1) return q.slice(0, 2); } return null; }

  /* ---------- 小提示 ---------- */
  hint(t, o = {}) { this.hn?.remove(); this.hn = null; if (!t) return; this.hn = el(`<div class="hintc glass ${o.mid ? 'low' : ''}" role="status">${o.n ? `<b>${o.n}／3</b>` : ''}<p>${esc(t)}</p>${o.ok ? '<button>知道了</button>' : ''}</div>`); this.ui.root.append(this.hn); const e = this.hn; if (o.ok) { e.querySelector('button').onclick = () => { sfx('ui'); if (this.hn === e) this.hint(''); }; setTimeout(() => { if (this.hn === e) this.hint(''); }, 12000); } }
  /* 第一次進來才說一次 */
  tip(k) {
    const s = (st.S.seen ||= {}); if (!TIPS[k] || s[k] || this.on || st.guest) return; s[k] = 1; save(); const sh = this.ui.sheet; if (!sh || this.ui.open !== k) return this.hint(TIPS[k], { ok: true });
    const e = el(`<div class="tipc glass"><i>${ic('star')}</i><p>${TIPS[k]}</p><button aria-label="知道了">知道了</button></div>`); sh.querySelector('header').after(e); e.querySelector('button').onclick = () => { sfx('ui'); e.remove(); };
  }

  /* ---------- 角色拜託的事 ---------- */
  jobs() { const S = st.S, L = S.jobs || []; const ok = L.filter((j) => (j.k ? j.d === dayKey() && W.asked(j.id) : W.wish(j.id) && W.level(j.id) === j.n)); if (ok.length !== L.length) { S.jobs = ok; save(); } return ok; }
  has(id) { return this.jobs().some((j) => j.id === id); }
  info(j) {
    const nm = j.nm || who(j.id)?.name || '', k = j.k || W.wish(j.id)[0], need = j.k ? 1 : W.wish(j.id)[1], game = k === 'game', have = game ? 0 : Math.min(need, W.have(k)), ready = j.k ? have >= 1 : W.ready(j.id);
    return { nm, k, need, have, ready, game, t: game ? `陪${nm}玩「${GAMES[who(j.id).game].title}」` : `帶 ${W.count(k, need)}給${nm}`, c: who(j.id)?.opt.scarf || '#d06388' };
  }
  take(j) { const S = st.S; if (st.guest || this.has(j.id)) return; (S.jobs ||= []).push(j); save(); sfx('done'); this.ui.hud(); const s = (S.seen ||= {}); this.track = j.id; this.nx = 0; if (!s.job) { s.job = 1; save(); this.hint('接下來了！左邊的清單多了這件事。跟著星星走就會到，之後想看再點它。', { ok: true }); } else this.ui.toast('放進左邊的清單了，跟著星星走就會到。'); }
  rows(max = 9) { const L = this.jobs(); return L.slice(0, max).map((j) => { const q = this.info(j); return `<button class="jb ${q.ready ? 'rdy' : ''} ${this.track === j.id ? 'on' : ''}" data-job="${j.id}" style="--c:${q.c}"><i>${esc(q.nm[0])}</i><span>${esc(q.t)}</span><em>${q.ready ? '去交給他' : q.game ? '去玩' : `${q.have}/${q.need}`}</em></button>`; }).join(''); }
  open(id) {
    const j = this.jobs().find((x) => x.id === id); if (!j) return; const q = this.info(j), on = this.track === id, spot = this.where(j), far = !spot.no && here(spot) !== here(this.w.player.p) ? here(spot) : null;
    this.ui.dialog({ name: `${q.nm}拜託的事`, text: q.ready ? `準備好了，回去找${q.nm}吧。` : `${j.k ? `${q.nm}今天想要${W.nameOf(q.k)}。` : W.wish(j.id)[2]}${q.game ? '' : `\n${spot.no || W.where(q.k) + `，現在有 ${q.have}／${q.need}。`}`}`, options: [spot.no ? null : on ? ['不用帶路了', () => { this.track = null; this.ui.hud(); }] : [far ? '跟著星星走過去' : '帶我去', () => { this.track = id; this.nx = 0; this.ui.hud(); }, far ? {} : { k: 'task' }], far && [`直接飛到${far.name}`, () => { this.track = id; this.nx = 0; this.ui.hud(); flyTo(this.w, far); }, { k: 'task' }], ['這件先不做', () => { st.S.jobs = st.S.jobs.filter((x) => x.id !== id); if (on) this.track = null; save(); this.ui.hud(); }]].filter(Boolean) });
  }
  /* 這件事現在該去哪裡 */
  where(j) {
    const w = this.w, q = this.info(j), P = w.player.p, d = who(j.id), n = [...w.npcs, w.bear, ...w.locals.list].find((x) => x.id === (d ? 'local_' + j.id : j.id)), near = (L) => L.map((o) => ({ x: o.x, z: o.z, d: Math.hypot(o.x - P.x, o.z - P.z) })).sort((a, b) => a.d - b.d)[0];
    if (q.ready || q.game) { if (n) return { x: n.p.x, z: n.p.z, t: q.nm }; const r = REGIONS.find((g) => g.id === j.id); return r ? { x: r.x + d.at[0], z: r.z + d.at[1], t: q.nm } : { no: '現在找不到他，晚點再來看看。' }; }
    const nm = W.nameOf(q.k); if (FID[q.k]) return { x: w.pier.seat.x, z: w.pier.seat.z, t: '到這裡釣魚' };
    if (q.k === 'shell') { const s = near(w.shells); return s ? { ...s, t: '撿貝殼' } : { no: '今天的貝殼都撿完了，明天沙灘上會有新的。' }; }
    if (q.k === 'flower') { const s = near([...w.builder.items.values()].filter((i) => i.d.type === 'garden' && i.d.tier).map((i) => i.d)); return s ? { ...s, t: '到花圃澆水' } : { no: '花要從花圃來。先打開「建造」，蓋一座花圃吧。' }; }
    if (q.k === 'pearl') { const s = near((w.dive.clams || []).filter((c) => c.p && !c.done).map((c) => c.p)) || { x: 0, z: 28 }; return { x: s.x, z: s.z, t: '潛下去找大貝殼' }; }
    if (q.k === 'honey') { const s = w.scenery.acts.find((a) => a.o.id === 'hive'); return s ? { x: s.x, z: s.z, t: '看看蜂箱' } : { no: '要等薰衣草丘升起來，才有蜂蜜。' }; }
    const day = { glass: 'hnet', icicle: 'icicle', candy: 'candy', relic: 'relic', tealeaf: 'teatray', dust: 'dust' }[q.k]; if (day) { const s = w.scenery.acts.find((a) => a.o.id === day); return s ? { x: s.x, z: s.z, t: s.o.label } : { no: W.where(q.k) + '。那座島還沒升起來。' }; }
    const done = st.S.used.treeD === dayKey() ? st.S.used.trees || [] : [], sp = (t) => (q.k === 'apple' ? t.sp === 'oak' : W.FROM[t.sp] === q.k), T = w.flora.trees.filter((t) => !t.gone && sp(t)), s = near(T.filter((t) => q.k === 'apple' || !done.includes(Math.round(t.x) + ',' + Math.round(t.z))));
    return s ? { ...s, t: `搖一搖，有${nm}` } : { no: T.length ? '今天能搖的樹都搖過了，明天再來。' : `島上還沒有會掉${nm}的樹。到「建造」的「種樹」看看，或等小島再升級。` };
  }
  /* 隔著海的地方，先走到相連的那座島，不會帶你直直走進海裡 */
  via(P, g) {
    const at = (x, z) => REGIONS.filter((r) => r.up >= 1 && Math.hypot(x - r.x, z - r.z) < r.r * 1.12).sort((a, b) => Math.hypot(x - a.x, z - a.z) / a.r - Math.hypot(x - b.x, z - b.z) / b.r)[0], a = at(P.x, P.z), b = at(g.x, g.z); if (!a || !b || a === b) return g;
    const up = (r) => { const L = [r]; while (r.link && L.length < 12) L.push(r = r.link); return L; }, A = up(a), B = up(b), c = A.find((r) => B.includes(r)); if (!c) return g; const next = a === c ? B[B.indexOf(c) - 1] : A[1], d = Math.hypot(next.x - a.x, next.z - a.z), k = Math.min(1, (a.r * 1.12 + 2) / d); return { x: a.x + (next.x - a.x) * k, z: a.z + (next.z - a.z) * k };
  }
  /* 頭上的小旗子，加上地上一串往那邊跑的星星 */
  point(g, dt) {
    const w = this.w, P = w.player.p, show = g && w.mode === 'play' && !this.ui.modal && !this.ui.zen && !w.games.cur; if (!show) { if (this.fl) this.fl.hidden = true; return; } const D = Math.hypot(g.x - P.x, g.z - P.z); this.fl ||= this.ui.root.appendChild(el('<div class="flag" hidden><b></b><i></i></div>')); const f = this.fl; f.hidden = D < 2.6; if (f.hidden) return;
    const s = `${g.t}　${Math.round(D)} 步`; if (this.fs !== s) { this.fs = s; f.firstChild.textContent = s; this.fw = f.firstChild.offsetWidth / 2 + 12; } const y = Math.max(0, heightAt(g.x, g.z)) + (g.h || 2.5), p = this.ui.project({ x: g.x, y, z: g.z }); let { x, y: Y } = p; if (!p.ok) { x = innerWidth - x; Y = innerHeight; } const m = this.fw || 84, cx = clamp(x, m, innerWidth - m), cy = clamp(Y, 120, innerHeight - (this.ui.touch ? 210 : 110)), off = !p.ok || cx !== x || cy !== Y; f.classList.toggle('off', off); f.style.transform = `translate(${cx}px,${cy}px)`; f.lastChild.style.transform = off ? `rotate(${Math.atan2(Y - cy, x - cx) - Math.PI / 2}rad)` : '';
    if ((this.tr = (this.tr || 0) - dt) < 0 && !w.player.dive) { this.tr = 0.13; this.ph = ((this.ph || 0) + 0.11) % 1; const q = this.via(P, g), dx = q.x - P.x, dz = q.z - P.z, L = Math.hypot(dx, dz) || 1, r = Math.min(L, 1.2 + this.ph * 6.5), X = P.x + dx / L * r, Z = P.z + dz / L * r; w.fx.stars.add({ p: V3(X, Math.max(0, heightAt(X, Z)) + 0.3, Z), v: V3(dx / L * 0.9, 0.12, dz / L * 0.9), life: 0.9, s: 0.95, c: '#ffd05c', lum: 1.9 }); }
  }
  update(dt) {
    const w = this.w, m = w.player.dive ? 'dive' : w.mode; this.t += dt;
    if (this.layer && this.i >= 0 && BUTTONS[this.i]) { const r = this.ui.root.querySelector(BUTTONS[this.i][0])?.getBoundingClientRect(), p = this.layer.firstChild; if (r?.width) { const R = p.offsetWidth / 2; p.style.left = `${r.left + r.width / 2 - R}px`; p.style.top = `${r.top + r.height / 2 - R}px`; } } /* 圈圈跟著按鈕 */
    if (m !== this.lm) { this.lm = m; const k = { build: 'buildput', house: 'house', fish: 'fish', focus: 'focus', swing: 'swing', dive: 'dive' }[m]; if (k) wait(0.9, () => this.lm === m && this.tip(k)); else if (!this.on && this.hn && m === 'play') this.hint(''); }
    if (this.stage === 'jar' && w.mode === 'jar') { this.pour(); this.hint('抓住一顆星星，拖去碰一樣的另一顆，就會合成。', { mid: true, n: 2 }); }
    else if (this.stage === 'merge' && w.mode === 'jar') { const q = this.t > 3.4 && !w.jarView.held ? this.pair() : null; if (q) { const c = w.jarView.cam; this.rings(q.map((o) => { const t = o.b.translation(); this.v.set(t.x, t.y, t.z).project(c); return { x: (this.v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - this.v.y * 0.5) * innerHeight }; })); } else this.rings(null); }
    else if ((this.stage === 'merge' || this.stage === 'leave') && w.mode === 'play' && !w.lvBusy) this.done();
    if (this.stage === 'pick') { const L = w.meteors.list; if (!st.S.falling.length && !L.length && w.mode === 'play' && !this.ui.modal) return this.shower(); const s = L.filter((q) => q.state === 'bounce').sort((a, b) => Math.hypot(a.x - w.player.p.x, a.z - w.player.p.z) - Math.hypot(b.x - w.player.p.x, b.z - w.player.p.z))[0]; return this.point(s && { x: s.x, z: s.z, t: '撿星星', h: 1.9 }, dt); }
    if (!this.track) return this.point(null, dt); if ((this.nx = (this.nx || 0) - dt) < 0) { this.nx = 0.5; const j = this.jobs().find((x) => x.id === this.track), g = j && this.where(j); if (!j) { this.track = null; this.ui.hud(); } else if (g.no && this.no !== g.no) { this.no = g.no; this.ui.toast(g.no); this.track = null; this.ui.hud(); } this.goal = this.track && !g.no ? g : null; } this.point(this.goal, dt);
  }
}
