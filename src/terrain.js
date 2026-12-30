import * as THREE from 'three';
import { clamp, lerp, fbm, noise2, smooth, U, GLSL_NOISE, SEAS, seasU, tween } from './util.js';

/* zones：留給地標和小遊戲的空地 [相對 x, 相對 z, 半徑, 整平的高度]，第一個是小遊戲場地。
   tint：地色 [草地色, 濃度, 沙色]。climate：不管哪個季節都維持的樣子 */
const hyp = (a, b) => Math.sqrt(a * a + b * b); // 比 Math.hypot 快很多，地形要算幾十萬次
export const REGIONS = [
  { id: 'home', name: '圓圓草原', x: 0, z: 0, r: 21, h: 1.5, rough: 0.35, level: 1, zones: [] },
  { id: 'forest', name: '低語森林', x: -32, z: -9, r: 17.5, h: 2.7, rough: 0.9, level: 2, link: 'home', zones: [[3, 4.4, 3.6, 2.6], [-6, -4.6, 3.6, 3.1], [5.6, -7, 4]], tint: ['#58803f', 0.8] },
  { id: 'beach', name: '貝殼海灣', x: 31, z: 14, r: 17, h: 1.0, rough: 0.25, level: 3, link: 'home', zones: [[-1, 2.6, 3.8, 0.96], [9, -5.4, 2.8, 1.5], [4.4, 11.2, 2.6]], tint: ['#a9c26a', 0.7, '#f8e2b4'] },
  { id: 'high', name: '望星高地', x: 4, z: -33, r: 18, h: 5.6, rough: 0.8, level: 4, link: 'home', zones: [[0, 0, 5.2, 8.1], [8.4, -7.4, 3, 5.6]], tint: ['#8d9860', 0.75] },
  { id: 'bloom', name: '粉櫻半島', x: -11.5, z: 31, r: 17, h: 2.2, rough: 0.5, level: 5, link: 'home', zones: [[3.6, 2.4, 4.6, 2.3], [-4.8, -3, 3, 2.6], [-5.6, 6.6, 3.4]], tint: ['#c3cb7a', 0.7], climate: 'spring' },
  { id: 'dande', kind: 'dande', name: '蒲公英花丘', x: 66, z: -3, r: 17, h: 2.4, rough: 0.35, level: 6, link: 'beach', zones: [[0, 0, 3.6, 6.4], [-8.4, 5.4, 2.6, 2.7]], tint: ['#c9cc58', 0.8] },
  { id: 'crescent', kind: 'crescent', name: '月牙沙洲', x: 4, z: 68, r: 17, h: 1.0, rough: 0.2, level: 7, link: 'bloom', zones: [[0, -3.4, 4, 1.1], [-9.6, -1.6, 2.8, 1.1], [9, -4, 2.4, 1.1]], tint: ['#b5cc86', 0.6, '#fdf0d8'] },
  { id: 'maple', kind: 'maple', name: '楓紅山谷', x: -63, z: -30, r: 17.5, h: 3.5, rough: 0.8, level: 8, link: 'forest', zones: [[8.4, 4.2, 3.8, 3.2], [0, 0, 4.4], [-8.6, -3.4, 2.6, 3.6]], tint: ['#b39a4a', 0.75], climate: 'autumn' },
  { id: 'spruce', kind: 'spruce', name: '雲杉高嶺', x: 29, z: -64, r: 18, h: 5.2, rough: 0.8, level: 9, link: 'high', zones: [[-2, 4, 4.6, 6.2], [7.4, -3.6, 3.4, 6.4], [-7.6, -4.6, 3.6, 5.9]], tint: ['#8aa08e', 0.8], climate: 'winter' },
  { id: 'atoll', kind: 'atoll', name: '星光環礁', x: -47, z: 51, r: 17, h: 1.7, rough: 0.35, level: 10, link: 'bloom', zones: [[10.4, -3.4, 2.4, 1.5], ...[0, 1, 2, 3, 4].map((i) => { const a = 0.35 + i / 5 * Math.PI * 2; return [Math.cos(a) * 8.6, Math.sin(a) * 8.6, 1.3, 1.35]; })], tint: ['#6cae96', 0.85, '#eadff0'] },
  // 外圈的遠洋群島
  { id: 'laven', kind: 'laven', name: '薰衣草丘', x: 101, z: 8, r: 17.5, h: 2.5, rough: 0.35, level: 11, link: 'dande', zones: [[0, 5, 3.4, 2.5], [-6.6, -4.4, 3.8, 3], [6.8, -5.2, 2.5, 2.7]], tint: ['#a3ab66', 0.8] },
  { id: 'ember', kind: 'ember', name: '溫泉火山', x: -60, z: -68, r: 18, h: 2.6, rough: 0.4, level: 12, link: 'maple', zones: [[0.5, 7.4, 3.4, 2.5], [9, 0.6, 3.2], [-8.6, 5.2, 3], [-2.5, -4.5, 5], [6.6, -7.2, 2.4]], tint: ['#77705f', 0.9, '#6f665f'] },
  { id: 'bamboo', kind: 'bamboo', name: '青竹谷', x: 63, z: -76, r: 17.5, h: 2.8, rough: 0.6, level: 13, link: 'spruce', zones: [[2.2, 7, 3.7, 2.6], [-6.4, -3.8, 3.2, 3.2], [6.6, -5.6, 2.8, 3], [9.4, 7.6, 2.8, 2.3]], tint: ['#6f9a52', 0.85] },
  { id: 'marsh', kind: 'marsh', name: '睡蓮濕地', x: -90, z: 68, r: 18, h: 1.95, rough: 0.25, level: 14, link: 'atoll', zones: [[11.8, -5.2, 2.6, 1.7]], tint: ['#7fae62', 0.85, '#cbbd8c'] },
  // 遠洋群島第二批
  { id: 'harbor', kind: 'harbor', name: '晨霧漁港', x: 36, z: 108, r: 17.5, h: 1.5, rough: 0.3, level: 15, link: 'crescent', zones: [[10.4, -1, 2.8, 4.6], [-5.4, 2.4, 3.6, 1.5], [1, 5.4, 2.4, 1.2]], tint: ['#8fa777', 0.85, '#d9cbb0'] },
  { id: 'sunny', kind: 'sunny', name: '向日葵田', x: 97, z: -30, r: 18, h: 2.1, rough: 0.3, level: 16, link: 'laven', zones: [[-3, 3.4, 7.8, 2.1], [9.6, -6.6, 3, 2.3], [-3.6, -10, 3.4, 2.5]], tint: ['#a8b256', 0.85] },
  { id: 'frost', kind: 'frost', name: '極地冰原', x: 29, z: -101, r: 18, h: 1.9, rough: 0.45, level: 17, link: 'spruce', zones: [[0, 4.4, 5.8, 1.9], [-8.6, -5, 3.2, 2.4], [8.4, -5.6, 3.6, 2.3], [-1, -10.4, 2.4, 1.5]], tint: ['#cbd8de', 0.9, '#e6e8e6'], climate: 'winter' },
  { id: 'canyon', kind: 'canyon', name: '紅岩峽谷', x: -99, z: -43, r: 18, h: 2, rough: 0.35, level: 18, link: 'maple', zones: [[1, 1, 5.6, 2], [-9, -2.2, 2.6, 2], [11, 3.8, 3, 1.9]], tint: ['#c98a58', 0.92, '#e9bd8c'], rock: ['#b4583a', '#d98a5c'] },
  { id: 'fungi', kind: 'fungi', name: '菇菇谷', x: -56, z: 90, r: 18, h: 2.1, rough: 0.4, level: 19, link: 'atoll', zones: [[0, 1.4, 4, 1.8], [-8, -4.6, 3.2, 2.6], [7.2, -5.4, 3.6, 2.4]], tint: ['#5f8f72', 0.88, '#cfc4bb'] },
  // 遠洋群島第三批
  { id: 'fair', kind: 'fair', name: '星光遊樂園', x: 102, z: 45, r: 18, h: 1.9, rough: 0.25, level: 20, link: 'laven', zones: [[0.4, 5.4, 4.4, 1.9], [-8.4, -4.4, 4, 2.1], [6.6, -5.6, 4.2, 2.1], [-7.6, 6.6, 2.4, 1.9], [9.6, 4.6, 2]], tint: ['#97bb6a', 0.85] },
  { id: 'ruins', kind: 'ruins', name: '古城遺跡', x: -35, z: -102, r: 18, h: 2.2, rough: 0.45, level: 21, link: 'ember', zones: [[1.6, 3.4, 4.4, 2.2], [2.4, -9.4, 3.8, 5.6], [-10.6, 5, 2.4, 2], [-7, -2.3, 3, 2.2], [9.4, -3.4, 2.8], [9.6, 6.4, 2], [1.2, 11.4, 2.4]], tint: ['#7a9c5a', 0.88, '#d8cbaa'] },
  { id: 'tea', kind: 'tea', name: '梯田茶園', x: 70, z: 72, r: 18, h: 1.7, rough: 0.25, level: 22, link: 'fair', zones: [[1, 8.6, 4, 1.8], [-9, 5, 3, 1.9], [3, -10.4, 2.6, 7.1], [6.8, 9.4, 2.4], [11.4, 6.4, 1.8], [1.5, 14, 4.6]], tint: ['#83a854', 0.9] },
  { id: 'astro', kind: 'astro', name: '星空花園', x: -111, z: 22, r: 18, h: 2, rough: 0.3, level: 23, link: 'marsh', zones: [[1, 2.6, 4.4, 2], [-8.4, -5, 3.6, 3.4], [9, -4.6, 2.8, 2.1], [8.6, 7.2, 3.8], [-3.4, 10, 3.2, 1.9]], tint: ['#7c97a6', 0.85, '#d9d2e2'] },
];
for (const r of REGIONS) if (r.link) r.link = REGIONS.find((g) => g.id === r.link);
/* 可以買的海上空地：四塊挨著家，其他的要等外圍的地區升起 */
export const SLOTS = [{ x: -36, z: 20, r: 12.5 }, { x: 17, z: 38, r: 12.5 }, { x: 37, z: -20, r: 12.5 }, { x: -27, z: -41, r: 12.5 }, { x: 54, z: 37, r: 11, level: 3, link: 'beach' }, { x: -60, z: 3, r: 11, level: 2, link: 'forest' },
  { x: 62, z: -37, r: 11, level: 6, link: 'dande' }, { x: 33, z: 73, r: 11, level: 7, link: 'crescent' }, { x: -23, z: 80, r: 11, level: 7, link: 'crescent' }, { x: -88, z: -10, r: 11, level: 8, link: 'maple' }, { x: -3, z: -79, r: 11, level: 9, link: 'spruce' }, { x: -76, z: 38, r: 11, level: 10, link: 'atoll' }];
