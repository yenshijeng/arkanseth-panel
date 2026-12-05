// M13 學者共和測試：機械部隊（無士氣、不中毒、不受心智法術）、工程師修理、緊急修復、全軍超載、中央齒輪塔、東北工業城邦地圖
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
const mk = (a, d, o = {}) => B.create(Object.assign({ attacker: { name: 'A', stacks: a.map(([id, k, mo]) => ({ def: U(id), n: k, morale: mo })), hero: o.hero || null }, defender: { name: 'D', stacks: d.map(([id, k]) => ({ def: U(id), n: k })) }, seed: 7, obstacles: 0 }, o));
const game = (f = 'scholar') => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 5 });
const hero = sp => ({ atk: 0, def: 0, pow: 4, know: 4, mana: 99, spells: sp.map(SP) });
const lost = e => e.n0 * e.hp - ((e.n - 1) * e.hp + e.top);
const adj = (b, u, e) => { u.pos = { c: 4, r: 4 }; e.pos = { c: 5, r: 4 }; };

t('學者共和開局：東北工業城邦、機械傀儡兵 20、齒輪核心、氣壓衝擊', () => {
  const s = game();
  assert.strictEqual(C.data().map.id, 'works'); assert.strictEqual(W.node('capital').name, '齒輪之都');
  assert.deepStrictEqual(s.army, [{ u: 'g1', n: 20 }]); assert.strictEqual(C.resName(s, 'rare'), '齒輪核心');
  assert.deepStrictEqual(s.hero.spells, ['air_blast']);
  assert.match(A.snapshot(s), /東北工業城邦・你的領地/);
});
t('機械部隊不受士氣影響；活物照常', () => {
  const b = mk([['g1', 10, 3], ['g2', 10, 3]], [['n_bandit', 5]]);
  assert.strictEqual(b.units[0].morale, 0); assert.strictEqual(b.units[1].morale, 3);
  const b2 = mk([['g1', 10, -3]], [['n_bandit', 5]]); assert.strictEqual(b2.units[0].morale, 0);
});
t('機械部隊不會中毒（石像鬼也是機械）', () => {
  const b = mk([['l1u', 20]], [['g1', 50]]); const [me, g] = b.units; adj(b, me, g);
  b.active = me.id; B.act(b, { type: 'attack', target: g.id }); assert.ok(lost(g) > 0); assert.strictEqual(g.psnLeft, 0);
  const b2 = mk([['l1u', 20]], [['n_garg', 20]]); const [m2, ga] = b2.units; adj(b2, m2, ga);
  b2.active = m2.id; B.act(b2, { type: 'attack', target: ga.id }); assert.strictEqual(ga.psnLeft, 0);
});
t('機械部隊不受致盲', () => {
  const b = mk([['k1', 1]], [['g1', 20]], { hero: hero(['blind']) }); const [me, g] = b.units;
  b.active = me.id; B.act(b, { type: 'cast', spell: 'blind', target: g.id }); assert.ok(!g.stun);
});
t('工程師：每回合開始修理受損最重的機械部隊，可讓損毀的重新站起', () => {
  const b = mk([['g3', 10], ['g1', 20], ['g6', 2]], [['n_bandit', 5]]); const [eng, g1, g6] = b.units;
  g1.n = 15; g1.top = 10; // 少 50 生命
  g6.top = g6.hp - 15;    // 少 15 生命
  while (b.round < 2) B.act(b, { type: 'defend' });
  // 10 名工程師 × 3 = 30，修傀儡
  assert.strictEqual(lost(g1), 20); assert.strictEqual(g1.n, 18); assert.strictEqual(lost(g6), 15);
  assert.ok(b.log.some(l => /工程師 修理 機械傀儡兵/.test(l)));
});
t('工程師不修活物；沒有受損的機械就不動作', () => {
  const b = mk([['g3', 10], ['g2', 20]], [['n_bandit', 5]]); const [eng, cb] = b.units;
  cb.n = 10; while (b.round < 2) B.act(b, { type: 'defend' });
  assert.strictEqual(cb.n, 10); assert.ok(!b.log.some(l => /修理/.test(l)));
});
t('緊急修復：魔力×18＋30，只能用在機械部隊', () => {
  const b = mk([['g1', 30], ['g2', 30]], [['n_bandit', 5]], { hero: hero(['repair']) }); const [g, cb] = b.units;
  g.n = 10; g.top = 10; cb.n = 10;
  b.active = g.id; const r = B.act(b, { type: 'cast', spell: 'repair', target: cb.id }); assert.ok(!r.ok);
  B.act(b, { type: 'cast', spell: 'repair', target: g.id });
  assert.strictEqual(lost(g), 200 - 102); assert.strictEqual(g.n, 21);
});
t('全軍超載：我方全體速度 +（1＋魔力÷4），一場只能一次', () => {
  const b = mk([['g1', 10], ['g2', 10]], [['n_bandit', 5]], { hero: hero(['overdrive']) }); const [g, cb] = b.units;
  const s0 = [g.spd, cb.spd], e0 = b.units[2].spd;
  b.active = g.id; B.act(b, { type: 'cast', spell: 'overdrive', target: 'all' });
  assert.deepStrictEqual([g.spd, cb.spd], [s0[0] + 2, s0[1] + 2]); assert.strictEqual(b.units[2].spd, e0);
  b.cast[0] = false; const r = B.act(b, { type: 'cast', spell: 'overdrive', target: 'all' }); assert.ok(!r.ok);
  const hb = mk([['g1', 1]], [['n_bandit', 5]], { hero: Object.assign(hero(['overdrive']), { pow: 40 }) });
  hb.active = hb.units[0].id; B.act(hb, { type: 'cast', spell: 'overdrive', target: 'all' }); assert.strictEqual(hb.units[0].spd, U('g1').spd + 4);
});
t('電腦第一回合會用全軍超載', () => {
  const b = mk([['g1', 30], ['g2', 30]], [['n_bandit', 30]], { hero: hero(['overdrive']) }); b.active = b.units[0].id;
  const a = B.ai(b); assert.strictEqual(a.spell, 'overdrive');
});
t('中央齒輪塔：機械部隊招募與升級金幣 −20%，活物不變', () => {
  const s = game(); const g0 = C.priceFor(s, 1, false).gold, c0 = C.priceFor(s, 2, false).gold;
  s.town.special = true;
  assert.strictEqual(C.priceFor(s, 1, false).gold, Math.round(g0 * 0.8)); assert.strictEqual(C.priceFor(s, 2, false).gold, c0);
  assert.strictEqual(C.priceFor(s, 7, true).gold, Math.round(C.priceFor(game(), 7, true).gold * 0.8));
  const h = game('heaven'); h.town.special = true; assert.strictEqual(C.priceFor(h, 1, false).gold, C.priceFor(game('heaven'), 1, false).gold);
});
t('初代工坊遺址給初代核心・原型機（魔力 +2、全軍速度 +1）', () => {
  const s = game(); assert.deepStrictEqual(W.node('ruin').reward.items, ['legend_proto_core']);
  s.hero.equip.offhand = 'legend_proto_core'; const e = C.eff(s); assert.strictEqual(e.pow, 2); assert.strictEqual(e.speed, 1);
});
t('兵種標籤：傀儡、砲塔、巨像、守護者是機械；弩手、工程師、飛艇是活物', () => {
  const tags = D.factions.scholar.units.map(u => u.id + ':' + u.tags[0]).join(',');
  assert.strictEqual(tags, 'g1:construct,g1u:construct,g2:living,g2u:living,g3:living,g3u:living,g4:living,g4u:living,g5:construct,g5u:construct,g6:construct,g6u:construct,g7:construct,g7u:construct');
});
console.log('scholar_test：' + n + ' 項通過');
