/* 好感度：只有幫上對方的忙才會增加。每個角色想要的東西都不一樣：某種魚、海底的珍珠、某種樹的果實或落葉，或是陪他完成一件事 */
import * as st from './state.js';
import { save } from './state.js';
import { FID } from './fish.js';
import { REGIONS } from './terrain.js';
import { dayKey } from './util.js';

/* 口袋裡的東西：k → [名字, 量詞, 去哪找, 哪一區才有] */
export const THINGS = {
  apple: ['蘋果', '顆', '搖一搖結了果子的樹'], flower: ['花', '朵', '幫花圃澆水'], shell: ['貝殼', '個', '沿著沙灘走走'], pearl: ['珍珠', '顆', '潛到海底，打開大貝殼'],
  acorn: ['橡果', '顆', '搖一搖葉子茂密的大樹'], cone: ['松果', '顆', '搖一搖森林裡的針葉樹', 'forest'], coconut: ['椰子', '顆', '搖一搖海灣的椰子樹', 'beach'], ginkgo: ['銀杏葉', '片', '搖一搖銀杏樹'], maple: ['楓葉', '片', '搖一搖紅葉樹', 'maple'], petal: ['櫻花瓣', '片', '搖一搖櫻花樹', 'bloom'], starleaf: ['藍星葉', '片', '搖一搖會發光的藍樹', 'atoll'],
  honey: ['蜂蜜', '罐', '每天去薰衣草丘看看蜂箱', 'laven'], bleaf: ['竹葉', '片', '搖一搖竹子', 'bamboo'], catkin: ['柳條', '枝', '搖一搖水邊的柳樹', 'marsh'],
  glass: ['海玻璃', '塊', '到晨霧漁港翻翻魚箱旁邊的網子', 'harbor'], seed: ['葵花籽', '把', '到向日葵田搖一搖白樺樹', 'sunny'], icicle: ['冰柱', '根', '敲一敲極地冰原的冰拱門', 'frost'], prickly: ['仙人掌果', '顆', '小心地敲一敲紅岩峽谷的仙人掌', 'canyon'], spore: ['發光孢子', '團', '搖一搖菇菇谷的大蘑菇', 'fungi'],
  candy: ['棉花糖', '朵', '每天去遊樂園的棉花糖攤', 'fair'], relic: ['彩色陶片', '片', '到古城遺跡翻翻石堆', 'ruins'], tealeaf: ['茶葉', '把', '到梯田茶園翻翻曬茶葉的竹盤', 'tea'], dust: ['星塵', '瓶', '到星空花園的星星池舀一瓶', 'astro'],
};
export const FROM = { oak: 'acorn', pine: 'cone', palm: 'coconut', ginkgo: 'ginkgo', amber: 'maple', sakura: 'petal', star: 'starleaf', cypress: 'cone', bamboo: 'bleaf', willow: 'catkin', birch: 'seed', cactus: 'prickly', glowcap: 'spore', redcap: 'spore', topiary: 'acorn', banyan: 'bleaf', silver: 'starleaf' };
const box = (k) => (FID[k] ? st.S.fish : k in st.S.bag ? st.S.bag : (st.S.keep ||= {}));
export const have = (k) => box(k)[k] || 0;
export const add = (k, n = 1) => { box(k)[k] = have(k) + n; save(); };
export const take = (k, n = 1) => { const b = box(k); if ((b[k] || 0) < n) return false; b[k] -= n; if (!b[k] && !(k in st.S.bag)) delete b[k]; save(); return true; };
export const nameOf = (k) => FID[k]?.name || THINGS[k][0];
export const count = (k, n) => (FID[k] ? `${n} 條${FID[k].name}` : `${n} ${THINGS[k][1]}${THINGS[k][0]}`);
export const where = (k) => (FID[k] ? `去橋邊釣魚${{ n: '，晚上才會出現', d: '，白天才會出現', w: '，換成冬天或下雪才會出現', r: '，下雨才會出現' }[FID[k].when] || ''}` : THINGS[k][2]);
const near = (k) => !THINGS[k]?.[3] || REGIONS.some((r) => r.id === THINGS[k][3] && r.up >= 1);

