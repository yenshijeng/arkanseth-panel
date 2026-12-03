// M8 妖精森林測試：心智堅定、樹根纏繞、回春術、冰霜箭／暴風雪、母樹分蔭園、西部森林地圖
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
const game = (f = 'sylvan') => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 5 });
const hero = sp => ({ atk: 0, def: 0, pow: 4, know: 4, mana: 99, spells: sp.map(SP) });
const lost = e => e.n0 * e.hp - ((e.n - 1) * e.hp + e.top);

t('妖精開局：西部森林、精靈斥候 20、精魄水晶、冰霜箭', () => {
  const s = game();
  assert.strictEqual(C.data().map.id, 'forest'); assert.strictEqual(W.node('capital').name, '翠冠之心');
  assert.deepStrictEqual(s.army, [{ u: 's1', n: 20 }]); assert.strictEqual(C.resName(s, 'rare'), '精魄水晶');
  assert.deepStrictEqual(s.hero.spells, ['frost_bolt']);
  assert.match(A.snapshot(s), /西部森林・你的領地/);
});
t('樹根纏繞：被樹人打中的部隊下次輪到時不能移動，但仍可攻擊旁邊的敵人；之後恢復', () => {
  const b = mk([['s2', 20]], [['n_wolf', 10]]); const [tr, w] = b.units;
  tr.pos = { c: 5, r: 4 }; w.pos = { c: 6, r: 4 }; b.active = tr.id;
  assert.ok(B.act(b, { type: 'attack', target: w.id, from: { c: 5, r: 4 } }).ok);
  assert.ok(w.rooted); assert.ok(b.log.some(l => /樹根纏住/.test(l)));
  assert.deepStrictEqual(Object.keys(B.reachable(b, w)), []);
  assert.ok(B.options(b, w).melee[tr.id], '纏住仍能打旁邊的敵人');
  b.active = w.id; B.act(b, { type: 'defend' }); assert.ok(!w.rooted);
  assert.ok(Object.keys(B.reachable(b, w)).length > 0);
});
t('反擊不會纏住對方', () => {
  const b = mk([['n_wolf', 10]], [['s2', 20]]); const [w, tr] = b.units;
  w.pos = { c: 5, r: 4 }; tr.pos = { c: 6, r: 4 }; b.active = w.id;
  B.act(b, { type: 'attack', target: tr.id, from: { c: 5, r: 4 } }); assert.ok(!w.rooted);
});
t('心智堅定：森林部隊不會被震懾，也不吃暗影詛咒', () => {
  const b = mk([['d5u', 30]], [['s1', 50]]); const [k, e] = b.units; k.abil = Object.assign({}, k.abil, { terror: 1 });
  k.pos = { c: 5, r: 4 }; e.pos = { c: 6, r: 4 }; b.active = k.id;
  B.act(b, { type: 'attack', target: e.id, from: { c: 5, r: 4 } }); assert.ok(!e.stun);
  const b2 = mk([['h1', 1]], [['s1', 10], ['n_bandit', 10]], { hero: hero(['shadow_curse']) }); const [me, s1, bd] = b2.units;
  b2.active = me.id; B.act(b2, { type: 'cast', spell: 'shadow_curse', target: s1.id });
  assert.ok(!s1.atkMod); assert.ok(b2.log.some(l => /心智堅定/.test(l)));
  b2.cast[0] = false; b2.active = me.id; B.act(b2, { type: 'cast', spell: 'shadow_curse', target: bd.id }); assert.ok(bd.atkMod < 0);
});
t('回春術：回復並讓倒下的同伴站起，全滅的救不回來，不是戰後復活', () => {
  const b = mk([['s3', 20], ['s1', 5]], [['n_bandit', 10]], { hero: hero(['regrowth']) }); const [ar, sc] = b.units;
  ar.n = 15; ar.top = 10; sc.n = 0; b.active = ar.id;
  assert.ok(B.act(b, { type: 'cast', spell: 'regrowth', target: ar.id }).ok);
  assert.strictEqual(lost(ar), 5 * 22 + 12 - 68);
  b.cast[0] = false; b.active = ar.id; assert.ok(!B.act(b, { type: 'cast', spell: 'regrowth', target: sc.id }).ok);
  const s = game(); s.hero.spells = ['frost_bolt', 'regrowth', 'blizzard']; assert.strictEqual(C.postSpell(s), null);
});
t('暴風雪：目標和旁邊的敵人都受傷', () => {
  const b = mk([['s1', 1]], [['n_bandit', 99], ['n_bandit', 99], ['n_bandit', 99]], { hero: hero(['blizzard']) });
  const [me, e1, e2, e3] = b.units; e1.pos = { c: 6, r: 4 }; e2.pos = { c: 7, r: 4 }; e3.pos = { c: 10, r: 0 };
  b.active = me.id; B.act(b, { type: 'cast', spell: 'blizzard', target: e1.id });
  assert.strictEqual(lost(e1), 60); assert.strictEqual(lost(e2), 60); assert.strictEqual(lost(e3), 0);
});
t('電腦會用回春術救傷兵', () => {
  const b = mk([['s3', 20]], [['n_bandit', 3]], { hero: hero(['regrowth']) }); b.units[0].n = 12; b.active = b.units[0].id;
  const a = B.ai(b); assert.strictEqual(a.type, 'cast'); assert.strictEqual(a.spell, 'regrowth');
});
t('母樹分蔭園：每週精魄水晶 +30%、法術威力 +10%', () => {
  const s = game(); const r0 = C.weeklyIncome(s).rare, b0 = C.heroForBattle(s).spells[0].base;
  s.town.special = true;
  assert.strictEqual(C.weeklyIncome(s).rare, Math.round(r0 * 1.3)); assert.strictEqual(C.heroForBattle(s).spells[0].base, Math.round(b0 * 1.1 * 10) / 10);
});
t('枯萎之環給翠影踏風靴（速度 +1、防禦 +2、知識 +1）', () => {
  const s = game(); assert.deepStrictEqual(W.node('ruin').reward.items, ['legend_wind_boots']);
  s.hero.equip.acc1 = 'legend_wind_boots'; const e = C.eff(s); assert.strictEqual(e.speed, 1); assert.strictEqual(e.def, 2); assert.strictEqual(e.know, 1);
});
t('樹人與古樹不是活物（亡者號令不會把它們變骷髏）', () => {
  assert.ok(U('s2').tags.indexOf('living') < 0); assert.ok(U('s1').tags.indexOf('living') >= 0);
  assert.ok(D.factions.sylvan.units.every(u => u.tags.indexOf('nature') >= 0));
});
console.log('sylvan_test：' + n + ' 項通過');