/* 地圖放大之前的位置。舊存檔和舊名片的東西跟著所在的地區一起搬 */
const OLD = { home: [0, 0, 17, 1], forest: [-23, -7, 13, 2], beach: [22, 9, 12.5, 3], high: [3, -26, 14, 4], bloom: [-9, 26, 12, 5], dande: [47, -2, 12, 6], crescent: [4, 50, 11, 7], maple: [-45, -22, 12.5, 8], spruce: [22, -48, 13, 9], atoll: [-36, 40, 12, 10] };
const OLDS = [[-27, 14.5, 10], [12.5, 28.5, 10], [27.5, -14, 10], [-20, -30, 10], [38.5, 27, 8.5], [-41, 3.5, 8.5], [44, -27, 8.5], [24, 52, 8.5], [-17, 56, 8.5], [-62, -6, 8.5], [-2, -57, 8.5], [-57, 30, 8.5]];
export const MAP = 3;
/* 第三版地圖：溫泉火山搬到紅岩峽谷和楓谷那一側，青竹谷換到雪地旁邊。島上的東西跟著島走 */
const SWAP = [[63, -76, -123, 8], [-60, -68, 123, -8]], swapped = (x, z) => SWAP.find((q) => hyp(x - q[0], z - q[1]) < 24);
export function moveIsle(S, from2 = false) {
  if (from2) { const go = (o) => { const q = swapped(o.x, o.z); return q ? { ...o, x: o.x + q[2], z: o.z + q[3], moved: true } : o; }; S.buildings = S.buildings.map(go); S.planted = S.planted.map(go); S.cut = (S.cut || []).filter((k) => !swapped(...String(k).split(',').map(Number))); return S; }
  const from = [...Object.entries(OLD).filter(([, o]) => o[3] <= S.seenLevel).map(([id, o]) => { const g = REGIONS.find((r) => r.id === id); return [...o.slice(0, 3), g.x, g.z]; }), ...S.lands.map((l) => [...OLDS[l.slot], SLOTS[l.slot].x, SLOTS[l.slot].z])];
  const go = (o) => { const g = from.map((f) => [hyp(o.x - f[0], o.z - f[1]) / f[2], f]).sort((a, b) => a[0] - b[0])[0][1]; return { ...o, x: o.x + g[3] - g[0], z: o.z + g[4] - g[1], moved: g[3] !== 0 || g[4] !== 0 }; };
  S.buildings = S.buildings.map(go); S.planted = S.planted.map(go); S.cut = []; return S;
}
/* 地標和小遊戲場地：不長樹、不能蓋東西 */
export const zoned = (x, z, m = 0) => REGIONS.some((g) => Math.abs(x - g.x) < g.r * 1.3 + m && Math.abs(z - g.z) < g.r * 1.3 + m && g.zones?.some((q) => hyp(x - g.x - q[0], z - g.z - q[1]) < q[2] + m));
export const LANDS = { meadow: { name: '草地', h: 1.5, rough: 0.35 }, sand: { name: '沙灘', h: 0.95, rough: 0.2 }, hill: { name: '小山', h: 4.4, rough: 0.9 }, flower: { name: '花田', h: 2, rough: 0.5 } };
/* 買來的地也有一個小玩具，放在靠外側的角落，中間留給你蓋東西 */
const out = (r, k, rad, h) => { const a = Math.atan2(r.z - r.link.z, r.x - r.link.x); return [Math.cos(a) * r.r * k, Math.sin(a) * r.r * k, rad, h]; };
const LAND_ZONE = { meadow: (r) => out(r, 0.36, 2.6, 1.5), sand: (r) => out(r, 0.36, 2.6, 1), hill: (r) => out(r, 0.1, 2.2, 4.6), flower: (r) => out(r, 0.36, 2.6, 2) };
export function addLand({ slot, kind }, up = 1) { const s = SLOTS[slot], r = { ...s, ...LANDS[kind], id: 'land' + slot, kind, level: 99, up, land: true, link: REGIONS.find((g) => g.id === (s.link || 'home')), tint: { flower: ['#c8c56a', 0.7], hill: ['#8f9f5e', 0.6], sand: ['#a9c26a', 0.7, '#fbe6bc'], meadow: ['#8fc05c', 0.6] }[kind] }; r.zones = [LAND_ZONE[kind](r)]; REGIONS.push(r); return r; }
REGIONS.forEach((r) => { r.up = r.level === 1 ? 1 : 0; });

