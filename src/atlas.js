/* 地圖：照著真正的地形畫出來，點一座島就飛過去 */
import * as THREE from 'three';
import * as st from './state.js';
import { ic } from './ui.js';
import { heightAt, zoned, REGIONS } from './terrain.js';
import { sfx } from './audio.js';
import { clamp, tween, wait } from './util.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), hyp = Math.hypot;
const ups = () => REGIONS.filter((r) => r.up >= 1);
const TREE = { oak: '#4f8a45', pine: '#2f6650', palm: '#6aa04a', ginkgo: '#e2b53a', amber: '#d8763a', sakura: '#f0a3bd', star: '#5fb6c9', cypress: '#2f6650', bamboo: '#6fae4c', willow: '#87b35c', birch: '#b6c04e', cactus: '#5f8f4e', glowcap: '#4fb6b0', redcap: '#d9604c', topiary: '#5f9f4c', banyan: '#4f7f42', silver: '#a9bfe0' };
export const here = (p) => ups().map((r) => [hyp(p.x - r.x, p.z - r.z) / r.r, r]).sort((a, b) => a[0] - b[0])[0][1];

/* 海岸線、沙灘、山的陰影都是一格一格量出來的；島沒有變就沿用上一張 */
let memo = null;
async function paint(w, B) {
  const T = w.flora.trees.filter((t) => !t.gone), H = [...w.builder.items.values()].filter((i) => i.d.tier && i.bp && !i.bp.deco), key = [B.join(), ups().length, T.length, H.map((i) => i.d.id + i.d.x + i.d.z).join()].join('|'); if (memo?.key === key) return memo.url;
  const q = 1.1, W = Math.round(B[2] / q), D = Math.round(B[3] / q), h = new Float32Array(W * D), c = document.createElement('canvas'); c.width = W; c.height = D; const g = c.getContext('2d'), im = g.createImageData(W, D), R = ups().map((r) => ({ r, c: new THREE.Color(r.climate === 'winter' ? '#eef3f6' : r.climate === 'autumn' ? '#d49a4c' : r.climate === 'spring' ? '#bcd584' : r.tint?.[0] || '#8cc058').convertLinearToSRGB() })), near = R.length ? R : [];
  let t0 = performance.now(); for (let j = 0; j < D; j++) { for (let i = 0; i < W; i++) h[j * W + i] = heightAt(B[0] + (i + 0.5) * q, B[1] + (j + 0.5) * q); if (performance.now() - t0 > 9) { await new Promise((r) => setTimeout(r)); t0 = performance.now(); } }
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, y = h[k], x = B[0] + i * q, z = B[1] + j * q; let r, gg, b; if (y <= 0.05) { const d = clamp(-y / 3.2); r = 150 - d * 74; gg = 218 - d * 46; b = 220 - d * 22; } else if (y < 0.62) { r = 246; gg = 226; b = 178; } else {
      let m = 9, C = null; for (const o of near) { const d = hyp(x - o.r.x, z - o.r.z) / o.r.r; if (d < m) { m = d; C = o.c; } } const s = clamp(1 + ((h[k + 1] ?? y) - (h[k - 1] ?? y) + (h[k + W] ?? y) - (h[k - W] ?? y)) * -0.055, 0.72, 1.24) * (0.98 + Math.min(y, 8) * 0.014); r = (C.r * 0.82 + 0.16) * 255 * s; gg = (C.g * 0.82 + 0.16) * 255 * s; b = (C.b * 0.82 + 0.12) * 255 * s; }
    im.data.set([r, gg, b, 255], k * 4);
  }
  g.putImageData(im, 0, 0); const S = 5, o = document.createElement('canvas'); o.width = W * S; o.height = D * S; const p = o.getContext('2d'), X = (x) => (x - B[0]) / q * S, Z = (z) => (z - B[1]) / q * S; p.imageSmoothingQuality = 'high'; p.drawImage(c, 0, 0, o.width, o.height);
  for (const t of T.sort((a, b) => a.z - b.z)) { const x = X(t.x), y = Z(t.z), s = 5.6 + (t.r || 0.4) * 1.5; p.fillStyle = '#1f3a2a40'; p.beginPath(); p.ellipse(x + 2, y + 3, s, s * 0.7, 0, 0, 7); p.fill(); p.fillStyle = TREE[t.sp] || '#4f8a45'; p.beginPath(); p.arc(x, y - 1, s, 0, 7); p.fill(); p.fillStyle = '#ffffff38'; p.beginPath(); p.arc(x - s * 0.3, y - 1 - s * 0.35, s * 0.45, 0, 7); p.fill(); }
  for (const i of H) { const x = X(i.d.x), y = Z(i.d.z), s = 5 + Math.max(...i.bp.size) * 1.8; p.fillStyle = '#fff3dc'; p.fillRect(x - s * 0.7, y - s * 0.2, s * 1.4, s); p.fillStyle = '#d9583e'; p.beginPath(); p.moveTo(x - s, y - s * 0.1); p.lineTo(x, y - s); p.lineTo(x + s, y - s * 0.1); p.fill(); }
  memo = { key, url: o.toDataURL('image/webp', 0.9) }; return memo.url;
}

