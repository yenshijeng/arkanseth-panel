// 經濟自動模擬：只有城內經濟（沒有資源點、沒有戰利品），看建城節奏
// 用法：node tools/sim/econ_sim.js [週數=52] [策略=greedy|army]
const { loadCore } = require('../load');
const { power } = require('../budget');
const { core: C, data: DATA } = loadCore();
// 覆寫規則做試算：OV='{"income":{"goldPerMain":400}}' node ...
function merge(a,b){for(const k in b){if(b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k])){a[k]=a[k]||{};merge(a[k],b[k]);}else a[k]=b[k];}}
if (process.env.OV) merge(DATA.rules, JSON.parse(process.env.OV));
const MAP = !!process.env.MAP;
const WEEKS = +process.argv[2] || 52, MODE = process.argv[3] || 'greedy';

function tryBuild(s) {
  for (let i = 0; i < DATA.rules.buildSlots; i++) tryBuild1(s);
}
function tryBuild1(s) {
  if (s.town.queue.length >= DATA.rules.buildSlots) return;
  const T = s.town;
  // 1) 只在主要目標缺某種資源時，才升對應的資源建築
  { let nx = 0; for (let t = 1; t <= 7; t++) if (!T.dwell[t].built) { nx = t; break; }
    const g = nx && C.buildInfo(s, 'dwell', nx).reqOk ? C.buildInfo(s, 'dwell', nx) : C.buildInfo(s, 'main');
    const map = { wood: 'lumber', ore: 'mine', rare: 'refine' };
    for (const k of ['wood', 'ore', 'rare']) {
      if (((g.cost || {})[k] || 0) > s.res[k] && T[map[k]] < Math.min(T.main, 10)) { const b = C.buildInfo(s, map[k]); if (b.ok) { C.startBuild(s, map[k]); return; } }
    }
  }
  // 2) 主要目標：下一棟兵種建築，門檻不到就升主城
  let next = 0; for (let t = 1; t <= 7; t++) if (!T.dwell[t].built) { next = t; break; }
  let goal = ['main'];
  if (next && C.buildInfo(s, 'dwell', next).reqOk) goal = ['dwell', next];
  let b = C.buildInfo(s, goal[0], goal[1]);
  if (!b.ok && b.reqOk && b.lack.length) {
    // 用多的金幣換缺的木材、礦石
    for (const k of ['wood', 'ore']) {
      const need = (b.cost[k] || 0) - s.res[k];
      if (need > 0) { const give = Math.ceil(need * (k === 'ore' ? 5 : 2.5)); if (s.res.gold - give >= (b.cost.gold || 0)) C.trade(s, 'gold', k, give); }
    }
    b = C.buildInfo(s, goal[0], goal[1]);
  }
  if (b.ok) { C.startBuild(s, goal[0], goal[1]); return; }
  // 3) 主要目標蓋不起時，工地別閒著：蓋得起的資源建築（依缺口比例排序）
  { const map = { wood: 'lumber', ore: 'mine', rare: 'refine' };
    const ks = ['wood', 'ore', 'rare'].sort((x, y) => ((b.cost[y] || 0) / (s.res[y] + 1)) - ((b.cost[x] || 0) / (s.res[x] + 1)));
    for (const k of ks) if (T[map[k]] < Math.min(T.main, 10)) { const bb = C.buildInfo(s, map[k]); if (bb.ok && (s.res.gold - (bb.cost.gold || 0)) >= 0) { C.startBuild(s, map[k]); return; } }
  }
  // 3) 主要目標蓋不起時，蓋得起的擴建與特殊建築
  if (MODE === 'army') for (let t = 7; t >= 1; t--) if (T.dwell[t].built && !T.dwell[t].ext && C.buildInfo(s, 'ext', t).ok) { C.startBuild(s, 'ext', t); return; }
}
// 招募時保留下一個主要目標要用的金幣（玩家也會這樣）
function reserveGold(s) {
  const T = s.town; let next = 0; for (let t = 1; t <= 7; t++) if (!T.dwell[t].built) { next = t; break; }
  if (!next) return 0;
  const b = C.buildInfo(s, next && C.buildInfo(s, 'dwell', next).reqOk ? 'dwell' : 'main', next);
  return Math.floor(((b.cost && b.cost.gold) || 0) * RESERVE);
}
const RESERVE = process.env.RESERVE ? +process.env.RESERVE : 1;
function recruitAll(s) {
  const keep = reserveGold(s);
  for (let t = 7; t >= 1; t--) {
    const up = s.town.dwell[t].ext; let n = C.maxRecruit(s, t, up);
    const p = C.priceOf(t, up).gold; n = Math.min(n, Math.floor(Math.max(0, s.res.gold - keep) / p));
    if (n > 0) C.recruit(s, t, up, n);
  }
}
function armyPower(s) { return Math.round(s.army.reduce((a, x) => a + power(C.unitById(s, x.u)) * x.n, 0)); }

const s = C.newGame({ faction: 'heaven', heroName: 'bot', aptitude: '均衡發展', townName: 'sim' });
const firstBuilt = {}, rows = [];
for (let d = 1; d <= WEEKS * 7; d++) {
  tryBuild(s);
  if (!process.env.NORECRUIT && (MODE === 'army' || d > 7 * 2)) recruitAll(s);
  // MAP=1：照中央平原地圖的預定週數佔領據點（第1週伐木場、礦坑；第2週東坡金礦；第4週聖銀精煉點；第7週舊王道金礦）
  if (MAP && s.day % 7 === 0) { const w = s.day / 7, mi = DATA.map.mineIncome; if (w >= 1) { s.res.wood += mi.wood; s.res.ore += mi.ore; } if (w >= 2) s.res.gold += mi.gold; if (w >= 4) s.res.rare += mi.rare; if (w >= 7) s.res.gold += mi.gold; }
  C.endDay(s);
  for (let t = 1; t <= 7; t++) if (s.town.dwell[t].built && !firstBuilt[t]) firstBuilt[t] = s.day - 1;
  if (process.env.TRACE && d <= +process.env.TRACE) console.log(d, 'Lv'+s.town.main, 'q:'+s.town.queue.map(q=>q.name+'/'+q.left).join(','), JSON.stringify(s.res), 'L'+s.town.lumber+'M'+s.town.mine+'R'+s.town.refine);
  const bad = C.check(s); if (bad.length) { console.error('不變量錯誤', d, bad); process.exit(1); }
  if ((s.day - 1) % 28 === 0) rows.push(`第${(s.day - 1) / 7}週  主城Lv${s.town.main}  木${s.town.lumber}礦${s.town.mine}精${s.town.refine}  金${s.res.gold} 木${s.res.wood} 礦${s.res.ore} 銀${s.res.rare}  軍力${armyPower(s)}  部隊:${s.army.map(a => C.unitById(s, a.u).name + a.n).join(' ')}`);
}
console.log(`策略 ${MODE}，${WEEKS} 週`);
rows.forEach(r => console.log(r));
console.log('兵種建築建成日：' + Object.entries(firstBuilt).map(([t, d]) => `${t}階 第${d}天(第${Math.ceil(d / 7)}週)`).join('、'));
