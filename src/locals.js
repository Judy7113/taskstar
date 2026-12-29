/* 住在各個地區的島民：不是好友，只是剛好住在這裡。走過去可以聊天、玩他們那一區的小遊戲 */
import { makeCritter } from './actors.js';
import { heightAt, REGIONS } from './terrain.js';
import { BEST, GAMES } from './games.js';
import { sfx } from './audio.js';
import * as st from './state.js';
import * as W from './wishes.js';
import { pick, dayKey, tween, wait, damp, dampAngle } from './util.js';

const L = [
  { reg: 'home', at: [-8.5, 8.5], name: '阿刺', game: 'race', voice: 1.55, opt: { kind: 'hedgehog', base: '#b48a68', cream: '#f3dfc4', inner: '#d9a08c', scarf: '#d9703f', scale: 0.66, slim: 0.9 }, hi: '呼，我剛把跑道量完一圈。', lines: ['我送信的，今天剛好沒有信。', '我不太能跟人擁抱，你懂的。所以我都用揮手的。', '早上的草有露水，跑起來腳會涼涼的，很舒服。', '圓圓跑步的時候耳朵會往後倒，你下次注意看。', '我跑不快，可是我認得路。'], ask: '要不要跟圓圓比一場？我來當裁判。', win: '哇，你先到！圓圓在後面喘呢。', lose: '圓圓贏了。牠平常看起來很慢，對吧？' },
  { reg: 'forest', at: [3, 2.5], name: '栗子', game: 'acorn', voice: 1.75, opt: { kind: 'squirrel', base: '#b8683a', cream: '#f8e3c4', inner: '#e0a07c', scarf: '#5f8f45', scale: 0.72, slim: 0.84 }, hi: '噓，小聲點，我在記橡果埋在哪裡。', lines: ['我去年埋了四十三顆，找回來十二顆。剩下的都變成樹了吧。', '那棵老樹裡面有門，我敲過，沒人應。', '下過雨之後蘑菇會一夜之間冒出來，超誇張。', '我尾巴很重喔，睡覺的時候剛好當棉被。', '你有沒有放了東西然後忘記放哪？我每天都這樣。'], ask: '我把橡果藏在碗下面，你盯緊喔，我手很快。', win: '你眼睛也太好了吧！', lose: '嘿嘿，手比眼睛快。再練練？' },
  { reg: 'beach', at: [2.6, 4.2], name: '波波', game: 'sand', voice: 0.9, opt: { kind: 'seal', base: '#8e9bab', cream: '#e9edf0', inner: '#c7a3a3', scarf: '#e0705a', scale: 0.86, slim: 1.02 }, hi: '嗨，沙子今天溫溫的，剛剛好。', lines: ['我可以在這裡躺一整個下午，真的，沒在誇張。', '那艘船在我來之前就在了。沒人知道是誰的。', '燈塔晚上會轉，我都拿它當時鐘。', '踩在濕的沙子上，腳印會慢慢不見，我很喜歡看那個。', '你有沒有聽過螃蟹走路的聲音？喀喀喀的。'], ask: '來疊沙堡吧。放歪的地方會垮掉，慢慢來。', win: '好高！等一下潮水來之前，先看久一點。', lose: '垮了也很好看啊，像山。再來一座？' },
  { reg: 'high', at: [0, -3.4], name: '咕咕', game: 'stones', voice: 0.8, opt: { kind: 'owl', base: '#7d6450', cream: '#f0dfc2', inner: '#c79a6a', scarf: '#4d5f9e', scale: 0.8, slim: 0.96 }, hi: '嗯？喔，是你。我剛剛在打瞌睡。', lines: ['白天太亮了，我都瞇著眼睛過。', '這些石頭很老，老到連我阿嬤都說不清楚。', '這裡的風會繞著石頭轉一圈再走，你站中間試試。', '我脖子可以轉很多，要看嗎？算了，上次嚇到人。', '夜裡從這邊看海，會分不出哪邊是天空。'], ask: '石頭會唱歌，照它的順序碰一遍。記得住嗎？', win: '記性真好。我只記得到第三個。', lose: '記到後面腦袋會打結，正常的。' },
  { reg: 'bloom', at: [3.6, -2.6], name: '小櫻', game: 'petals', voice: 1.5, opt: { kind: 'deer', base: '#c48f64', cream: '#fff1de', inner: '#efb0a4', scarf: '#e8829f', scale: 0.82, slim: 0.84 }, hi: '啊，你頭上有一片花瓣。別動，很好看。', lines: ['我在做書籤，花瓣要壓七天才會平。', '那棵大的開得最晚，可是開最久。', '錦鯉認得我的腳步聲，我一靠近牠們就全來了。', '我試過泡櫻花茶，老實說……沒什麼味道。', '樹下的椅子下午三點最舒服，太陽剛好繞過去。'], ask: '幫我接花瓣好不好？落到地上就髒了，金色的特別難得。', win: '這麼多！夠我做一整本了。', lose: '沒關係，風今天不太聽話。' },
  { reg: 'dande', at: [-2.6, 1.6], name: '棉棉', game: 'glide', voice: 1.15, opt: { kind: 'sheep', base: '#fbf4e8', cream: '#d9b796', inner: '#e8b3a0', scarf: '#6f9fc9', scale: 0.86, slim: 1 }, hi: '咩——啊，不是，你好。', lines: ['風大的時候我會抓住柵欄，不然毛太蓬會被吹走。', '風車磨的麵粉都送去誰家了？我也想知道。', '從這個坡滾下去要六秒。我試過很多次。', '有人說數羊會睡著，可是我數自己就只有一隻。', '乾草捲後面是最好的午睡位置，不要告訴別人。'], ask: '抓著大蒲公英跳下去，可以飛很遠喔，真的。', win: '飛得好穩！下次換我，可是我好像太重了。', lose: '落地也很帥。風往那邊吹的時候再試一次。' },
  { reg: 'crescent', at: [2.4, -5.2], name: '慢慢', game: 'turtles', voice: 0.66, opt: { kind: 'turtle', base: '#8fae6a', cream: '#efe6b8', inner: '#c9b27a', scarf: '#e0a64a', scale: 0.84, slim: 0.98 }, hi: '你……來……啦。開玩笑的，我講話沒那麼慢。', lines: ['我第一次來這裡，花了十一天。路上風景很好。', '月亮門要晚上看，影子會剛好圓起來。', '火堆我每天都會加柴，總有人會走累。', '不急。急的話會錯過很多小東西，像是那隻寄居蟹。', '我的殼上有一道裂痕，是年輕的時候跟浪吵架。'], ask: '蛋要孵出來了，小傢伙們老是走錯方向，幫忙把牠們趕回海裡吧。', win: '牠們都到了。謝謝你走這麼多路。', lose: '還有幾隻在沙灘上晃，我等一下慢慢帶牠們過去。' },
  { reg: 'maple', at: [6.2, 6.6], name: '阿楓', game: 'drum', voice: 1.2, opt: { kind: 'fox', base: '#d8743a', cream: '#fff2e0', inner: '#5a4038', scarf: '#8e3f35', scale: 0.84, slim: 0.84 }, hi: '你聽，溪水那邊有一個拍子。', lines: ['鼓皮天氣一乾就會變緊，聲音也比較亮。', '我把落葉掃成一堆，隔天又散了。後來我就改成跳進去。', '橋是我爺爺蓋的，走到中間會咿一聲，不用怕。', '這裡一直是秋天，所以我只有一件外套。', '我練一首歌練了兩個月，最後忘記開頭怎麼打。'], ask: '來打鼓！圈圈疊到鼓面上的時候敲下去就對了。', win: '節奏超穩！要不要考慮組團？', lose: '有幾下很準喔，跟著水聲再試試。' },
  { reg: 'spruce', at: [-4.6, 5.4], name: '雪球', game: 'snow', voice: 1.65, opt: { kind: 'penguin', base: '#39465f', cream: '#ffffff', inner: '#ef9a3a', scarf: '#d8493f', scale: 0.74, slim: 0.98 }, hi: '你穿這樣不冷嗎！我是說，我不冷啦。', lines: ['池子上的冰夠厚，我每天早上都去踩一踩。', '木屋的煙囪一直在冒煙，裡面有在煮湯，我聞得到。', '下雪的時候超安靜，連自己的呼吸都聽得到。', '我走路會搖，不是在跳舞。好吧，有時候是。', '雪人的帽子是我去年弄丟的那頂，結果它戴起來比較好看。'], ask: '打雪仗！雪人會從雪裡冒出來，看到就丟。', win: '你丟得也太準！你是不是偷練過？', lose: '它們冒出來太快了啦，不能怪你。' },
  { reg: 'atoll', at: [10.4, -3.4], name: '露露', game: 'skip', voice: 1.35, opt: { kind: 'axolotl', base: '#f7b9c6', cream: '#ffe6ea', inner: '#f08ca4', scarf: '#7a88d8', scale: 0.8, slim: 0.92 }, hi: '呼嚕……抱歉，我剛從水裡上來。', lines: ['這圈水比外面的海溫一點，我泡著就不想出來。', '我可以在水裡微笑，上來也是同一個表情。', '晚上這裡會自己亮，省了很多燈油。', '珊瑚長得很慢，一年只長一根手指那麼多。', '藍色的樹聞起來有點像雨。你靠近聞聞看。'], ask: '你會打水漂嗎？石頭碰到水的那一下再按，它就會繼續跳。', win: '好遠喔！我潛下去都看得到它一路跳過去。', lose: '沉下去了。沒關係，我等等幫你撿回來。' },
];
export class Locals {
  constructor(w) { this.w = w; this.list = []; this.wait = 1; }
  update(dt) {
    const w = this.w, P = w.player.p; if (w.mode === 'title' || w.mode === 'cinema') return;
    if ((this.wait -= dt) < 0) { this.wait = 0.7; const near = (d) => { const r = REGIONS.find((q) => q.id === d.reg); return r && r.up >= 1 ? Math.hypot(r.x + d.at[0] - P.x, r.z + d.at[1] - P.z) : 1e9; }; const d = L.filter((q) => !this.list.some((n) => n.d === q) && near(q) < 52).sort((a, b) => near(a) - near(b))[0]; if (d) this.make(d); }
    for (const n of this.list) { const d = Math.hypot(n.p.x - P.x, n.p.z - P.z), on = d < 48, i = w.movers.indexOf(n); n.a.group.visible = on; if (on && i < 0) w.movers.push(n); if (!on && i >= 0) w.movers.splice(i, 1); if (on && !n.busy) n.follow ? this.walkWith(n, dt) : w.roam(n, dt); else if (on) { n.sp = 0; n.p.y = w.flo(n.p); w.sync(n); } }
  }
  make(d) { const r = REGIONS.find((q) => q.id === d.reg), x = r.x + d.at[0], z = r.z + d.at[1], a = makeCritter({ shells: 9, ...d.opt }), w = this.w, n = { a, p: w.player.p.clone().set(x, heightAt(x, z), z), yaw: Math.atan2(r.link ? r.link.x - x : -x, r.link ? r.link.z - z : -z), sp: 0, tgt: null, next: 4, home: [x, z], range: 1.8, id: 'local_' + d.reg, name: d.name, voice: d.voice, d }; w.scene.add(a.group); a.owner = n; w.movers.push(n); w.sync(n); this.list.push(n); return n; }
  candidates(add) { for (const n of this.list) if (n.a.group.visible) add(n.p.x, n.p.z, 1.9, { label: `跟${n.name}說話`, act: () => this.talk(n), y: 1.7, id: n.id, pri: 0.12 }); }
  talk(n) {
    const w = this.w, d = n.d, id = d.reg, key = 'met' + id, S = st.S, first = !S.used[key]; w.face(n); w.talking = n; n.hold = 60; n.a.play('wave', 1.2); if (first) { S.used[key] = dayKey(); st.save(); }
    const end = () => { n.hold = 1; }, best = S.best?.[d.game], G = GAMES[d.game], stay = (a, t = 2) => { n.hold = 60; w.talking = n; n.a.play(a, t); }, open = (text, options) => w.ui.dialog({ name: n.name, voice: n.voice, text, close: end, stats: [['感情', W.level(id) * 20]], options });
    const C = w.ui.coach, play = () => { end(); w.games.start(d.game, n); };
    const beg = () => { const q = W.wish(id), game = q[0] === 'game'; stay('think'); open(q[2], [game ? ['好，現在就玩', () => { C.take({ id, n: W.level(id) }); C.track = null; play(); }, { k: 'task' }] : ['好，我來幫忙', () => { C.take({ id, n: W.level(id) }); end(); }, { k: 'task' }], ['先聊別的', () => { stay('look', 1); main(pick(d.lines)); }]]); };
    const main = (text) => { const q = !st.guest && W.wish(id), ok = q && W.ready(id), got = q && C.has(id), game = q && q[0] === 'game'; open(text, [q && (ok ? [game ? '你拜託的事，我完成了' : `把 ${W.count(q[0], q[1])}交給${n.name}`, () => this.help(n), { k: 'task', sub: '準備好了' }] : got ? (game ? [`陪${n.name}玩「${G.title}」`, play, { k: 'task', sub: '還沒過關' }] : [`帶 ${W.count(q[0], q[1])}來`, () => { end(); C.open(id); }, { k: 'task', sub: `進度 ${W.have(q[0])}／${q[1]}` }]) : [`${n.name}有事想請你幫忙`, beg, { k: 'task', sub: '聽聽看' }]), [`玩「${G.title}」${best !== undefined && !st.guest ? `（最佳 ${BEST(d.game, best)}）` : ''}`, play, { k: 'play' }], ['聊聊天', () => { stay(pick(['think', 'clap', 'wave', 'look'])); let t; do t = pick(d.lines); while (t === n.said); n.said = t; main(t); }], ['一起做點什麼', () => { stay('look', 1); more(); }]].filter(Boolean)); };
    const more = () => { const lv = W.level(id), L = W.LEVELS.slice(0, lv).map(([k, t]) => [k === 'walk' && n.follow ? '在這裡分開' : t, () => this.act(n, k)]), nx = W.LEVELS[lv]; open(lv ? '好啊，要做什麼？' : '我們才剛認識，先幫我一個忙，我們再一起玩吧。', [...L, nx && [`再幫一次忙就能「${nx[1]}」`, () => beg(), { k: 'task', sub: '聽聽看' }], ['先不用', () => { stay('look', 1); main(pick(d.lines)); }]].filter(Boolean)); };
    main(first ? `我是${d.name}。${d.hi}${d.ask}` : W.ready(id) ? '咦，你是不是帶了什麼來？' : pick([d.hi, d.ask, pick(d.lines)]));
  }
  /* 完成他的請求：感情升一級，多一種可以一起做的事 */
  help(n) {
    const w = this.w, id = n.d.reg, q = W.fulfil(id); if (!q) return; const lv = W.level(id); n.a.play('cheer', 2.6); w.player.a.play('cheer', 2); w.fx.love(n.p.clone().setY(n.p.y + 1.5), 9); sfx('heart'); w.ui.hud(); n.hold = 60; w.talking = n; if (!st.guest) w.starfall(1, `幫了${n.name}的忙`, 'rest', 1.6);
    w.ui.dialog({ name: n.name, voice: n.voice, stats: [['感情', lv * 20]], text: `${q[3]}（現在可以跟${n.name}「${W.LEVELS[lv - 1][1]}」了）`, close: () => { n.hold = 1; }, options: [['不客氣', () => {}], ['一起做點什麼', () => this.act(n, W.LEVELS[lv - 1][0])]] });
  }
  act(n, k) {
    const w = this.w, P = w.player, mid = () => n.p.clone().lerp(P.p, 0.5); w.face(n); n.hold = 5; const close = (gap, f) => { const a = Math.atan2(P.p.x - n.p.x, P.p.z - n.p.z), g = P.p.clone(), h = n.p.clone(); h.x += Math.sin(a) * gap; h.z += Math.cos(a) * gap; h.y = w.flo(h); w.noPush = 4; P.yaw = a + Math.PI; n.yaw = a; tween(0.4, (t) => P.p.lerpVectors(g, h, t), f); };
    if (k === 'five') { w.busy = 1.4; close(0.95, () => { P.a.play('five', 1.1); n.a.play('five', 1.1); wait(0.35, () => { sfx('done'); w.fx.sparkle(mid().setY(n.p.y + 1.1), 16); }); }); }
    if (k === 'dance') { w.busy = 4.8; P.a.play('dance', 5); n.a.play('dance', 5); for (let i = 0; i < 12; i++) wait(i * 0.4, () => { sfx('star', [0, 2, 4, 5, 4, 2, 4, 7, 5, 4, 2, 0][i]); if (i % 3 === 0) w.fx.sparkle(mid().setY(n.p.y + 1.5), 6, '#ffd0de', 2); }); }
    if (k === 'hug') { w.busy = 3; close(0.72, () => { P.a.play('openarms', 0.4, 'hug'); n.a.play('openarms', 0.4, 'hug'); sfx('heart'); w.fx.love(mid().setY(n.p.y + 1.5), 7); wait(2.8, () => { P.a.play('idle'); n.a.play('idle'); }); }); }
    if (k === 'walk') { n.follow = !n.follow; n.hold = 0; n.a.play(n.follow ? 'cheer' : 'wave', 1.2); w.ui.bubble(n.a, n.follow ? '好，你帶路。' : '那我慢慢走回去。', 2.4); }
    if (k === 'gift') { const it = W.GIFT[n.d.reg]; if (st.onceToday('gift' + n.d.reg)) { n.a.play('cheer', 1.6); w.gain(it, 2); } else w.ui.bubble(n.a, '今天的給過你啦，明天再來。', 2.6); }
  }
  /* 跟著你走 */
  walkWith(n, dt) { const w = this.w, P = w.player, d = Math.hypot(P.p.x - n.p.x, P.p.z - n.p.z); if (P.swim || P.dive || d > 26) { n.follow = false; n.p.set(n.home[0], heightAt(...n.home), n.home[1]); w.sync(n); return; } if (d > 2.1) w.walk(n, dt, P.p.x, P.p.z, Math.min(6.4, 1.6 + (d - 1.6) * 1.5), 1.7); else { n.sp = damp(n.sp, 0, 9, dt); n.yaw = dampAngle(n.yaw, Math.atan2(P.p.x - n.p.x, P.p.z - n.p.z), 4, dt); } n.p.y = damp(n.p.y, w.flo(n.p), 14, dt); n.a.lookAt(P.p); w.sync(n); }
}
export const who = (id) => L.find((d) => d.reg === id);
export const NAMES = Object.fromEntries(L.map((d) => [d.reg, d.name]));
export const settle = (d) => { L.push(d); NAMES[d.reg] = d.name; };