export function mapPanel(ui, b, h) {
  const w = ui.w, P = w.player.p, S = st.S; h.textContent = '地圖'; const all = REGIONS.filter((r) => r.up >= 1 || !r.land), m = 5, x0 = Math.min(...all.map((r) => r.x - r.r)) - m, z0 = Math.min(...all.map((r) => r.z - r.r)) - m, B = [x0, z0, Math.max(...all.map((r) => r.x + r.r)) + m - x0, Math.max(...all.map((r) => r.z + r.r)) + m - z0], now = here(P), jobs = new Set(ui.coach.jobs().map((j) => j.id));
  const pos = (x, z) => `left:${((x - B[0]) / B[2] * 100).toFixed(2)}%;top:${((z - B[1]) / B[3] * 100).toFixed(2)}%`, open = (r) => r.up >= 1, name = (r) => (r.land ? `自己的${r.name}` : r.name), say = (r) => (r === now ? '你在這裡' : open(r) ? '過去' : `Lv.${r.level} 升起`), L = [...all].sort((a, b) => a.level - b.level);
  b.innerHTML = `<div class="atlas" style="aspect-ratio:${B[2]}/${B[3]}">${all.map((r) => `<button data-isle="${r.id}" class="${open(r) ? '' : 'sea'} ${r === now ? 'now' : ''}" style="${pos(r.x, r.z)};width:${(r.r * 1.9 / B[2] * 100).toFixed(2)}%" aria-label="${name(r)}，${say(r)}"><span>${open(r) ? `${r.name.length > 2 ? `<i>${r.name.slice(0, -2)}</i>` : ''}${r.name.slice(-2)}` : 'Lv.' + r.level}</span>${jobs.has(r.id) ? `<u>${ic('star')}</u>` : ''}</button>`).join('')}<b class="me2" style="${pos(P.x, P.z)}"></b></div><ul class="isles">${L.map((r) => `<li><button data-isle="${r.id}" class="${open(r) ? '' : 'sea'} ${r === now ? 'now' : ''}"><span>${name(r)}</span><small>${say(r)}</small></button></li>`).join('')}</ul>`;
  const at = b.querySelector('.atlas'); paint(w, B).then((u) => { at.style.backgroundImage = `url(${u})`; at.classList.add('in'); });
  b.onclick = (e) => { const id = e.target.closest('[data-isle]')?.dataset.isle; if (!id) return; const r = REGIONS.find((q) => q.id === id); if (!open(r)) { sfx('no'); return ui.toast(`小島升到 Lv.${r.level}，「${r.name}」就會升起來。現在是 Lv.${S.seenLevel}。`); } flyTo(w, r); };
}

