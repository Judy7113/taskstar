import { bus, uid, dayKey, pick } from './util.js';
import { REGIONS, addLand, moveIsle, MAP } from './terrain.js';
import { fixLook, coatOf } from './outfit.js';
import { ISLES, unpack, pack } from './isles.js';

export const KINDS = { study: { name: '學習', color: '#6fa8ff' }, move: { name: '運動', color: '#ff8a73' }, life: { name: '生活', color: '#ffd05c' }, make: { name: '創作', color: '#b897ff' }, rest: { name: '休息', color: '#7fd49a' } };
export const TIERS = [{ name: '玻璃星', v: 1 }, { name: '糖果星', v: 3 }, { name: '珍珠星', v: 8 }, { name: '鎏金星', v: 20 }, { name: '極光星', v: 50 }];
export const SIZES = [{ name: '小事', stars: 2, hint: '10 分鐘內' }, { name: '普通', stars: 4, hint: '半小時左右' }, { name: '大魔王', stars: 7, hint: '要花很久' }];
export const LEVELS = [0, 14, 40, 85, 150, 230, 330, 450, 600, 800, 1050, 1350, 1700, 2100, 2600, 3100, 3600, 4100, 4600, 5100, 5600, 6100, 6600]; // 累積星光 → 島等級
export const SEASONS = { summer: { name: '夏天', cost: 0, say: '草最綠、天最藍的時候。', v: [0, 0, 0] }, spring: { name: '春天', cost: 12, say: '蘋果樹開花，花瓣到處飄。', v: [1, 0, 0] }, autumn: { name: '秋天', cost: 14, say: '整座島變成金黃和橘紅。', v: [0, 1, 0] }, winter: { name: '冬天', cost: 20, say: '草地、屋頂和樹梢都積雪。', v: [0, 0, 1] } };
export const SKIES = { clear: { name: '晴朗', cost: 0, say: '什麼都不加，看看雲。' }, snow: { name: '下雪', cost: 10, say: '哪個季節都能下，還會積一點雪。' }, bow: { name: '彩虹', cost: 8, say: '白天掛在海上的大彩虹。' }, met: { name: '流星雨', cost: 18, say: '晚上抬頭，一直有流星劃過。' }, aur: { name: '極光', cost: 30, say: '晚上整片天空都在流動。' } };
export const TREES = { oak: 0, amber: 4, pine: 4, palm: 5, ginkgo: 6, sakura: 8, star: 24 };
export const LAND_COST = [20, 35, 55, 80, 110, 150, 190, 240, 300, 360, 430, 500];
const KEY = 'taskisland.v3';
const fresh = () => ({
  v: 3, map: MAP, best: {}, name: '', coat: 0, look: null, bearLook: [0, 0, 0, 0, 0, 1], home: { light: true, lamp: false, door: false, curtain: true, fire: true }, fish: {}, dex: {}, rod: 0, bait: 0, baits: [0, 0, 0, 0, 0], tasks: [], habits: [{ id: 'h1', title: '一直滑手機', hits: 0 }, { id: 'h2', title: '熬夜', hits: 0 }], stars: [], falling: [], log: [], light: 0, seenLevel: 1, spent: 0,
  buildings: [{ id: 'jar', type: 'jar', x: 0, z: 0, rot: 0, tier: 1, light: 0 }, { id: 'board', type: 'board', x: -4.6, z: -1.6, rot: 0.55, tier: 1, light: 0 }],
  bag: { apple: 0, flower: 0, shell: 0 }, bear: { full: 60, bond: 0, happy: 70 }, bonds: {}, focusMin: 0, cut: [], reg: 0, motto: '', friends: [], own: ['summer', 'clear', 'oak'], season: 'summer', sky: 'clear', lands: [], planted: [], gifts: {}, clouds: 0, quest: 0, used: {}, ups: [], daily: { d: '', list: [] }, login: { d: '', n: 0 }, share: true, tod: 8.6, last: Date.now(), settings: { sound: true, music: true, quality: 'high', hd: 1, time: 'flow' }, greeted: '',
});
export let S = fresh();
export function load() {
  try { const r = JSON.parse(localStorage.getItem(KEY)); if (r && r.v === 3) { const f = fresh(); S = { ...f, ...r, bag: { ...f.bag, ...r.bag }, bear: { ...f.bear, ...r.bear }, home: { ...f.home, ...r.home }, settings: { ...f.settings, ...r.settings } }; /* 一律先用最漂亮的畫質；之後自己改過設定就聽自己的 */ if (!r.settings?.hd) S.settings.quality = 'high'; if (r.map !== MAP) { moveIsle(S, r.map === 2); S.map = MAP; } } } catch { /* 壞掉的存檔就重新開始 */ }
  S.look = fixLook(S.look, S.coat); goVisit();
  newDay();
  const h = (Date.now() - (S.last || Date.now())) / 36e5; S.bear.full = Math.max(8, S.bear.full - h * 3);
  return S;
}
/* 去別人的島：只換掉「這座島長怎樣」的欄位，任務、星星、口袋都還是自己的；存檔時再換回來 */
const ISLE = ['seenLevel', 'isles', 'buildings', 'lands', 'planted', 'cut', 'season', 'sky', 'tod', 'quest', 'focus', 'clouds'], TRIP = 'taskisland.trip';
export let guest = null; let home = null;
function goVisit() { let id = null; try { id = sessionStorage.getItem(TRIP); } catch { /* 沒有 sessionStorage 就留在家 */ } if (!id) return; const f = S.friends.find((x) => x.id === id), n = ISLES[id]; if (!f && !n) return leaveTrip(); home = Object.fromEntries(ISLE.map((k) => [k, S[k]])); guest = n ? { id, name: n.name, npc: true, light: n.light } : f; Object.assign(S, fresh2(), n ? n.isle : unpack(f.isle)); }
const fresh2 = () => ({ seenLevel: 1, isles: 1, buildings: fresh().buildings, lands: [], planted: [], cut: [], season: 'summer', sky: 'clear', tod: 9, quest: 99, focus: null, clouds: 0 });
export function startTrip(id) { saveNow(); try { sessionStorage.setItem(TRIP, id); return true; } catch { return false; } }
/* 從別人的島回來：下次載入直接站在自己的島上，不經過標題畫面 */
const BACK = 'taskisland.back';
export function goBack() { leaveTrip(); try { sessionStorage.setItem(BACK, '1'); } catch { /* 沒記住就照常從標題進來 */ } }
export function cameBack() { try { const b = sessionStorage.getItem(BACK); sessionStorage.removeItem(BACK); return !!b && !!S.reg; } catch { return false; } }
export function leaveTrip() { try { sessionStorage.removeItem(TRIP); } catch { /* 同上 */ } }
const packed = () => (home ? { ...S, ...home } : S);
let timer = 0; export let saveOk = true;
export function saveNow() { S.last = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(packed())); saveOk = true; bus.emit('saved'); } catch { saveOk = false; } }
export function save() { clearTimeout(timer); timer = setTimeout(saveNow, 250); }
export function wipe() { clearTimeout(timer); localStorage.removeItem(KEY); home = guest = null; leaveTrip(); S = fresh(); S.look = fixLook(null); }
export const exportSave = () => JSON.stringify(packed());
export function importSave(txt) { const r = JSON.parse(txt); if (r?.v !== 3 || !Array.isArray(r.stars) || !Array.isArray(r.buildings)) throw new Error('bad'); localStorage.setItem(KEY, JSON.stringify(r)); clearTimeout(timer); home = guest = null; leaveTrip(); S = r; }

