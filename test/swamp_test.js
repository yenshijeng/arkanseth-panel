// M12 沼澤測試：中毒、毒沼之血、毒牙咒／泥沼纏足／瘴氣沼澤、毒沼培育池、南部濕地地圖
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
const mk = (a, d, o = {}) => B.create(Object.assign({ attacker: { name: 'A', stacks: a.map(([id, k, pm]) => ({ def: U(id), n: k, poisonMult: pm })), hero: o.hero || null }, defender: { name: 'D', stacks: d.map(([id, k]) => ({ def: U(id), n: k })) }, seed: 7, obstacles: 0 }, o));
const game = (f = 'swamp') => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 5 });
const hero = sp => ({ atk: 0, def: 0, pow: 4, know: 4, mana: 99, spells: sp.map(SP) });
const lost = e => e.n0 * e.hp - ((e.n - 1) * e.hp + e.top);
const adj = (b, u, e) => { u.pos = { c: 4, r: 4 }; e.pos = { c: 5, r: 4 }; };

t('沼澤開局：南部濕地、蜥蜴人斥候 20、龍鱗、毒牙咒', () => {
  const s = game();
  assert.strictEqual(C.data().map.id, 'marsh'); assert.strictEqual(W.node('capital').name, '鱗澤祭壇');
  assert.deepStrictEqual(s.army, [{ u: 'l1', n: 20 }]); assert.strictEqual(C.resName(s, 'rare'), '龍鱗');
  assert.deepStrictEqual(s.hero.spells, ['venom_fang']);
  assert.match(A.snapshot(s), /南部濕地・你的領地/);
});
t('中毒：打中後之後兩回合開始各受一次毒傷，然後解除', () => {
  // 讓雙方一直防禦，看第 2、3、4 回合開始時的毒傷
  const b2 = mk([['l1u', 20]], [['n_bandit', 99]]); const [m2, e2] = b2.units; adj(b2, m2, e2);
  while (b2.active !== m2.id) B.act(b2, { type: 'defend' });
  B.act(b2, { type: 'attack', target: e2.id }); assert.strictEqual(e2.psnLeft, 2); const p2 = e2.psn, l1 = lost(e2);
  while (b2.round < 2) B.act(b2, { type: 'defend' });
  assert.strictEqual(lost(e2), l1 + p2); assert.strictEqual(e2.psnLeft, 1);
  while (b2.round < 3) B.act(b2, { type: 'defend' });
  assert.strictEqual(lost(e2), l1 + 2 * p2); assert.strictEqual(e2.psnLeft, 0); assert.strictEqual(e2.psn, 0);
  while (b2.round < 4) B.act(b2, { type: 'defend' });
  assert.strictEqual(lost(e2), l1 + 2 * p2);
  assert.ok(b2.log.some(l => /毒發/.test(l)));
});
t('沼澤和亡靈不會中毒；反擊不會下毒', () => {
  const b = mk([['l1u', 20]], [['l1', 50], ['d1', 50]]); const [me, s, d] = b.units;
  me.pos = { c: 4, r: 4 }; s.pos = { c: 5, r: 4 }; d.pos = { c: 9, r: 0 };
  b.active = me.id; B.act(b, { type: 'attack', target: s.id }); assert.strictEqual(s.psnLeft, 0);
  const b2 = mk([['h1', 20]], [['l1u', 50]]); const [h, l] = b2.units; adj(b2, h, l);
  b2.active = h.id; B.act(b2, { type: 'attack', target: l.id }); assert.strictEqual(h.psnLeft, 0);
  const b3 = mk([['l1u', 20]], [['d1', 50]]); const [m3, z] = b3.units; adj(b3, m3, z);
  b3.active = m3.id; B.act(b3, { type: 'attack', target: z.id }); assert.strictEqual(z.psnLeft, 0);
});
t('毒沼之血：沼澤打中毒的敵人傷害 ×1.15，其他陣營沒有', () => {
  const b = mk([['l3', 20], ['h3', 20]], [['n_bandit', 99]]); const [l, h, e] = b.units; b.round = 2;
  const a0 = B.calcDamage(b, l, e, { avg: true }), h0 = B.calcDamage(b, h, e, { avg: true });
  e.psn = 5; e.psnLeft = 2;
  assert.strictEqual(B.calcDamage(b, l, e, { avg: true }), Math.round(a0 * 1.15));
  assert.strictEqual(B.calcDamage(b, h, e, { avg: true }), h0);
});
t('毒沼培育池：部隊的毒傷 +50%', () => {
  const run = pm => { const b = mk([['l5', 5, pm]], [['n_bandit', 99]]); const [me, e] = b.units; adj(b, me, e); b.active = me.id; B.act(b, { type: 'attack', target: e.id }); return { psn: e.psn, hit: lost(e) }; };
  const a = run(0), c = run(0.5); assert.strictEqual(a.hit, c.hit);
  assert.ok(Math.abs(c.psn - a.psn * 1.5) <= 1, a.psn + ' / ' + c.psn);
  const s = game(); assert.strictEqual(C.poisonMult(s), 0); s.town.special = true; assert.strictEqual(C.poisonMult(s), 0.5);
  const h = game('heaven'); h.town.special = true; assert.strictEqual(C.poisonMult(h), 0);
});
t('毒牙咒：魔力×6＋12，之後再中毒一半', () => {
  const b = mk([['l1', 1]], [['n_bandit', 99]], { hero: hero(['venom_fang']) }); const [me, e] = b.units;
  b.active = me.id; B.act(b, { type: 'cast', spell: 'venom_fang', target: e.id });
  assert.strictEqual(lost(e), 36); assert.strictEqual(e.psn, 18); assert.strictEqual(e.psnLeft, 2);
});
t('瘴氣沼澤：目標和旁邊的敵人受傷並中毒；遠處的不受影響', () => {
  const b = mk([['l1', 1]], [['n_bandit', 99], ['n_bandit', 99], ['n_bandit', 99]], { hero: hero(['miasma']) });
  const [me, e1, e2, e3] = b.units; e1.pos = { c: 6, r: 4 }; e2.pos = { c: 7, r: 4 }; e3.pos = { c: 10, r: 0 };
  b.active = me.id; B.act(b, { type: 'cast', spell: 'miasma', target: e1.id });
  assert.strictEqual(lost(e1), 42); assert.strictEqual(lost(e2), 42); assert.strictEqual(lost(e3), 0);
  assert.strictEqual(e1.psn, 21); assert.strictEqual(e2.psnLeft, 2); assert.strictEqual(e3.psnLeft, 0);
});
t('泥沼纏足：目標下次輪到時不能移動，但仍可攻擊旁邊；矮人不受影響', () => {
  const b = mk([['l1', 1]], [['n_bandit', 20], ['w3', 10]], { hero: hero(['mire_grasp']) }); const [me, e, w] = b.units;
  b.active = me.id; B.act(b, { type: 'cast', spell: 'mire_grasp', target: e.id }); assert.ok(e.rooted);
  assert.strictEqual(Object.keys(B.reachable(b, e)).length, 0);
  b.cast[0] = false; b.active = me.id; B.act(b, { type: 'cast', spell: 'mire_grasp', target: w.id }); assert.ok(!w.rooted);
});
t('電腦會用泥沼纏足擋住還沒貼上來的近戰部隊', () => {
  const b = mk([['l1', 20]], [['n_bandit', 30]], { hero: hero(['mire_grasp']) }); b.active = b.units[0].id;
  const a = B.ai(b); assert.strictEqual(a.type, 'cast'); assert.strictEqual(a.spell, 'mire_grasp');
});
t('纏絞巨蟒會纏住目標（訊息寫巨蟒）', () => {
  const b = mk([['l5u', 5]], [['n_bandit', 99]]); const [me, e] = b.units; adj(b, me, e);
  b.active = me.id; B.act(b, { type: 'attack', target: e.id }); assert.ok(e.rooted && e.psnLeft === 2);
  assert.ok(b.log.some(l => /被巨蟒纏住/.test(l)));
});
t('龍神顯聖地給龍神鱗甲（防禦 +3、受到傷害 −5%）', () => {
  const s = game(); assert.deepStrictEqual(W.node('ruin').reward.items, ['legend_dragon_scale']);
  s.hero.equip.body = 'legend_dragon_scale'; const e = C.eff(s); assert.strictEqual(e.def, 3); assert.strictEqual(e.dmgTaken, 0.05);
});
t('沼澤部隊都帶 swamp 標籤、是活物', () => {
  assert.ok(D.factions.swamp.units.every(u => u.tags.indexOf('swamp') >= 0 && u.tags.indexOf('living') >= 0));
});
console.log('swamp_test：' + n + ' 項通過');
