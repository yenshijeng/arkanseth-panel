// M3 測試：地圖路徑、行軍、據點佔領、巢穴重生、遺跡、商店、裝備、技能、消耗品
global.ARK = {};
const assert = require('assert');
const { loadCore } = require('../tools/load');
const { core: C } = loadCore();
const W = ARK.world, B = ARK.battle;
let n = 0; const t = (name, fn) => { fn(); n++; };
const mk = () => { const s = C.newGame({ faction: 'heaven', heroName: 't', aptitude: '均衡發展', seed: 5 }); s.army = [{ u: 'h1', n: 200 }, { u: 'h2', n: 80 }, { u: 'h3', n: 40 }]; return s; };
const win = s => { // 強制打贏目前的戰鬥
  s.battle.units.filter(u => u.side === 1).forEach(u => { u.n = 0; });
  s.battle.over = { winner: 0, reason: 'wipe' }; return C.finishBattle(s);
};

t('開局在領地；路徑天數照地圖', () => {
  const s = mk(); assert.strictEqual(s.map.at, 'home');
  assert.strictEqual(W.path(s, 'home', 'capital').days, 2);
  assert.strictEqual(W.path(s, 'home', 'port').days, 5);
});
t('後勤調度：每段 −1 日（最少 1）', () => {
  const s = mk(); s.hero.skills = ['sk_logistics'];
  assert.strictEqual(W.path(s, 'home', 'port').days, 4);
});
t('行軍會過日子；路上有守軍的據點會停下', () => {
  const s = mk(); const r = W.travel(s, 'silver');
  assert.ok(r.ok); assert.strictEqual(r.at, 'den1'); assert.ok(r.blocked); assert.strictEqual(s.day, 3);
});
t('不在領地不能招募', () => {
  const s = mk(); s.avail[1] = 10; W.travel(s, 'saw');
  assert.strictEqual(C.recruit(s, 1, false, 5).ok, false);
  assert.strictEqual(C.maxRecruit(s, 1, false), 0);
});
t('打贏礦點就佔領，週結算多收產出', () => {
  const s = mk(); W.travel(s, 'gold1'); assert.ok(W.fightNode(s).ok); win(s);
  assert.ok(s.map.nodes.gold1.owned);
  assert.strictEqual(C.mineIncome(s).gold, 500);
  const g = s.res.gold; while (s.day % 7 !== 0) C.endDay(s); C.endDay(s);
  assert.ok(s.res.gold - g >= 500 + 2500 + 500);
});
t('巢穴：清空後下週重生，數量隨週數變多', () => {
  const s = mk(); W.travel(s, 'den1'); W.fightNode(s); win(s);
  assert.ok(s.map.nodes.den1.cleared); assert.ok(!W.guarded(s, 'den1'));
  s.day = 7 * 8; C.endDay(s); // 進入第 9 週
  assert.ok(W.guarded(s, 'den1'));
  assert.ok(s.map.nodes.den1.guard[0].n > 14);
});
t('遺跡：拿到傳說裂罅盾＋史詩＋金幣，只能拿一次', () => {
  const s = mk(); s.map.at = 'ruin'; W.fightNode(s); const r = win(s);
  assert.ok(s.hero.bag.includes('legend_rift_shield'));
  assert.ok(r.events.some(e => e.type === 'ruin.clear'));
  assert.strictEqual(W.fightNode(s).ok, false);
});
t('商店：三界埠買普通裝備、買稀有資源；領地只賣回城卷軸', () => {
  const s = mk(); s.res.gold = 10000;
  assert.strictEqual(W.buy(s, 'c_sword').ok, false); // 領地沒賣
  assert.ok(W.buy(s, 's_return').ok);
  s.map.at = 'port';
  assert.ok(W.buy(s, 'c_sword').ok); assert.strictEqual(W.buy(s, 'c_sword').ok, false); // 同一件不重複
  assert.ok(W.buyRare(s, 10).ok); assert.strictEqual(s.res.rare, 60);
  assert.strictEqual(W.sell(s, 'c_sword').gold, 200);
});
t('裝備：加屬性、影響戰鬥英雄；飾品兩格', () => {
  const s = mk(); s.hero.bag = ['r_longsword', 'r_boots', 'c_ring'];
  W.equip(s, 'r_longsword'); W.equip(s, 'r_boots'); W.equip(s, 'c_ring');
  assert.strictEqual(C.attr(s, 'atk'), s.hero.atk + 2);
  assert.ok(s.hero.equip.acc1 && s.hero.equip.acc2);
  const h = C.heroForBattle(s); assert.strictEqual(h.atk, s.hero.atk + 2);
  const b = C.startBattle(s, C.makeEncounter(s, 'weak', 1));
  assert.strictEqual(b.units.find(u => u.uid === 'h1').spd, 5); // 行軍靴 +1
  assert.ok(C.maxManaOf(s) > C.maxMana(s.hero));
});
t('技能：要技能點、學了不能重複；招募折扣與節約施法生效', () => {
  const s = mk(); assert.strictEqual(C.learnSkill(s, 'sk_discount').ok, false);
  s.hero.skillPts = 2; assert.ok(C.learnSkill(s, 'sk_discount').ok); assert.strictEqual(C.learnSkill(s, 'sk_discount').ok, false);
  assert.strictEqual(C.priceFor(s, 7, false).gold, 510);
  assert.ok(C.learnSkill(s, 'sk_thrift').ok);
  assert.strictEqual(C.heroForBattle(s).spells[0].cost, 8);
});
t('戰地急救：打贏後救回陣亡的 15%', () => {
  const s = mk(); s.hero.skills = ['sk_firstaid'];
  C.startBattle(s, C.makeEncounter(s, 'normal', 2));
  const me = s.battle.units.find(u => u.side === 0 && u.uid === 'h1'); me.n -= 40;
  const r = win(s);
  assert.strictEqual(s.army.find(a => a.u === 'h1').n, 160 + 6);
  assert.ok(r.events.some(e => e.type === 'firstaid'));
});
t('消耗品：回城卷軸補滿法力；定向傳送只能去過的地方；逃脫符 +40%', () => {
  const s = mk(); s.hero.cons = { s_return: 1, s_teleport: 1, s_escape: 1 };
  W.travel(s, 'saw'); s.hero.mana = 0;
  assert.ok(W.useItem(s, 's_return').ok); assert.strictEqual(s.map.at, 'home'); assert.strictEqual(s.hero.mana, C.maxManaOf(s));
  assert.strictEqual(W.useItem(s, 's_teleport', 'port').ok, false);
  assert.ok(W.useItem(s, 's_teleport', 'saw').ok);
  assert.strictEqual(W.useItem(s, 's_escape').ok, false);
  C.startBattle(s, C.makeEncounter(s, 'weak', 3));
  assert.ok(W.useItem(s, 's_escape').ok); assert.ok(Math.abs(s.battle.fleeBase - 0.9) < 1e-9);
});
t('撤退或全滅後英雄回到領地', () => {
  const s = mk(); W.travel(s, 'saw'); W.fightNode(s);
  s.battle.over = { winner: 1, reason: 'fled', fled: true }; C.finishBattle(s);
  assert.strictEqual(s.map.at, 'home'); assert.strictEqual(s.army.length, 0);
});
t('沒有部隊不能出城', () => { const s = mk(); s.army = []; assert.strictEqual(W.travel(s, 'saw').ok, false); });
console.log('world_test：' + n + ' 項通過');
