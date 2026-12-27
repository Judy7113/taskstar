import * as st from './state.js';
import { save } from './state.js';
import { SKINS, HAIRC, DYES, DYEN, SLOT, WHOLE, PRESETS, fixLook, HATS } from './outfit.js';
import { sfx } from './audio.js';
import { gearHTML, gearClick } from './fish.js';
import { ic } from './ui.js';
import { bearHTML, fixBear, lackBear, buyBear } from './bearwear.js';

const TABS = { man: ['樣子', ['hair']], cloth: ['衣服', ['top', 'bot']], more: ['配件', ['hat', 'face', 'back']], bear: ['圓圓', []], tool: ['道具', []] };
const NAME = { hair: '髮型', top: '上衣', bot: '下身', hat: '帽子', face: '臉上', back: '背後' };
export const wid = (k, i) => 'w_' + k + i;
export const has = (k, i) => !SLOT[k][1][i][1] || st.owns(wid(k, i));
const lack = (l) => Object.keys(SLOT).find((k) => !has(k, l[SLOT[k][0]]));

/* 衣櫃：點了立刻穿在身上，還沒解鎖的只是試穿，關掉就換回來 */
export function wearPanel(ui, b, h, tab = 'man') {
  const $ = (s) => b.querySelector(s), w = ui.w, S = st.S; let L = ui.trial || [...S.look], BL = fixBear(ui.trialB || S.bearLook); const putB = (d) => { w.dressBear(BL); if (lackBear(BL)) ui.trialB = BL; else { ui.trialB = null; S.bearLook = [...BL]; save(); } if (d) w.bear.a.play(d, 1.2); }, faceB = () => { ui.bearTab = tab === 'bear'; w.orb.yaw = ui.bearTab ? w.bear.yaw + 0.2 : w.player.yaw; };
  const put = (dance) => { w.player.a.dress(L); w.player.a.setCarry(S.stars.length); const k = lack(L); if (!k) { ui.trial = null; st.setLook(L); } else ui.trial = L; if (dance) w.player.a.play(dance, 1.1); };
  const sw = (n, C, names) => `<div class="sw">${C.map((c, i) => `<button type="button" data-n="${n}" data-i="${i}" style="--c:${c}" aria-label="${names ? names[i] : n === 1 ? '膚色 ' + (i + 1) : '髮色 ' + (i + 1)}" aria-pressed="${L[n] === i}"></button>`).join('')}</div>`;
  const grid = (k) => { const [n, A] = SLOT[k]; return `<h3>${NAME[k]}</h3><div class="fits">${A.map(([nm, c], i) => `<button type="button" data-n="${n}" data-i="${i}" aria-pressed="${L[n] === i}"><img alt="" data-w="${k}|${i}"><b>${nm}</b>${has(k, i) ? '' : `<span>${ic('star')}${c}</span>`}</button>`).join('')}</div>`; };
  const draw = () => {
    h.innerHTML = `衣櫃<small>${st.wealth()} 星光</small>`; const T = TABS[tab][1], y = b.scrollTop, k = lack(L);
    b.innerHTML = `<div class="tabs" role="tablist">${Object.entries(TABS).map(([i, x]) => `<button role="tab" data-tab="${i}" aria-selected="${tab === i}">${x[0]}</button>`).join('')}</div>${tab === 'man' ? `<div class="seg"><button data-n="0" data-i="0" aria-pressed="${!L[0]}">男生</button><button data-n="0" data-i="1" aria-pressed="${!!L[0]}">女生</button><button data-rnd>隨機搭一套</button></div><h3>膚色</h3>${sw(1, SKINS)}<h3>髮色</h3>${sw(3, HAIRC)}` : ''}${tab === 'cloth' ? `<h3>主色</h3>${sw(9, DYES, DYEN)}<h3>配色</h3>${sw(10, DYES, DYEN)}<h3>鞋子</h3>${sw(11, DYES, DYEN)}` : ''}${tab === 'bear' ? bearHTML(ui, BL, ic) : ''}${tab === 'tool' ? gearHTML() : ''}${T.map((q) => (q === 'bot' && WHOLE.includes(L[4]) ? '<p class="tip">這件是一整套，不用另外搭下身。</p>' : grid(q))).join('')}${k ? (() => { const i = L[SLOT[k][0]], [nm, c] = SLOT[k][1][i], d = c - st.wealth(); return `<div class="buy"><span>試穿中<b>${nm}</b></span>${d > 0 ? `<em>還差 ${d} 星光</em>` : `<button class="btn" data-buy="${k}|${i}">花 ${c} 星光買下</button>`}</div>`; })() : ''}`;
    b.scrollTop = y; thumbs();
  };
  const thumbs = () => { const f = () => { const i = b.isConnected && $('img[data-w]'); if (!i) return; const [k, n] = i.dataset.w.split('|'); i.src = ui.dollShot(k, +n, L); i.removeAttribute('data-w'); requestAnimationFrame(f); }; requestAnimationFrame(f); };
  b.onclick = (e) => {
    if (tab === 'tool' && gearClick(ui, e)) return draw(); const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; b.scrollTop = 0; sfx('ui'); faceB(); return draw(); }
    const bb = e.target.closest('[data-bn]'); if (bb) { BL = [...BL]; BL[+bb.dataset.bn] = +bb.dataset.i; sfx('clink', +bb.dataset.i); sfx('bear', 1); putB('cheer'); return draw(); }
    const by = e.target.closest('[data-bbuy]'); if (by) { const nm = buyBear(BL, +by.dataset.bbuy); if (nm) { sfx('done'); ui.hud(); ui.toast(`買下${nm}了！`); putB('dance'); draw(); } return; }
    if (e.target.closest('[data-rnd]')) { const own = (k) => { const A = SLOT[k][1].map((_, i) => i).filter((i) => has(k, i)); return A[Math.floor(Math.random() * A.length)]; }, r = (n) => Math.floor(Math.random() * n); const top = own('top'); L = fixLook([L[0], L[1], own('hair'), r(HAIRC.length), top, own('bot'), top === 0 && Math.random() < 0.6 ? 1 : own('hat'), Math.random() < 0.6 ? 0 : own('face'), own('back'), r(DYES.length), r(DYES.length), r(DYES.length)]); sfx('done'); put('dance'); return draw(); }
    const q = e.target.closest('[data-buy]')?.dataset.buy; if (q) { const [k, i] = q.split('|'), it = SLOT[k][1][i]; if (st.unlock(wid(k, i), it[1])) { sfx('done'); ui.hud(); ui.toast(`買下${it[0]}了！`); put('cheer'); draw(); } return; }
    const p = e.target.closest('[data-n]'); if (!p) return; const n = +p.dataset.n, i = +p.dataset.i; L = [...L]; L[n] = i; if (n === 0) { L = fixLook(PRESETS[0][1][i].map((d, j) => ([1, 3, 9, 10, 11].includes(j) ? L[j] : d))); } sfx('clink', i % 8); w.orb.yaw = w.player.yaw + (n === 8 && i ? 2.6 : 0.25); put(n === 4 ? 'dance' : 'wave'); draw();
  };
  faceB(); draw();
}
/* 註冊時的簡單版：選男女，按一下換一套 */
export function quickLook(ui, S) {
  let n = 0; return {
    html: () => `<div class="fld"><span>造型</span><div class="seg"><button type="button" data-g="0" aria-pressed="${!S.look[0]}">男生</button><button type="button" data-g="1" aria-pressed="${!!S.look[0]}">女生</button><button type="button" data-g="r">換一套</button></div></div>`,
    click(e) { const x = e.target.closest('[data-g]'); if (!x) return; const g = x.dataset.g === 'r' ? S.look[0] : +x.dataset.g; if (x.dataset.g === 'r') n = (n + 1) % PRESETS.length; const l = [...PRESETS[n][1][g]]; if (x.dataset.g === 'r') { l[3] = Math.floor(Math.random() * 6); l[9] = Math.floor(Math.random() * DYES.length); } l[1] = S.look[1]; st.setLook(l); ui.wear(); x.parentElement.querySelectorAll('[data-g]').forEach((q) => q.setAttribute('aria-pressed', q.dataset.g === String(S.look[0]))); },
  };
}
export const hatName = (l) => HATS[l[6]][0]; void save;
