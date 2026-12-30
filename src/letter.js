/* 瓶中信：玩家寫給任務島的回饋。寄出後瓶子會丟進海裡；連不上就先收著，下次開遊戲再寄 */
import * as THREE from 'three';
import { Kit } from './blueprints.js';
import { kitMesh } from './pier.js';
import { SM } from './scenery.js';
import { REGIONS, heightAt } from './terrain.js';
import * as st from './state.js';
import * as cloud from './cloud.js';
import { im } from './icons3d.js';
import { sfx } from './audio.js';
import { TAU, tween } from './util.js';

const KEY = 'taskisland.letters', MAX = 500, MOOD = ['有點失望', '還差一點', '普普通通', '好玩', '超級好玩'], COL = ['#8fb8ff', '#8fe0d2', '#ffd35e', '#ffab8a', '#ff9cc4'];
const KIND = [['like', 'flower', '好喜歡', '哪個地方讓你想一直玩？'], ['stuck', 'shell', '怪怪的', '在哪裡、做了什麼之後變怪的？寫得越清楚越好修。'], ['wish', 'star', '許個願', '想要什麼島、什麼小遊戲、什麼功能？']];
const read = () => { try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a : []; } catch { return []; } }, keep = (a) => { try { if (a.length) localStorage.setItem(KEY, JSON.stringify(a.slice(-10))); else localStorage.removeItem(KEY); } catch { /* 存不了就算了 */ } };
const starSvg = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4.500c1.300 0 2.400.8 3 2l4.300 8.900 9.700 1.400c2.800.4 3.900 3.800 1.900 5.700l-7.100 6.900 1.700 9.700c.5 2.700-2.400 4.800-4.800 3.500L24 38l-8.700 4.600c-2.400 1.300-5.300-.8-4.800-3.500l1.700-9.700-7.100-6.900c-2-1.900-.9-5.300 1.900-5.700l9.700-1.400L21 6.500c.6-1.200 1.700-2 3-2z"/></svg>';
let draft = { mood: 0, kind: 'like', isle: null, body: '' }, busy = false;

/* 把還沒寄出的信寄掉。一次一封，失敗就留到下次 */
export async function flush() { if (busy || !cloud.user) return false; busy = true; try { for (let L = read(); L.length; L = read()) { await cloud.letter(L[0]); keep(read().slice(1)); } return true; } catch (e) { if (/bad letter/.test(e?.message || '')) keep(read().slice(1)); return false; } finally { busy = false; } }