export const HALF = 144, SEG = 576, CELL = (HALF * 2) / SEG, N1 = SEG + 1;
const height = new Float32Array(N1 * N1);
const pads = new Map(); // 建築把地整平

/* 每個地區自己的地形：水塘、溪谷、海灣、潟湖、山丘 */
const pond = (dx, dz, x, z, r, deep, q) => lerp(q, deep, smooth(r, r * 0.45, hyp(dx - x, dz - z) + noise2(dx * 0.6, dz * 0.6) * 0.35));
export const brook = (dx, dz) => dx * 0.35 - dz * 0.94 + 0.6 + Math.sin(dx * 0.42) * 1.2; // 青竹谷那條淺溪
export const creek = (dx, dz) => (dx * 0.81 + dz * 0.586) + Math.sin((dx * 0.586 - dz * 0.81) * 0.3) * 1.3; // 楓谷溪流中線的距離
export const gorge = (x) => 0.2 * x + 2.2 * Math.sin(x * 0.28); // 紅岩峽谷的谷底中線
/* 溫泉火山的三個池子 [相對 x, 相對 z, 半徑, 水面高度] */
export const SPA = [[9, 0.6, 2.5, 2.35], [-8.6, 5.2, 2.2, 2.15], [6.6, -7.2, 1.7, 3.0]];
/* 梯田：一階一階往北邊上去，回傳 [高度, 這一階走到哪裡 0..1, 第幾階] */
export const paddy = (x, z) => { const t = clamp((6.2 - z + Math.sin(x * 0.24) * 1.7 - x * x * 0.012) / 2.9, 0, 4.98), i = Math.floor(t), f = t - i; return [lerp((i + smooth(0.74, 0.98, f)) * 1.12, t * 1.12, smooth(1.7, 1, Math.abs(x - 1))), f, i]; };
const SHAPE = {
  fair: (x, z, s, q) => q,
  ruins: (x, z, s, q) => { const n = noise2(x * 0.4, z * 0.4) * 0.8, ramp = smooth(3.4, 2.2, Math.abs(x - 2.4)), m = smooth(0.1, 0.24, s); q += 3.4 * m * lerp(smooth(-5.6, -6.7, z + n), smooth(-2.0, -6.8, z), ramp); return q; },
  tea: (x, z, s, q) => q + paddy(x, z)[0] * smooth(0.04, 0.2, s),
  astro: (x, z, s, q) => q + 1.5 * smooth(9, 3, hyp(x + 8.4, z + 5)) * smooth(0.05, 0.25, s),
  laven: (x, z, s, q) => q + 1.5 * smooth(0.1, 0.7, s) * (0.5 + 0.5 * Math.sin(x * 0.16 + 1.2)),
  ember: (x, z, s, q) => {
    const d = hyp(x + 2.5, z + 4.5) + noise2(x * 0.5, z * 0.5) * 0.5, rib = Math.sin(Math.atan2(z + 4.5, x + 2.5) * 9) * 0.28 * smooth(6.8, 4.5, d) * smooth(1.8, 3, d); q += 7.6 * smooth(8.2, 2.3, d) ** 1.5 + rib * 1.4; q = lerp(q, 7.6, smooth(2.6, 1.5, d));
    for (const p of SPA) { const e = hyp(x - p[0], z - p[1]) + noise2(x * 0.9, z * 0.9) * 0.18; if (e < p[2] + 1.7) { q = lerp(q, p[3] + 0.16, smooth(p[2] + 1.7, p[2] + 0.35, e)); q = lerp(q, p[3] - 0.5, smooth(p[2] + 0.12, p[2] - 0.55, e)); } } return q; },
  bamboo: (x, z, s, q) => Math.min(q, lerp(-0.4, Math.max(q, -0.4), smooth(0.5, 3, Math.abs(brook(x, z))))),
  marsh: (x, z, s, q) => { const d = hyp(x, z) + noise2(x * 0.4, z * 0.4) * 0.9, k = Math.sin(x * 0.9 + Math.sin(z * 0.7) * 1.6) * Math.sin(z * 0.8 + 1.3); return lerp(q, d > 7 && k > 0.45 && Math.abs(z + 5.2) > 3.4 ? 0.2 : -1 - 0.95 * smooth(9.2, 6.2, d), smooth(11, 9.4, d)); },
  harbor: (x, z, s, q) => { q += 3.3 * smooth(8.2, 2.4, hyp(x - 10.4, z + 1)); return Math.min(q, lerp(-2.4, Math.max(q, -2.4), smooth(0.5, 1.12, hyp(x - 1, z - 15) / 9.6))); },
  sunny: (x, z, s, q) => q + 0.8 * smooth(0.1, 0.6, s) * Math.max(0, Math.sin(x * 0.22 - 0.6)),
  frost: (x, z, s, q) => q + (1.9 * smooth(-3, -9, z) * smooth(0.06, 0.3, s) * (0.55 + 0.45 * Math.sin(x * 0.5 + 0.8))) + Math.max(0, Math.sin(x * 0.7 + z * 0.45 + Math.sin(z * 0.5))) * 0.22 * smooth(0.15, 0.3, s),
  canyon: (x, z, s, q) => { const f = Math.abs(z - gorge(x)) + noise2(x * 0.45, z * 0.45) * 0.7, m = smooth(0.13, 0.26, s); return q + (2.5 * smooth(4.7, 5.5, f) + 2.4 * smooth(7.3, 8.1, f)) * m; },
  fungi: (x, z, s, q) => { q += 1.5 * smooth(0.6, 0.3, s) * smooth(0.06, 0.26, s); return pond(x, z, 6.2, 7.2, 3.6, -0.7, q); },
  forest: (x, z, s, q) => pond(x, z, 5.6, -7, 4.4, -0.75, q),
  beach: (x, z, s, q) => q + Math.max(0, Math.sin(x * 0.55 + z * 0.3 + Math.sin(z * 0.4))) * 0.32 * smooth(0.12, 0.3, s),
  high: (x, z, s, q) => q + 2.5 * smooth(0.46, 0.57, s),
  bloom: (x, z, s, q) => pond(x, z, -5.6, 6.6, 3.8, -0.7, q),
  dande: (x, z, s, q) => q + 4.2 * smooth(0.26, 0.86, s) ** 1.15,
  crescent: (x, z, s, q) => Math.min(q, lerp(-2.6, Math.max(q, -2.6), smooth(0.72, 1.24, hyp(x, z - 12.5) / 10.5))),
  maple: (x, z, s, q) => Math.min(q, lerp(-0.45, Math.max(q, -0.45), smooth(0.8, 6, Math.abs(creek(x, z))))),
  spruce: (x, z, s, q) => q + 1.2 * smooth(0.3, 0.6, s),
  atoll: (x, z, s, q) => lerp(q, -1.9, smooth(7.4, 4.8, hyp(x, z) + noise2(x * 0.5, z * 0.5) * 0.5)),
};
/* 算整片地形時一小塊一小塊來，只看碰得到這一塊的小島和小徑，島再多也不會變慢 */
let nearR = null, nearP = null;
function rawHeight(x, z, only) {
  let h = -3.2, warp = 9;
  for (const g of only ? [only] : nearR || REGIONS) {
    if (only ? g !== only : g.up <= 0) continue; const up = only ? 1 : g.up;
    // 離這塊地和它的沙橋都太遠就跳過，外海不必算
    const dx = x - g.x, dz = z - g.z, d2 = dx * dx + dz * dz, R = g.r * 1.75, K = g.link; if (d2 > R * R) { if (!K) continue; const lx = K.x - g.x, lz = K.z - g.z, l2 = lx * lx + lz * lz, t = clamp((dx * lx + dz * lz) / l2), ex = dx - lx * t, ez = dz - lz * t; if (ex * ex + ez * ez > 36) continue; }
    if (warp === 9) warp = fbm(x * 0.09, z * 0.09) * 0.2 + noise2(x * 0.33, z * 0.33) * 0.03;
    const s = 1 - Math.sqrt(d2) / g.r + warp;
    let e = -9, sl = -9;
    if (g.link) { const lx = g.link.x - g.x, lz = g.link.z - g.z, L = hyp(lx, lz), t = clamp(((x - g.x) * lx + (z - g.z) * lz) / (L * L), g.r * 0.6 / L, 1 - g.link.r * 0.6 / L); sl = 1 - hyp(x - g.x - lx * t, z - g.z - lz * t) / 3.1 + warp; if (sl > -0.5) e = -3.2 + 3.15 * smooth(-0.45, 0.02, sl) + 0.6 * smooth(0, 0.4, sl); }
    if (s < -0.5 && e < -8) continue;
    if (s >= -0.5) {
    const top = g.h + fbm(x * 0.14 + g.x, z * 0.14 + g.z) * g.rough;
    let q = -3.2 + 3.15 * smooth(-0.45, 0.02, s) + 0.55 * smooth(0, 0.13, s) + (top - 0.5) * smooth(0.12, g.id === 'high' ? 0.36 : 0.27, s);
    if (SHAPE[g.id]) q = SHAPE[g.id](x - g.x, z - g.z, s, q);
    if (g.zones) for (const o of g.zones) if (o[3]) { const d = hyp(x - g.x - o[0], z - g.z - o[1]); if (d < o[2] + 1.6) q = lerp(q, o[3], smooth(o[2] + 1.6, o[2] - 0.3, d)); }
    e = Math.max(e, q);
    }
    e -= (1 - up) * (g.h + 5);
    const k = 0.9, d = Math.max(k - Math.abs(h - e), 0) / k;
    h = Math.max(h, e) + d * d * k * 0.25;
  }
  return h < -1.2 ? -1.2 + (h + 1.2) * 2.05 + noise2(x * 0.21 + 5, z * 0.21) * Math.min(0.5, (-1.2 - h) * 0.4) + (noise2(x * 0.075 - 3, z * 0.075 + 8) * 1.1 - 0.7) * smooth(0.6, 2, -1.2 - h) : h; // 外海往下加深，才有地方潛水
}
export function heightAt(x, z) {
  const fx = clamp((x + HALF) / CELL, 0, SEG - 0.001), fz = clamp((z + HALF) / CELL, 0, SEG - 0.001);
  const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, i = ix + iz * N1;
  const a = height[i], b = height[i + 1], c = height[i + N1], d = height[i + N1 + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
/* 單一地區升起後的高度：樹木位置只看它，存檔重開才不會變 */
export const soloHeight = (g, x, z) => rawHeight(x, z, g);
export const soloSlope = (g, x, z) => hyp(rawHeight(x + 0.5, z, g) - rawHeight(x - 0.5, z, g), rawHeight(x, z + 0.5, g) - rawHeight(x, z - 0.5, g));
export function slopeAt(x, z) { const e = 0.5; return hyp(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)); }
export const regionAt = (x, z) => REGIONS.filter((g) => g.up > 0.5).sort((a, b) => hyp(x - a.x, z - a.z) / a.r - hyp(x - b.x, z - b.z) / b.r)[0];

const C = (h) => new THREE.Color(h);
const cSand = C('#f2dcae'), cWet = C('#c9ac7c'), cDeep = C('#a9c9b0'), cRock = C('#9c8f86'), cRock2 = C('#77706f');
const cG1 = C('#8cb765'), cG2 = C('#b0ca78'), cG3 = C('#6da05c'), cDirt = C('#c39a68');
export const paths = []; // 踩出來的泥土小徑：{x,z,r}
for (const g of REGIONS) for (const q of g.zones) if (q[3] && !['beach', 'crescent', 'spruce', 'atoll', 'ember', 'marsh', 'harbor', 'frost', 'canyon', 'fungi', 'ruins', 'tea', 'astro'].includes(g.id)) paths.push({ x: g.x + q[0], z: g.z + q[1], r: q[2] * 0.82 });
const tmp = new THREE.Color();
export function groundColor(x, z, h, sl, out) {
  if (h < -0.4) { out.copy(cSand).lerp(cWet, 0.8); return out.lerp(cDeep, smooth(-0.8, -6.5, h) * 0.75); }
  const n = fbm(x * 0.17 + 31, z * 0.17), n2 = noise2(x * 0.9, z * 0.9);
  out.copy(cG1).lerp(cG2, smooth(-0.35, 0.5, n)).lerp(cG3, smooth(0.15, 0.7, -n) * 0.8);
  let sand = cSand, best = 1.35, red = null; for (const g of nearR || REGIONS) { if (!g.tint || g.up <= 0) continue; const d = hyp(x - g.x, z - g.z) / g.r; if (d > 1.35) continue; const T = (g.tc ||= [C(g.tint[0]), g.tint[2] && C(g.tint[2]), g.rock?.map(C)]); out.lerp(tmp.copy(T[0]).multiplyScalar(1 + n * 0.22), g.tint[1] * smooth(1.1, 0.55, d + n2 * 0.08)); if (d < best) { best = d; if (T[1]) sand = T[1]; red = T[2]; } }
  if (h > 0.6) for (const p of nearP || paths) { const a = x - p.x, b = z - p.z, d = a * a + b * b < p.r * p.r * 2.56 ? Math.sqrt(a * a + b * b) : 99; if (d < 99) out.lerp(cDirt, smooth(p.r * 1.25, p.r * 0.5, d + n2 * 0.25) * 0.85); }
  out.lerp(tmp.copy(cRock).lerp(cRock2, clamp(n2 * 0.5 + 0.5)), red ? 0 : smooth(1.05, 1.6, sl) * smooth(0.8, 1.4, h));
  if (red && h > 0.8) { const b = h * 2.1 + n * 0.8, k = b - Math.floor(b); out.lerp(tmp.copy(red[0]).lerp(red[1], smooth(0.35, 0.5, k) * smooth(1, 0.86, k) * 0.85), smooth(0.7, 1.2, sl)); } // 一層一層的紅色岩壁
  out.lerp(sand, smooth(1.02, 0.62, h + n2 * 0.09));
  out.lerp(cWet, smooth(0.16, -0.12, h) * 0.8);
  out.lerp(cDeep, smooth(-0.8, -6.5, h) * 0.75);
  return out;
}
const SNOW = REGIONS.filter((g) => g.climate === 'winter'), BARE = REGIONS.find((g) => g.id === 'canyon');
export const grassy = (x, z) => { const h = heightAt(x, z); if (h < 0.95) return 0; const s = slopeAt(x, z); let g = (SNOW.some((q) => hyp(x - q.x, z - q.z) < q.r) ? 0.3 : hyp(x - BARE.x, z - BARE.z) < BARE.r ? 0.14 : 1) * smooth(1.35, 0.8, s) * smooth(0.95, 1.15, h); for (const p of paths) { const a = x - p.x, b = z - p.z; if (a * a + b * b > p.r * p.r) continue; const d = Math.sqrt(a * a + b * b); if (d < p.r) g *= smooth(p.r * 0.5, p.r, d); } return g; };

export class Terrain {
  constructor(scene) {
    const geo = this.geo = new THREE.BufferGeometry(), pos = new Float32Array(N1 * N1 * 3);
    for (let z = 0; z < N1; z++) for (let x = 0; x < N1; x++) { const i = (x + z * N1) * 3; pos[i] = x * CELL - HALF; pos[i + 2] = z * CELL - HALF; }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    this.tex = new THREE.DataTexture(height, N1, N1, THREE.RedFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: U.uTime, uWet: U.uWet }, seasU());
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vNy,vHt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNy=normal.y; vHt=position.y; vW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying float vNy,vHt; uniform float uTime,uWet;${GLSL_NOISE}${SEAS}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float gr=vn(vW.xz*9.)*.5+vn(vW.xz*31.)*.5;
          vec3 ss=seas(vW.xz); { vec3 c=diffuseColor.rgb; float gm=smoothstep(.62,.95,vHt)*smoothstep(-.02,.06,c.g-c.r*.86), l=dot(c,vec3(.3,.6,.1));
            c=mix(c,vec3(1.5,.72,.17)*(l*.9+.08),ss.y*gm*.82); c=mix(c,c*vec3(.98,1.12,.95)+vec3(.02,.03,.0),ss.x*gm);
            float sn=ss.z*smoothstep(.5,1.02,vHt+gr*.35)*smoothstep(.62,.86,vNy); diffuseColor.rgb=mix(c,vec3(.80,.87,.96),sn*.94); }
          { float gm=smoothstep(.7,1.2,vHt)*smoothstep(-.02,.08,diffuseColor.g-diffuseColor.r*.86), f=vn(vW.xz*vec2(46.,19.))*.6+vn(vW.zx*vec2(63.,24.)+5.)*.4; diffuseColor.rgb*=mix(1.,.62+.62*f,gm*.75); diffuseColor.rgb*=mix(1.,.86+.3*vn(vW.xz*.55),gm); } diffuseColor.rgb*=.9+.2*gr; if(vW.y<-1.4){ float rp=sin(vW.x*5.+vW.z*2.2+vn(vW.xz*.8)*7.); diffuseColor.rgb*=1.+rp*.055*smoothstep(-1.4,-2.4,vW.y); }
          if(vW.y<0.1){ vec2 q=vW.xz*1.1; float t=uTime*.55;
            float a=vn(q+vec2(t,t*.6)), b=vn(q*1.3-vec2(t*.7,t)+9.);
            float ca=pow(1.-abs(a-b),9.); diffuseColor.rgb+=vec3(.55,.62,.5)*ca*smoothstep(.05,-.3,vW.y)*smoothstep(-7.,-1.,vW.y); }
          diffuseColor.rgb*=1.-uWet*.22;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.5,uWet*.7);');
    };
    // 切成 64 塊，共用同一份頂點，鏡頭外的不畫
    this.mesh = new THREE.Group(); this.mesh.name = 'terrain'; scene.add(this.mesh); const NB = 8, B = SEG / NB;
    for (let bz = 0; bz < NB; bz++) for (let bx = 0; bx < NB; bx++) {
      const q = new THREE.BufferGeometry(), id = []; for (const k of ['position', 'normal', 'color']) q.setAttribute(k, geo.attributes[k]); for (let z = bz * B; z < (bz + 1) * B; z++) for (let x = bx * B; x < (bx + 1) * B; x++) { const i = x + z * N1; id.push(i, i + N1, i + 1, i + 1, i + N1, i + N1 + 1); }
      q.setIndex(id); q.boundingSphere = new THREE.Sphere(new THREE.Vector3((bx + 0.5) * B * CELL - HALF, 0, (bz + 0.5) * B * CELL - HALF), B * CELL * 0.71 + 10); const m = new THREE.Mesh(q, mat); m.receiveShadow = true; this.mesh.add(m);
    }
    this.refresh();
  }
  refresh(bx = 0, bz = 0, br = 999) {
    const { position, normal, color } = this.geo.attributes, P = position.array, Nn = normal.array, K = color.array, c = new THREE.Color();
    const lo = (v) => clamp(Math.floor((v - br + HALF) / CELL), 0, SEG), hi = (v) => clamp(Math.ceil((v + br + HALF) / CELL), 0, SEG);
    const x0 = lo(bx), x1 = hi(bx), z0 = lo(bz), z1 = hi(bz), near = [...pads.values()].filter((p) => hyp(p.x - bx, p.z - bz) < br * 1.5 + p.r + 4);
    const Q = 24, tiles = (f) => { for (let a = z0; a <= z1; a += Q) for (let b = x0; b <= x1; b += Q) { const cx = (b + Q / 2) * CELL - HALF, cz = (a + Q / 2) * CELL - HALF, e = Q * CELL * 0.71 + 1; nearR = REGIONS.filter((g) => { if (g.up <= 0) return false; const K = g.link, dx = cx - g.x, dz = cz - g.z; if (hyp(dx, dz) < g.r * 1.76 + e) return true; if (!K) return false; const lx = K.x - g.x, lz = K.z - g.z, t = clamp((dx * lx + dz * lz) / (lx * lx + lz * lz)); return hyp(dx - lx * t, dz - lz * t) < 6.1 + e; }); nearP = paths.filter((p) => hyp(p.x - cx, p.z - cz) < p.r * 1.7 + e); for (let z = a; z < Math.min(a + Q, z1 + 1); z++) for (let x = b; x < Math.min(b + Q, x1 + 1); x++) f(x, z); } nearR = nearP = null; };
    tiles((x, z) => {
      const i = x + z * N1, wx = x * CELL - HALF, wz = z * CELL - HALF; let h = rawHeight(wx, wz);
      for (let q = 0; q < near.length; q++) { const p = near[q], d = Math.max(Math.abs(wx - p.x), Math.abs(wz - p.z)); if (d < p.r + 1.6) h = h + (p.h - h) * smooth(p.r + 1.6, p.r + 0.35, d); }
      height[i] = P[i * 3 + 1] = h;
    });
    tiles((x, z) => {
      const i = x + z * N1, a = height[z * N1 + Math.max(0, x - 1)], b = height[z * N1 + Math.min(SEG, x + 1)], e = height[Math.max(0, z - 1) * N1 + x], f = height[Math.min(SEG, z + 1) * N1 + x];
      const nx = (a - b) / (2 * CELL), nz = (e - f) / (2 * CELL), l = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
      Nn[i * 3] = nx * l; Nn[i * 3 + 1] = l; Nn[i * 3 + 2] = nz * l;
      groundColor(x * CELL - HALF, z * CELL - HALF, height[i], hyp(nx, nz) * 1, c); K[i * 3] = c.r; K[i * 3 + 1] = c.g; K[i * 3 + 2] = c.b;
    });
    for (const a of [position, normal, color]) { if (br < 900) a.addUpdateRange(z0 * N1 * 3, (z1 - z0 + 1) * N1 * 3); else a.clearUpdateRanges(); a.needsUpdate = true; } this.tex.needsUpdate = true;
  }
  flatten(id, x, z, r) { const h = heightAt(x, z); pads.set(id, { x, z, r, h }); this.refresh(x, z, r + 2.5); return h; }
  setPad(id, p) { pads.set(id, p); }
  unflatten(id) { const p = pads.get(id); if (!p) return; pads.delete(id); this.refresh(p.x, p.z, p.r + 2.5); }
  rise(region, onStep, done) {
    let last = -1; const K = region.link, cx = K ? (region.x * 1.35 + K.x * 0.65) / 2 : region.x, cz = K ? (region.z * 1.35 + K.z * 0.65) / 2 : region.z, cr = Math.max(region.r * 1.5, K ? hyp(region.x - K.x, region.z - K.z) / 2 + 4 : 0) + 2; syncZones();
    tween(5.5, (k) => { region.up = Math.max(0.001, 1 - (1 - k) ** 3); if (k - last > 0.012 || k === 1) { last = k; this.refresh(cx, cz, cr); syncZones(); onStep?.(k); } }, done);
  }
}
/* 有自己氣候的地區：粉櫻一直是春天、楓谷一直是秋天、雲杉一直積雪 */
export function syncZones() { ['bloom', 'maple', 'spruce', 'frost'].forEach((c, i) => { const g = REGIONS.find((r) => r.id === c); U.uZone.value[i].set(g.x, g.z, g.r * 1.12, g.up); }); }