/* 落腳的地方：靠近來的那一側，避開樹、房子和遊戲場地 */
function spot(w, r) {
  const o = r.link || { x: r.x, z: r.z + 10 }, a0 = Math.atan2(o.x - r.x, o.z - r.z); let best = null;
  for (let i = 0; i < 24; i++) for (const k of [0.55, 0.42, 0.68, 0.3]) {
    const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.26, x = r.x + Math.sin(a) * r.r * k, z = r.z + Math.cos(a) * r.r * k, y = heightAt(x, z); if (y < 0.7 || zoned(x, z, 0.6)) continue;
    if (w.flora.trees.some((t) => !t.gone && hyp(t.x - x, t.z - z) < (t.r || 0.5) + 1.5) || [...w.builder.items.values()].some((q) => hyp(q.d.x - x, q.d.z - z) < Math.max(...q.bp.size) + 1.4)) continue; const flat = Math.abs(heightAt(x + 1, z) - y) + Math.abs(heightAt(x, z + 1) - y); if (flat < 0.55) return { x, z }; if (!best || flat < best.f) best = { x, z, f: flat };
  }
  return best || { x: r.x, z: r.z };
}
export function flyTo(w, r) {
  const P = w.player, B = w.bear, o = w.orb; if (w.mode !== 'play' || w.busy > 0) return; if (w.games.cur) return w.ui.toast('先把這一局玩完，再出發。'); w.ui.closeAll(); w.ui.closeDialog(); if (w.riding) w.ride(false); w.perch = null; w.moveTo = null; for (const k in w.keys) w.keys[k] = false; P.dive = P.swim = false; P.vy = 0; P.sp = 0; P.ground = true;
  const a = P.p.clone(), s = spot(w, r), e = V3(s.x, heightAt(s.x, s.z), s.z), D = hyp(e.x - a.x, e.z - a.z), T = clamp(D / 42, 1.5, 3.2), top = clamp(D * 0.16, 4, 13), hd = Math.atan2(e.x - a.x, e.z - a.z), y0 = o.yaw, turn = Math.atan2(Math.sin(hd + Math.PI - y0), Math.cos(hd + Math.PI - y0)), in2 = Math.atan2(r.x - e.x, r.z - e.z), d0 = o.dist, p0 = o.pitch;
  w.mode = 'cinema'; P.yaw = hd; P.a.play('star', T + 0.6); sfx('meteor'); w.fx.puff(a, 9, 0.8); let last = a.clone();
  tween(T, (q) => { const k = q * q * (3 - 2 * q); P.p.lerpVectors(a, e, k); P.p.y += Math.sin(k * Math.PI) * top; P.p.y = Math.max(P.p.y, heightAt(P.p.x, P.p.z) + Math.min(1.2, Math.sin(k * Math.PI) * 6)); o.yaw = y0 + turn * Math.min(1, k * 2.2); o.dist = d0 + (Math.max(9, d0) - d0) * Math.sin(Math.PI * Math.min(1, k * 1.0)); o.pitch = p0 + (0.42 - p0) * Math.sin(Math.PI * k); if (last.distanceTo(P.p) > 0.7) { last = P.p.clone(); for (let i = 0; i < 2; i++) w.fx.stars.add({ p: P.p.clone().add(V3((Math.random() - 0.5) * 0.6, 0.2 + Math.random() * 0.7, (Math.random() - 0.5) * 0.6)), v: V3(0, -0.4, 0), life: 1, s: 0.9, c: ['#ffd05c', '#ffb3c8', '#9fd8ff'][i + (Math.random() * 2 | 0)], lum: 1.8 }); } },
    () => { P.p.copy(e); P.yaw = in2; P.a.play('cheer', 1.1); sfx('impact'); w.fx.puff(e, 12, 1); w.fx.sparkle(e.clone().setY(e.y + 1), 16, '#ffd95e', 2.4); if (B.follow !== false) { const x = e.x + Math.cos(in2) * 1.5, z = e.z - Math.sin(in2) * 1.5; B.tgt = null; B.p.set(x, Math.max(0, heightAt(x, z)), z); B.yaw = in2; B.sp = 0; w.fx.puff(B.p, 6, 0.7); } const y1 = o.yaw, t1 = Math.atan2(Math.sin(in2 + Math.PI - y1), Math.cos(in2 + Math.PI - y1)); tween(0.7, (k) => { o.yaw = y1 + t1 * k * k * (3 - 2 * k); }); w.mode = 'play'; w.ui.coach.nx = 0; wait(0.2, () => w.checkLevel()); });
}
