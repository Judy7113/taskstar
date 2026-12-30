/* 別人的島：把「這座島長怎樣」壓成一小段陣列放進名片碼，讀的時候每一格都檢查 */
import { BLUEPRINTS } from './blueprints.js';
import './extras.js';
import { moveIsle, MAP } from './terrain.js';
export const TYPES = ['jar', 'board', 'campfire', 'cottage', 'lamp', 'garden', 'windmill', 'fountain', 'swing', 'observatory', 'path', 'fence', 'shroom', 'bench', 'hammock', 'chime', 'tramp', 'bubbler', 'oven', 'spa', 'slide', 'carousel', 'beacon', 'firework', 'gate'];
const SE = ['summer', 'spring', 'autumn', 'winter'], SK = ['clear', 'snow', 'bow', 'met', 'aur'], TR = ['oak', 'amber', 'pine', 'palm', 'ginkgo', 'sakura', 'star'], LA = ['meadow', 'sand', 'hill', 'flower'];
const r10 = (v) => Math.round(v * 10), rr = (v) => Math.round(((v % 6.2832) + 6.2832) % 6.2832 * 10);
export const pack = (S) => [S.seenLevel, SE.indexOf(S.season), SK.indexOf(S.sky), S.buildings.filter((b) => b.tier > 0 && TYPES.includes(b.type)).slice(0, 90).map((b) => [TYPES.indexOf(b.type), r10(b.x), r10(b.z), rr(b.rot), b.tier]), S.planted.map((t) => [TR.indexOf(t.sp), r10(t.x), r10(t.z)]), S.lands.map((l) => [l.slot, LA.indexOf(l.kind)]), MAP];
export function unpack(a) {
  if (!Array.isArray(a)) return {}; const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n).filter(Array.isArray) : []), num = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(+v) || 0)), at = (l, i) => l[num(i, 0, l.length - 1)];
  const lands = [], used = new Set(); for (const l of arr(a[5], 12)) { const slot = num(l[0], 0, 11); if (!used.has(slot)) { used.add(slot); lands.push({ slot, kind: at(LA, l[1]) }); } }
  const b = arr(a[3], 90).map((q, i) => ({ id: 'v' + i, type: at(TYPES, q[0]), x: num(q[1], -1440, 1440) / 10, z: num(q[2], -1440, 1440) / 10, rot: num(q[3], 0, 63) / 10, tier: num(q[4], 1, BLUEPRINTS[at(TYPES, q[0])].cost.length), light: 0 })), jar = b.find((q) => q.type === 'jar'); if (jar) jar.id = 'jar'; else b.unshift({ id: 'jar', type: 'jar', x: 0, z: 0, rot: 0, tier: 1, light: 0 });
  const isle = { seenLevel: num(a[0], 1, 23), isles: num(a[0], 1, 23), season: at(SE, a[1]), sky: at(SK, a[2]), buildings: b, planted: arr(a[4], 60).map((t, i) => ({ sp: at(TR, t[0]), x: num(t[1], -1440, 1440) / 10, z: num(t[2], -1440, 1440) / 10, s: 0.9 + (i * 7 % 5) * 0.07, rot: i })), lands };
  return a[6] === MAP ? isle : moveIsle(isle, a[6] === 2);
}
const B = (l) => [['jar', 0, 0, 0, 2], ['board', -4.6, -1.6, 0.55, 1], ...l].map(([type, x, z, rot, tier], i) => ({ id: type === 'jar' ? 'jar' : 'n' + i, type, x, z, rot, tier, light: 0 }));
const T = (sp, l) => l.map(([x, z], i) => ({ sp, x, z, s: 0.95 + (i % 4) * 0.08, rot: i * 1.3 }));
const ring = (n, r, f) => [...Array(n)].map((_, i) => f(Math.cos(i / n * 6.283) * r, Math.sin(i / n * 6.283) * r, i));
/* 三位鄰居自己的島，搬來之後就能去玩 */
export const ISLES = {
  mina: { name: 'Mina', light: 60, isle: { seenLevel: 1, season: 'spring', sky: 'bow', tod: 10, lands: [{ slot: 1, kind: 'flower' }], buildings: B([['cottage', 7.5, -5, -0.8, 2], ['garden', 8, 3.5, -0.4, 3], ['garden', -8, 4, 0.4, 2], ['swing', -7.5, -7.5, 0.7, 3], ['fountain', 0, -8.5, 0, 2]]), planted: [...T('sakura', [[-12, 1], [12, -1], [4, -12], [-3.5, -12.5], [-11, 8.5], [11.5, 8]])] } },
  jay: { name: 'Jay', light: 90, isle: { seenLevel: 1, season: 'autumn', sky: 'met', tod: 17.6, lands: [{ slot: 0, kind: 'sand' }, { slot: 2, kind: 'hill' }], buildings: B([['campfire', 6.5, 3.5, 0, 3], ['windmill', 8.5, -6, -0.6, 3], ['windmill', -9, -6.5, 0.6, 2], ['swing', -7.5, 5, 0.9, 2], ['lamp', 3.5, 8.5, 0, 2], ['lamp', -3, 8.5, 0, 2]]), planted: [...T('ginkgo', [[0, -11], [4, -12.5], [-4, -12]]), ...T('amber', [[12, 1], [-12.5, 0.5], [11, 8]])] } },
  tina: { name: 'Tina', light: 140, isle: { seenLevel: 1, season: 'winter', sky: 'aur', tod: 20.8, lands: [{ slot: 0, kind: 'hill' }, { slot: 1, kind: 'meadow' }], buildings: B([['cottage', -7.5, -6, 0.8, 3], ['observatory', 7.5, -7, -0.7, 3], ['campfire', 6.5, 4, 0, 2], ['swing', -7.5, 5.5, 0.9, 3], ...ring(6, 5.6, (x, z, i) => ['lamp', x * (i % 3 === 0 ? 1 : 1), z, 0, 2]).filter((q) => Math.abs(q[1]) > 2.6 && Math.hypot(q[1] + 4.6, q[2] + 1.6) > 2.6 && q[2] > -3 && Math.hypot(q[1] - 6.5, q[2] - 4) > 3)]), planted: [...T('pine', [[-12, 0], [12, -1], [1, -12.5], [-3, -11.5], [11.5, 8]]), ...T('star', [[3.5, -8], [-3.5, -8]])] } },
};