export const levelOf = (l = S.light) => { let i = 0; while (i < LEVELS.length && l >= LEVELS[i]) i++; return i; };
export const levelProgress = () => { const l = levelOf(), a = LEVELS[l - 1], b = LEVELS[l]; return b === undefined ? { l, k: 1, need: 0 } : { l, k: (S.light - a) / (b - a), need: b - S.light }; };
/* 小島已經升到第幾座。舊存檔只算到第十座，之後新增的一座一座補升 */
export const upTo = () => Math.min(S.seenLevel, (S.isles ??= Math.min(S.seenLevel, 10)));
export const regionsUnlocked = () => REGIONS.filter((r) => r.level <= upTo());
export const wealth = () => S.stars.reduce((a, s) => a + TIERS[s.tier - 1].v, 0);
export const jarCap = () => [30, 45, 60, 70, 80][(S.buildings.find((b) => b.type === 'jar')?.tier || 1) - 1];
export const mkStar = (kind = 'life', memo = null, tier = 1) => ({ id: uid(), kind, tier, memo: memo ? [memo] : [] });

/* 每日任務隔天重來 */
export function newDay() { const today = dayKey(); for (const t of S.tasks) if (t.daily && t.done && t.done !== today) { t.done = null; t.steps.forEach((x) => { x.done = false; }); } }
/* 每天第一次來：算連續幾天，回傳今天有幾顆星；今天領過就回傳 null */
export function checkIn() { const t = dayKey(), y = new Date(); y.setDate(y.getDate() - 1); if (S.login.d === t) return null; const n = S.login.d === dayKey(y) ? S.login.n + 1 : 1; S.login = { d: t, n }; save(); return { n, stars: n >= 3 ? 2 : 1 }; }
export function addTask({ title, kind = 'life', size = 1, daily = false, steps = [] }) { const t = { id: uid(), title, kind, size, daily, steps: steps.map((s) => ({ t: s, done: false })), done: null, at: Date.now(), count: 0 }; S.tasks.unshift(t); save(); bus.emit('tasks'); return t; }
export function completeTask(id, { note = '', photo = '', pub, up } = {}) {
  const t = S.tasks.find((x) => x.id === id); if (!t || t.done) return null; const lv = levelOf(); t.done = dayKey(); t.count++;
  const n = SIZES[t.size].stars + Math.min(2, t.steps.length > 2 ? 1 : 0), memo = { t: t.title, d: Date.now(), k: t.kind };
  const list = Array.from({ length: n }, () => mkStar(t.kind, memo)); S.log.push({ d: Date.now(), t: t.title, k: t.kind, n, type: 'task', id: t.id, ...(note && { note }), ...(photo && { photo }), ...(pub === 0 && { pub }), ...(up === 0 && (note || photo) && { up }) }); if (S.log.length > 1500) S.log.shift();
  S.bear.happy = Math.min(100, S.bear.happy + 6); if (S.clouds > 0) S.clouds--; deposit(list); save(); bus.emit('tasks'); return { t, n, list, lv, l: S.log.at(-1) };
}
/* 按錯了：星星還沒用掉、也還沒升級，就可以整件退回去 */
export function undoTask({ t, list, lv, l }) {
  if (levelOf() !== lv || !t.done || list.some((s) => !S.stars.includes(s))) return false;
  S.stars = S.stars.filter((s) => !list.includes(s)); for (const s of list) S.light -= TIERS[s.tier - 1].v; t.done = null; t.count--; S.log = S.log.filter((q) => q !== l); save(); bus.emit('tasks'); bus.emit('stars'); bus.emit('light'); return true;
}
/* 做完任務、專心、收星塵：星星直接進瓶子，畫面上再演一段飛進去的動畫，中途關掉網頁也不會少 */
export function deposit(list) { S.stars.push(...list); for (const s of list) S.light += TIERS[s.tier - 1].v; bus.emit('fly', list); save(); bus.emit('stars'); bus.emit('light'); }
/* 跟角色互動、每日小任務、升級得到的：星星先以流星掉進世界，撿到才進瓶子；沒撿的會留在存檔裡 */
export function grant(list) { S.falling.push(...list); bus.emit('meteors', list); save(); }
export function collect(star) { S.falling = S.falling.filter((s) => s.id !== star.id); S.stars.push(star); S.light += TIERS[star.tier - 1].v; save(); bus.emit('stars'); bus.emit('light'); }
export function mergeStars(a, b) {
  const A = S.stars.find((s) => s.id === a), B = S.stars.find((s) => s.id === b); if (!A || !B || A === B || A.tier !== B.tier || A.tier >= 5) return null;
  const n = { id: uid(), tier: A.tier + 1, kind: Math.random() < 0.5 ? A.kind : B.kind, memo: [...A.memo, ...B.memo].slice(-12) }; S.stars = S.stars.filter((s) => s !== A && s !== B); S.stars.push(n);
  S.light += TIERS[n.tier - 1].v - 2 * TIERS[A.tier - 1].v; save(); bus.emit('stars'); bus.emit('light'); return n;
}
/* 丟一顆星星出去：挑最小但夠用的，找零退回玻璃星 */
export function spendOne(need) {
  if (!S.stars.length) return null; const by = [...S.stars].sort((a, b) => a.tier - b.tier); const s = by.filter((x) => TIERS[x.tier - 1].v <= need).pop() || by[0], v = TIERS[s.tier - 1].v;
  S.stars = S.stars.filter((x) => x !== s); const change = Math.max(0, v - need); for (let i = 0; i < change; i++) S.stars.push(mkStar(s.kind, s.memo[0])); S.spent += Math.min(v, need); save(); bus.emit('stars'); return { star: s, value: Math.min(v, need), change };
}
/* 用星光買東西：一顆一顆花，找零留著 */
export function pay(n) { if (wealth() < n) return false; let left = n; while (left > 0) { const r = spendOne(left); if (!r) break; left -= r.value; } save(); return true; }
/* 一鍵付款：從小的開始湊，找零留在瓶子裡 */
export const owns = (id) => S.own.includes(id);
export function unlock(id, cost) { if (owns(id)) return true; if (!pay(cost)) return false; S.own.push(id); save(); return true; }
export const buyLand = (slot, kind) => { const c = LAND_COST[S.lands.length]; if (!pay(c)) return null; const l = { slot, kind }; S.lands.push(l); save(); return addLand(l, 0); };
export const todayLog = () => { const k = dayKey(); return S.log.filter((l) => dayKey(new Date(l.d)) === k); };
export const onceToday = (k) => { const d = dayKey(); if (S.used[k] === d) return false; S.used[k] = d; save(); return true; };
export const streak = () => { const on = new Set(S.log.map((l) => dayKey(new Date(l.d)))), d = new Date(); let n = 0; if (!on.has(dayKey(d))) d.setDate(d.getDate() - 1); while (on.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); } return n; };
export const week = () => [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); const k = dayKey(d); return S.log.reduce((a, l) => a + (dayKey(new Date(l.d)) === k ? l.n : 0), 0); });
/* 名片碼：沒有伺服器，所以把自己的近況包成一段文字，貼給朋友就能互加 */
export const myCard = () => 'ISLE-' + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify([1, S.name, S.coat, levelOf(), S.light, streak(), week(), S.motto, S.reg, pack(S), S.share ? [dayKey(), S.tasks.filter((t) => !t.done || t.done === dayKey()).slice(0, 12).map((t) => { const l = t.done && S.log.findLast((q) => q.id === t.id && q.pub !== 0); return [t.title.slice(0, 24), t.done ? 1 : 0, l?.photo ? 1 : 0, (l?.note || '').slice(0, 40)]; })] : 0, S.look])))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function readCard(txt) {
  const m = String(txt).match(/ISLE-([\w-]{8,9000})/); if (!m) return null;
  try { const b = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), a = JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)))), int = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0)); if (a[0] !== 1 || !a[1]) return null; return cleanFriend({ id: 'f' + int(a[8], 1e15), name: a[1], coat: a[2], level: a[3], light: a[4], streak: a[5], week: a[6], motto: a[7], isle: a[9], today: a[10], look: a[11], at: Date.now() }); } catch { return null; }
}
/* 別人給的資料一律重新檢查長度和範圍 */
export function cleanFriend(f) {
  const int = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0)), a = []; a[1] = f.name; a[2] = f.coat; a[3] = f.level; a[4] = f.light; a[5] = f.streak; a[6] = f.week; a[7] = f.motto; a[9] = f.isle; a[10] = f.today;
  return { id: f.id, uid: f.uid, name: String(a[1]).slice(0, 8), coat: int(a[2], 5), look: fixLook(f.look, int(a[2], 5)), level: int(a[3], LEVELS.length), light: int(a[4], 1e7), streak: int(a[5], 9999), week: [...Array(7)].map((_, i) => int(a[6]?.[i], 999)), motto: String(a[7] || '').slice(0, 24), isle: Array.isArray(a[9]) ? a[9] : null, today: Array.isArray(a[10]) && Array.isArray(a[10][1]) ? { d: String(a[10][0]).slice(0, 10), list: a[10][1].slice(0, 12).filter(Array.isArray).map((t) => ({ t: String(t[0]).slice(0, 24), done: !!t[1], photo: !!t[2], note: String(t[3] || '').slice(0, 40) })) } : null, at: f.at || Date.now(), visit: !!f.visit };
}
/* 換穿搭：斗篷色 0–5 還是一起記，舊版名片才看得懂 */
export function setLook(l) { S.look = fixLook(l); S.coat = coatOf(S.look); save(); }
/* 把一筆星光換成最少顆的星星 */
export function starsFor(v, kind, memo) { const l = []; for (let t = 5; t >= 1; t--) while (v >= TIERS[t - 1].v) { l.push(mkStar(kind, memo, t)); v -= TIERS[t - 1].v; } return l; }
export { pick };
