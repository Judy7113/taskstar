/* 線上帳號：登入、雲端存檔、好友連線。config.js 沒填就整個不啟用，遊戲照常單機玩 */
import { createClient } from '@supabase/supabase-js';
import * as st from './state.js';
import { bus, dayKey } from './util.js';
import { pack } from './isles.js';
import { getPhoto } from './photos.js';

const META = 'taskisland.cloud', SAVE = 'taskisland.v3', B = 'proofs';
const C = globalThis.TASKISLAND || {};
const secret = (k) => { if (/^sb_secret_/.test(k)) return true; try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch { return false; } };
export const on = !!(C.url && C.key && !secret(C.key)); if (C.key && secret(C.key)) console.error('config.js 填到 secret key 了，請改成 publishable key，並到 Supabase 換掉這把金鑰。');
const sb = on ? createClient(C.url.trim(), C.key.trim(), { auth: { detectSessionInUrl: false } }) : null;
export let user = null, code = '', asks = [], conflict = null, state = 'off'; // state: off／ok／wait／bad
const read = () => { try { return JSON.parse(localStorage.getItem(META)) || {}; } catch { return {}; } };
let meta = read(); const keep = (m) => { meta = m; try { localStorage.setItem(META, JSON.stringify(m)); } catch { /* 存不了就下次重新比對 */ } };
const hash = (txt) => { const o = JSON.parse(txt); delete o.last; delete o.tod; const s = JSON.stringify(o); let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a, 33) ^ c; b = Math.imul(b, 31) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length; };
const good = (d) => d && d.v === 3 && Array.isArray(d.stars) && Array.isArray(d.buildings) && Array.isArray(d.tasks);
async function rpc(fn, args) { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; }
const late = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
const SAY = { invalid_credentials: 'Email 或密碼不對。', user_already_exists: '這個 Email 註冊過了，直接登入就好。', email_exists: '這個 Email 註冊過了，直接登入就好。', weak_password: '密碼太簡單了，請用長一點的。', email_not_confirmed: '要先到信箱按確認信，才能登入。', email_address_invalid: '這個 Email 不能用，請換一個。', email_address_not_authorized: '網站還沒開放寄信給這個 Email，請聯絡網站主人。', signup_disabled: '現在沒有開放註冊。', over_request_rate_limit: '試太多次了，過幾分鐘再來。', over_email_send_rate_limit: '寄信次數用完了，晚一點再試。', same_password: '新密碼要和原本的不一樣。' };
export const why = (e) => SAY[e?.code] || (/fetch|network|timeout/i.test(e?.message || '') ? '現在連不上，請看一下網路。' : '沒有成功，請再試一次。');

/* 開遊戲前先看雲端有沒有比較新的進度 */
export async function boot() {
  if (!on) return; try { const { data } = await late(sb.auth.getSession(), 5000); user = data.session?.user || null; if (!user) return; state = 'wait'; const r = await late(rpc('save_get'), 5000), local = localStorage.getItem(SAVE); state = 'ok'; if (!r || !good(r.data)) return;
    const mine = meta.uid === user.id, dirty = !!local && (!mine || hash(local) !== meta.hash); if (mine && r.rev === meta.rev && local) return; if (!dirty) return take(r); conflict = r;
  } catch (e) { state = user ? 'bad' : 'off'; console.warn('cloud', e?.message); }
}
function take(r) { const t = JSON.stringify(r.data); localStorage.setItem(SAVE, t); keep({ uid: user.id, rev: r.rev, hash: hash(t) }); }
/* 兩邊都改過：由使用者選 */
export function solve(cloud) { const r = conflict; if (!r) return; conflict = null; if (cloud) { st.importSave(JSON.stringify(r.data)); take(r); location.reload(); } else { keep({ uid: user.id, rev: r.rev, hash: '' }); push(true); } }