export function letterPanel(ui, b, h) {
  const w = ui.w, P = w.player.p, up = REGIONS.filter((r) => !r.land && r.up > 0.5), near = up.slice().sort((x, y) => Math.hypot(x.x - P.x, x.z - P.z) - Math.hypot(y.x - P.x, y.z - P.z))[0]; if (draft.isle === null) draft.isle = near?.id || ''; h.textContent = '寄一封瓶中信';
  b.innerHTML = `<div class="mood" role="group" aria-label="今天玩得怎麼樣">${MOOD.map((m, i) => `<button data-m="${i + 1}" style="--c:${COL[i]}" aria-label="${m}">${starSvg}</button>`).join('')}</div><p class="ml" aria-live="polite"></p><div class="lk">${KIND.map(([k, i, n]) => `<button data-k="${k}">${im(ui, i)}<b>${n}</b></button>`).join('')}</div><div class="paper"><label>寫的是<select><option value="">整個遊戲</option>${up.map((r) => `<option value="${r.id}">${r.name}</option>`).join('')}</select></label><textarea maxlength="${MAX}" rows="4" aria-label="信的內容"></textarea><small></small></div><button class="btn big go">丟進海裡</button><p class="tip">信裡不會有你的名字和 Email，只會附上等級、還有你用手機或電腦玩。請不要寫電話、地址這類資料。</p>`;
  const $ = (s) => b.querySelector(s), ta = $('textarea'), sel = $('select'), go = $('.go'); ta.value = draft.body; sel.value = draft.isle; if (sel.selectedIndex < 0) sel.value = draft.isle = '';
  const draw = () => { b.querySelectorAll('[data-m]').forEach((x) => { x.classList.toggle('on', +x.dataset.m <= draft.mood); x.setAttribute('aria-pressed', +x.dataset.m === draft.mood); }); $('.ml').textContent = draft.mood ? MOOD[draft.mood - 1] : '今天玩得怎麼樣？點一顆星星'; b.querySelectorAll('[data-k]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.k === draft.kind)); ta.placeholder = KIND.find((k) => k[0] === draft.kind)[3]; $('small').textContent = `${ta.value.length} / ${MAX}`; go.disabled = !draft.mood; };
  b.onclick = (e) => { const m = e.target.closest('[data-m]'), k = e.target.closest('[data-k]'); if (m) { draft.mood = +m.dataset.m; sfx('star', draft.mood + 1); draw(); } if (k) { draft.kind = k.dataset.k; sfx('ui'); draw(); } if (e.target.closest('.go') && draft.mood) send(ui); };
  ta.oninput = () => { draft.body = ta.value; draw(); }; sel.onchange = () => { draft.isle = sel.value; }; draw();
}

function send(ui) {
  const w = ui.w, S = st.S; keep([...read(), { mood: draft.mood, kind: draft.kind, isle: draft.isle, body: draft.body.trim(), meta: { lv: S.seenLevel, touch: !!ui.touch } }]); const kind = draft.kind; draft = { mood: 0, kind: 'like', isle: null, body: '' }; ui.closeAll(); const f = flush();
  toss(w, async () => { const ok = await f; ui.toast(ok ? { like: '信漂走了。謝謝你告訴我們喜歡什麼！', stuck: '信漂走了。我們會去看看哪裡怪怪的。', wish: '願望漂走了，希望很快會實現。' }[kind] : '現在寄不出去，信先幫你收著，下次開遊戲會自動再寄。'); });
}

/* 找最近的海，把瓶子丟過去 */
function toss(w, done) {
  const p = w.player; if (w.mode !== 'play' || p.dive || p.swim || w.perch || w.riding) { sfx('splash'); return done(); }
  let to = null; for (let d = 7; d < 34 && !to; d += 1.5) for (let i = 0; i < 24; i++) { const a = p.yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) / 24 * TAU, x = p.p.x + Math.sin(a) * d, z = p.p.z + Math.cos(a) * d; if (heightAt(x, z) < -0.35) { to = { x, z, a, d }; break; } }
  if (!to) { sfx('splash'); return done(); }
  const k = new Kit(3); k.lathe([[0, -0.2], [0.115, -0.2], [0.135, -0.16], [0.135, 0.06], [0.05, 0.17], [0.05, 0.27], [0.062, 0.28], [0.062, 0.31], [0, 0.31]], '#9fd8d0', [0, 0, 0], 'shiny', 24).cyl(0.045, 0.04, 0.1, '#b98a5c', [0, 0.34, 0], [0, 0, 0], 'wood', 14).cyl(0.139, 0.139, 0.12, '#fff4d8', [0, -0.05, 0], [0, 0, 0], 'matte', 24).star(0.075, [0, -0.05, 0.14]);
  const m = kitMesh(k, SM), A = new THREE.Vector3(p.p.x, p.p.y + 1.1, p.p.z), B = new THREE.Vector3(to.x, 0.05, to.z), H = 2.4 + to.d * 0.16; m.scale.setScalar(1.5); w.scene.add(m); p.yaw = to.a; w.orb.yaw = to.a + Math.PI; p.a.play('throw', 0.7); sfx('jump');
  tween(0.9 + to.d * 0.03, (q) => { m.position.lerpVectors(A, B, q); m.position.y += Math.sin(q * Math.PI) * H; m.rotation.set(q * 9, to.a, 0); if (Math.random() < 0.3) w.fx.sparkle(m.position, 1, '#ffe49a', 0.6); }, () => { sfx('splash'); w.fx.water(B, 14, 2.2); w.water.ripple(B.x, B.z, 1.4); done(); tween(9, (q) => { m.position.set(B.x + Math.sin(to.a) * q * 7, Math.sin(q * 26) * 0.06 - (q > 0.85 ? (q - 0.85) * 5 : 0), B.z + Math.cos(to.a) * q * 7); m.rotation.set(1.15 + Math.sin(q * 20) * 0.16, to.a + q, Math.sin(q * 17) * 0.2); }, () => { w.scene.remove(m); m.traverse((o) => o.isMesh && o.geometry.dispose()); }); }, 0.25);
}
