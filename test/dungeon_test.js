// M10 地下城測試：暗處伏擊、致盲術、暗影箭／毒霧術、蛛網議事廳、巨蛛纏網、深淵黑龍魔法免疫、地底深層地圖
global.ARK = {};
const assert = require('assert');
const B = require('../src/battle');
const { loadCore } = require('../tools/load');
const { core: C, data: D } = loadCore();
const W = ARK.world, A = ARK.ai;
const ALL = [].concat(...Object.values(D.factions).map(f => f.units), D.neutrals.units);
const U = id => ALL.find(x => x.id === id);
const SP = id => D.spells.spells.find(s => s.id === id);
let n = 0; const t = (name, fn) => { fn(); n++; };
const mk = (a, d, o = {}) => B.create(Object.assign({ attacker: { name: 'A', stacks: a.map(([id, k]) => ({ def: U(id), n: k })), hero: o.hero || null }, defender: { name: 'D', stacks: d.map(([id, k]) => ({ def: U(id), n: k })) }, seed: 7, obstacles: 0 }, o));
const game = (f = 'dungeon') => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 5 });
const hero = sp => ({ atk: 0, def: 0, pow: 4, know: 4, mana: 99, spells: sp.map(SP) });
const lost = e => e.n0 * e.hp - ((e.n - 1) * e.hp + e.top);

t('地下城開局：地底深層、地底潛行者 20、暗影絲、暗影箭', () => {
  const s = game();
  assert.strictEqual(C.data().map.id, 'deep'); assert.strictEqual(W.node('capital').name, '淵默都城');
  assert.deepStrictEqual(s.army, [{ u: 'k1', n: 20 }]); assert.strictEqual(C.resName(s, 'rare'), '暗影絲');
  assert.deepStrictEqual(s.hero.spells, ['shadow_bolt']);
  assert.match(A.snapshot(s), /地底深層・你的領地/);
});
t('暗處伏擊：第一回合傷害 ×1.25，第二回合起恢復；反擊不算', () => {
  const b = mk([['k1', 10]], [['n_bandit', 50]]); const [k, e] = b.units;
  const d1 = B.calcDamage(b, k, e, { avg: true }); b.round = 2; const d2 = B.calcDamage(b, k, e, { avg: true });
  assert.strictEqual(d1, Math.round(d2 * 1.25)); b.round = 1; assert.strictEqual(B.calcDamage(b, k, e, { avg: true, retal: true }), d2);
  const b2 = mk([['n_bandit', 10]], [['k1', 10]]); const [x, y] = b2.units; const r1 = B.calcDamage(b2, x, y, { avg: true }); b2.round = 2; assert.strictEqual(B.calcDamage(b2, x, y, { avg: true }), r1);
});
t('致盲術：目標下次輪到時無法行動；亡靈、森林、矮人不受影響', () => {
  const b = mk([['k1', 1]], [['n_wolf', 10], ['d1', 10], ['s1', 10], ['w1', 10]], { hero: hero(['blind']) });
  const [me, w, sk, el, dw] = b.units;
  b.active = me.id; assert.ok(B.act(b, { type: 'cast', spell: 'blind', target: w.id }).ok); assert.ok(w.stun);
  [sk, el, dw].forEach(e => { b.cast[0] = false; b.active = me.id; B.act(b, { type: 'cast', spell: 'blind', target: e.id }); assert.ok(!e.stun, e.name); });
});
t('電腦會對大隊敵軍放致盲術，不會對亡靈放', () => {
  const b = mk([['k1', 5]], [['n_ogre', 20]], { hero: hero(['blind']) }); b.active = b.units[0].id;
  const a = B.ai(b); assert.strictEqual(a.type, 'cast'); assert.strictEqual(a.spell, 'blind');
  const b2 = mk([['k1', 5]], [['d5', 20]], { hero: hero(['blind']) }); b2.active = b2.units[0].id;
  const a2 = B.ai(b2); assert.ok(!(a2.type === 'cast' && a2.spell === 'blind'));
});
t('毒霧術：目標和旁邊的敵人都受傷', () => {
  const b = mk([['k1', 1]], [['n_bandit', 99], ['n_bandit', 99], ['n_bandit', 99]], { hero: hero(['venom_cloud']) });
  const [me, e1, e2, e3] = b.units; e1.pos = { c: 6, r: 4 }; e2.pos = { c: 7, r: 4 }; e3.pos = { c: 10, r: 0 };
  b.active = me.id; B.act(b, { type: 'cast', spell: 'venom_cloud', target: e1.id });
  assert.strictEqual(lost(e1), 60); assert.strictEqual(lost(e2), 60); assert.strictEqual(lost(e3), 0);
});
t('深淵黑龍完全免疫法術傷害', () => {
  const b = mk([['k1', 1]], [['k7u', 2]], { hero: hero(['shadow_bolt']) }); const [me, dr] = b.units;
  b.active = me.id; B.act(b, { type: 'cast', spell: 'shadow_bolt', target: dr.id }); assert.strictEqual(lost(dr), 0);
  assert.ok(b.log.some(l => /免疫/.test(l)));
});
t('巨穴蜘蛛會纏住敵人', () => {
  const b = mk([['k3', 10]], [['n_wolf', 80]]); const [sp, w] = b.units;
  sp.pos = { c: 5, r: 4 }; w.pos = { c: 6, r: 4 }; b.active = sp.id;
  B.act(b, { type: 'attack', target: w.id, from: { c: 5, r: 4 } }); assert.ok(w.rooted);
});
t('蛛網議事廳：每週新兵名額 +20%', () => {
  const s = game(); s.town.dwell[1].built = true; s.town.dwell[3].built = true;
  const g1 = C.weeklyGrowth(s, 1), g3 = C.weeklyGrowth(s, 3); s.town.special = true;
  const rc = D.rules.recruit;
  assert.strictEqual(C.weeklyGrowth(s, 1), Math.floor(rc.weekly[0] * 1.2)); assert.strictEqual(C.weeklyGrowth(s, 3), Math.floor(rc.weekly[2] * 1.2));
  assert.ok(C.weeklyGrowth(s, 1) > g1 || rc.weekly[0] < 5);
});
t('蛻殼之間給蛛后之牙（攻擊 +2、魔力 +2、速度 +1）', () => {
  const s = game(); assert.deepStrictEqual(W.node('ruin').reward.items, ['legend_spider_fangs']);
  s.hero.equip.weapon = 'legend_spider_fangs'; const e = C.eff(s); assert.strictEqual(e.atk, 2); assert.strictEqual(e.pow, 2); assert.strictEqual(e.speed, 1);
});
t('地下城部隊都帶 shadow 標籤', () => {
  assert.ok(D.factions.dungeon.units.every(u => u.tags.indexOf('shadow') >= 0));
  assert.ok(D.factions.dungeon.units.every(u => u.tags.indexOf('living') >= 0));
});
console.log('dungeon_test：' + n + ' 項通過');