let busy = false, again = false, timer = 0, off = false;
const soon = (ms = 5000) => { if (!user || conflict || off) return; clearTimeout(timer); timer = setTimeout(() => push(), ms); };
export async function push(force) {
  if (!user || conflict || off || !st.S.reg && !force) return; if (busy) { again = true; return; } busy = true; clearTimeout(timer);
  try {
    const txt = st.exportSave(), h = hash(txt); if (h !== meta.hash || force) { state = 'wait'; const r = await rpc('save_put', { p_data: JSON.parse(txt), p_rev: meta.uid === user.id ? meta.rev || 0 : 0 }); if (!r.ok) { const c = await rpc('save_get'); if (c && good(c.data)) { conflict = c; bus.emit('cloud'); return; } } else keep({ uid: user.id, rev: r.rev, hash: h }); if (!st.guest) await me(); await posts(); }
    state = 'ok';
  } catch (e) { state = 'bad'; console.warn('cloud', e?.message); soon(20000); } finally { busy = false; if (again) { again = false; soon(800); } }
}
const today = () => ({ d: dayKey(), list: st.S.tasks.filter((t) => !t.done || t.done === dayKey()).slice(0, 12).map((t) => { const l = t.done && st.S.log.findLast((q) => q.id === t.id && q.pub !== 0); return [t.title.slice(0, 24), t.done ? 1 : 0, l?.photo ? 1 : 0, (l?.note || '').slice(0, 40)]; }) });
async function me() { const S = st.S; code = await rpc('sync_me', { p_name: S.name, p_coat: S.coat, p_motto: S.motto, p_card: { level: st.levelOf(), light: S.light, streak: st.streak(), week: st.week(), isle: pack(S), look: S.look }, p_today: S.share ? today() : null }); }
/* 還沒上傳的打卡：log 上有 up:0 的那幾筆 */
async function posts() {
  for (const l of st.S.log.filter((q) => q.up === 0).slice(0, 5)) { let path = null; if (l.photo) { const f = await getPhoto(l.photo).catch(() => null); if (f) { path = `${user.id}/${l.photo}.jpg`; const { error } = await sb.storage.from(B).upload(path, f, { contentType: 'image/jpeg', cacheControl: '86400' }); if (error && !/exist|duplicate/i.test(error.message)) throw error; } } await rpc('post_add', { p_key: String(l.d), p_title: l.t, p_kind: l.k, p_note: l.note || '', p_photo: path, p_shared: l.pub !== 0 }); delete l.up; st.save(); }
}
export async function unpost(l) { if (!user) return; await rpc('post_del', { p_key: String(l.d) }); if (l.photo) await sb.storage.from(B).remove([`${user.id}/${l.photo}.jpg`]); }
export async function photo(path) { if (!user) return null; const { data, error } = await sb.storage.from(B).download(path); return error ? null : data; }
export const myPhoto = (k) => (user ? photo(`${user.id}/${k}.jpg`) : null);