/* 島民一個接一個的請求：[要什麼, 幾個, 他怎麼說, 收到以後說什麼]；要什麼寫 game 就是陪他玩到過關 */
export const ASK = {
  home: [['apple', 2, '送信送到一半肚子餓了。你有兩顆蘋果嗎？', '喀滋。活過來了。'], ['game', 1, '圓圓說牠比我快。你去跟牠比一場，幫我出口氣。', '哈，牠的臉！謝啦。'], ['acorn', 3, '我想在信箱旁邊種樹，缺三顆橡果。', '等它長大，信箱就有陰影了。'], ['bottle', 1, '聽說有人把信丟進海裡。釣得到的話，那是我的業務範圍。', '字都糊了，可是我會想辦法送到的。'], ['flower', 3, '有封信沒有地址，只寫「給愛花的人」。幫我配三朵花吧。', '我知道該送給誰了。先不告訴你。']],
  forest: [['cone', 3, '我那棵樹今年沒結松果。幫我找三顆，好不好？', '就是這個味道！'], ['game', 1, '贏我一次橡果遊戲，我就承認你眼睛好。', '好啦，你眼睛好。'], ['maple', 3, '窩裡缺軟的東西，楓葉最好了，三片。', '晚上睡覺會沙沙響，我喜歡。'], ['sardine', 2, '別笑，我一直想知道魚是什麼味道。沙丁魚，兩條。', '嗯……鹹的。我還是吃橡果好了。'], ['acorn', 5, '冬天快到了，我又忘記埋在哪。五顆橡果，拜託。', '這次我畫了地圖。你看，畫得不錯吧？']],
  beach: [['shell', 3, '我在排一條貝殼小路，還差三個。', '你站遠一點看，像不像在發光？'], ['mackerel', 1, '好久沒吃到鯖魚了，我最近懶得游。', '你對我真好。真的。'], ['game', 1, '幫我疊一座高的沙堡，我想躺在它的影子裡。', '這個影子剛剛好，我可以睡到傍晚。'], ['coconut', 2, '椰子掉下來的地方我都搆不到，兩顆就好。', '咕嘟咕嘟。你要不要也喝一口？'], ['pearl', 1, '小時候我丟過一顆珍珠，在很深的地方。你看得到的話……', '不是同一顆，可是比那顆還漂亮。']],
  high: [['starleaf', 2, '有種藍色的葉子晚上會亮，我想拿來當書燈。兩片。', '這下可以看到天亮了。'], ['lantern', 1, '晚上海裡有一種提燈的魚，我只在書上看過。', '原來牠的燈是暖的，書上沒寫。'], ['game', 1, '石頭的歌我總是記不完，你唱完一次給我聽。', '五個音以上，我這輩子第一次聽到。'], ['cone', 4, '夜裡風大，我想用松果把窗縫塞起來。四顆。', '安靜多了。連自己的心跳都聽得到。'], ['pearl', 1, '滿月我看過很多次了，想要一顆小的，放在手上看。', '我會把它放在最高的那塊石頭上。']],
  bloom: [['petal', 5, '書籤還差五片花瓣，要完整的喔。', '你撿的每一片都好漂亮。'], ['ginkgo', 2, '這裡只有粉紅色，我想在書裡夾一點金黃。銀杏葉兩片。', '翻到這頁就會想到你。'], ['game', 1, '起風的時候幫我接花瓣，我一個人跑不過來。', '手裡全是花，好像做夢。'], ['angel', 1, '錦鯉說海裡有一種叫神仙魚的，我想介紹牠們認識。', '牠們一直繞圈圈，應該是談得來。'], ['pearl', 2, '我想做一副耳環，送給媽媽。珍珠要兩顆。', '她收到一定會哭，我先跟你說謝謝。']],
  dande: [['flower', 2, '風把我的花圈吹走了。兩朵花就能補起來。', '這次我綁緊一點。'], ['game', 1, '你抓蒲公英飛一趟，回來告訴我上面看得到什麼。', '原來風車從上面看是小小的啊。'], ['petal', 4, '我在塞枕頭，想要有香味的。櫻花瓣四片。', '你聞聞看，躺下去就想睡。'], ['flying', 1, '有一種魚會飛？你別騙我，帶一條來看看。', '真的有翅膀！世界好大喔。'], ['ginkgo', 3, '我想做一把小扇子搧風，要三片銀杏葉。', '夏天就靠它了。毛太多真的很熱。']],
  crescent: [['shell', 4, '有幾隻寄居蟹長大了，舊殼住不下。四個貝殼。', '牠們排隊換房子，你看，好有禮貌。'], ['game', 1, '小海龜今天要孵出來，我一個來不及，幫我帶牠們下海。', '等牠們長大，會記得這片沙灘的。'], ['seastar', 2, '退潮的時候，海星會排成一個圈。我想再看一次。', '嗯，就是這樣。我年輕的時候也看過。'], ['jelly', 1, '晚上的水母像月亮掉進海裡。帶一隻來，我們一起看。', '看完我就放牠回去了，你不介意吧？'], ['coconut', 3, '火堆旁邊來的人越來越多，椰子不夠分了。三顆。', '坐吧，留了一顆給你。']],
  maple: [['maple', 5, '我要做一件新外套，需要五片最紅的葉子。', '怎麼樣，帥不帥？'], ['game', 1, '陪我打一次鼓，我想聽兩個人的拍子。', '你走了以後溪水還在打拍子。'], ['salmon', 1, '秋天溪裡本來有鮭魚。不知道牠們去哪了。', '牠看起來累壞了，我帶牠去上游。'], ['ginkgo', 3, '紅色配金色最好看，幫我找三片銀杏葉。', '外套的領子有了！'], ['cone', 3, '鼓棒的頭磨壞了，用松果包一包剛好。三顆。', '聽，聲音變暖了。']],
  spruce: [['sardine', 3, '早餐！沙丁魚三條！', '你是我認識最好的人！'], ['game', 1, '雪人今天特別囂張，幫我教訓它們。', '它們安靜了，大概十分鐘吧。'], ['apple', 3, '木屋裡在煮熱蘋果，還差三顆。', '杯子給你，小心燙。'], ['squid', 1, '我跟自己打賭能吃完一整隻小花枝。', '……我輸了。剩下的可以明天吃嗎？'], ['snowfin', 1, '有一種魚身上有雪花，冬天才看得到，我找了三年。', '找到了……你怎麼做到的？']],
  atoll: [['pearl', 1, '珍珠會照出人的心情。可以借我一顆嗎？', '你看，是粉紅色的。你今天很開心。'], ['horse', 1, '海馬游很慢，都沒有人等牠。帶牠來跟我住。', '我們兩個都很慢，剛剛好。'], ['game', 1, '我想看石頭在水上跳很遠很遠，你丟給我看好不好？', '哇……水上那一排小燈，我今天要看到睡著。'], ['starleaf', 4, '我想在水底掛一圈小燈，藍星葉要四片。', '晚上來找我，水底會有路。'], ['petal', 3, '我沒看過會掉下來的花。三片就好。', '好輕喔。它們在水上不會沉。']],
};
/* 感情越好，能一起做的事越多 */
export const LEVELS = [['five', '擊掌'], ['dance', '一起跳舞'], ['hug', '抱一下'], ['walk', '一起走走'], ['gift', '收他今天的小禮物']];
export const GIFT = { home: 'flower', forest: 'cone', beach: 'coconut', high: 'acorn', bloom: 'petal', dande: 'flower', crescent: 'shell', maple: 'maple', spruce: 'cone', atoll: 'starleaf', laven: 'honey', ember: 'acorn', bamboo: 'bleaf', marsh: 'catkin' };
const pal = (id) => ((st.S.pals ||= {})[id] ||= { n: 0 });
export const level = (id) => st.S.pals?.[id]?.n || 0;
export const wish = (id) => ASK[id][level(id)] || null;
export const ready = (id) => { const q = wish(id); return !!q && (q[0] === 'game' ? !!st.S.pals?.[id]?.g : have(q[0]) >= q[1]); };
export const fulfil = (id) => { const q = wish(id); if (!ready(id) || (q[0] !== 'game' && !take(q[0], q[1]))) return null; const p = pal(id); p.n++; p.g = false; save(); return q; };
/* 小遊戲過關：如果正好是他拜託的事，就記下來 */
export const won = (id) => { if (wish(id)?.[0] === 'game') { pal(id).g = true; save(); return true; } return false; };

/* 圓圓和鄰居：每天想要一樣東西，給了才會更要好 */
const DAY = { bear: ['clown', 'maple', 'petal', 'seastar', 'coconut', 'flower', 'pearl'], mina: ['flower', 'petal', 'ginkgo', 'seastar'], jay: ['shell', 'mackerel', 'coconut', 'pearl'], tina: ['apple', 'maple', 'clown', 'starleaf'] };
export function today(id, fall = 'apple') { const L = (DAY[id] || [fall]).filter(near), h = [...dayKey() + id].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7); return L[h % L.length] || fall; }
export const asked = (id) => st.S.used['want' + id] !== dayKey();
export const give = (id, k) => { if (!asked(id) || !take(k)) return false; st.S.used['want' + id] = dayKey(); save(); return true; };
/* 誰正在找這個東西（只說已經認識的） */
export const seeker = (k, names) => { for (const id in ASK) if (st.S.used['met' + id] && wish(id)?.[0] === k) return names[id]; return null; };