/* 帳號 */
async function signedIn(u) {
  user = u; state = 'wait'; const r = await rpc('save_get'), S = st.S; if (r && good(r.data)) { const local = st.exportSave(), same = meta.uid === u.id && hash(local) === meta.hash; if (!S.reg || same) { st.importSave(JSON.stringify(r.data)); take(r); location.reload(); return 'reload'; } conflict = r; state = 'ok'; return 'choose'; }
  keep({ uid: u.id, rev: 0, hash: '' }); if (S.reg) await push(true); state = 'ok'; await poll(); return 'new';
}
export async function signIn(email, password) { const { data, error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; return signedIn(data.user); }
export async function signUp(email, password) { const { data, error } = await sb.auth.signUp({ email, password }); if (error) throw error; if (!data.session) return 'confirm'; return signedIn(data.user); }
export async function password(p) { const { error } = await sb.auth.updateUser({ password: p }); if (error) throw error; }
export async function signOut(clear) { if (conflict) conflict = null; else { await push(); if (clear && state !== 'ok') throw new Error('network'); } off = true; await sb.auth.signOut({ scope: 'local' }); keep({}); user = null; state = 'off'; st.S.friends = st.S.friends.filter((f) => !f.uid); if (clear) st.wipe(); else st.saveNow(); location.reload(); }
export async function remove() { for (;;) { const { data, error } = await sb.storage.from(B).list(user.id, { limit: 100 }); if (error) throw error; if (!data.length) break; const r = await sb.storage.from(B).remove(data.map((f) => `${user.id}/${f.name}`)); if (r.error) throw r.error; if (!r.data?.length) break; } off = true; try { await rpc('delete_me'); } catch (e) { off = false; throw e; } await sb.auth.signOut({ scope: 'local' }); keep({}); user = null; st.S.friends = st.S.friends.filter((f) => !f.uid); st.saveNow(); location.reload(); }
/* 重新開始：雲端也換成全新的島 */
export async function reset() { if (!user) return st.wipe(); conflict = null; const c = await rpc('save_get'); st.wipe(); const t = st.exportSave(), r = await rpc('save_put', { p_data: JSON.parse(t), p_rev: c?.rev || 0 }); localStorage.setItem(SAVE, t); keep({ uid: user.id, rev: r.rev, hash: hash(t) }); off = true; }

/* 好友 */
export async function poll() {
  if (!user || off) return 0; const h = await rpc('home'); code = h.code || code; asks = h.asks; const S = st.S, was = JSON.stringify([asks.length, S.friends.map((f) => [f.id, f.at])]); const L = h.friends.map((f) => { const c = f.card || {}, old = S.friends.find((q) => q.uid === f.id); return st.cleanFriend({ id: 'u' + f.id, name: f.name || '島民', coat: f.coat, look: c.look, level: c.level, light: c.light, streak: c.streak, week: c.week, motto: f.motto, isle: c.isle, today: f.today && [f.today.d, f.today.list], at: Date.parse(f.at) || 0, visit: old?.visit, uid: f.id }); });
  if (st.guest?.uid && !L.some((f) => f.uid === st.guest.uid)) L.push(st.guest); S.friends = [...S.friends.filter((f) => !f.uid), ...L]; if (was !== JSON.stringify([asks.length, S.friends.map((f) => [f.id, f.at])])) bus.emit('friends'); if (meta.rev && h.rev > meta.rev && !busy && !conflict) { const c = await rpc('save_get'); if (c && c.rev > meta.rev && good(c.data)) { conflict = c; bus.emit('cloud'); } } return h.events.length;
}
export const mail = () => rpc('take_events');
export const letter = (l) => rpc('letter_add', { p_mood: l.mood, p_kind: l.kind, p_isle: l.isle || '', p_body: l.body || '', p_meta: l.meta || {} });
export const add = (c) => rpc('friend_add', { p_code: c });
export const answer = (id, ok) => rpc('friend_answer', { p_id: id, p_ok: ok });
export const unfriend = (id) => rpc('friend_remove', { p_id: id });
export const send = (id, kind, body = '') => rpc('send', { p_to: id, p_kind: kind, p_body: body });
export const feed = (id) => rpc('posts_of', { p_id: id });
/* 一座島一個房間：誰能進來由資料庫檢查（島主本人，或已經互加的好友） */
export async function room(owner, me, cb) {
  await sb.realtime.setAuth(); const ch = sb.channel('isle:' + owner, { config: { private: true, broadcast: { self: false }, presence: { key: me.id } } }); let up = false;
  ch.on('presence', { event: 'sync' }, () => cb.who(Object.values(ch.presenceState()).map((a) => a[0]))).on('broadcast', { event: 'm' }, (m) => cb.msg(m.payload)).subscribe((s) => { if (s === 'SUBSCRIBED') { up = true; ch.track(me); } else if (s !== 'CLOSED' || up) cb.lost(); });
  return { send: (m) => { if (up) ch.send({ type: 'broadcast', event: 'm', payload: m }); }, close: () => { up = false; sb.removeChannel(ch); } };
}
export function start() { if (!user) return; bus.on('saved', () => soon()); addEventListener('visibilitychange', () => { if (document.hidden) push(); }); soon(1500); }
