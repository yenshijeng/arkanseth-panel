// M9 矮人王國測試：山岩意志、石膚術、落石術／地裂術、深層礦道、地底淺層地圖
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
const game = (f = 'dwarf') => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 5 });
const hero = sp => ({ atk: 0, def: 0, pow: 4, know: 4, mana: 99, spells: sp.map(SP) });
const lost = e => e.n0 * e.hp - ((e.n - 1) * e.hp + e.top);

t('矮人開局：地底淺層、礦工民兵 20、秘銀、落石術', () => {
  const s = game();
  assert.strictEqual(C.data().map.id, 'mines'); assert.strictEqual(W.node('capital').name, '秘銀熔爐城');
  assert.deepStrictEqual(s.army, [{ u: 'w1', n: 20 }]); assert.strictEqual(C.resName(s, 'rare'), '秘銀');
  assert.deepStrictEqual(s.hero.spells, ['rockfall']);
  assert.match(A.snapshot(s), /地底淺層・你的領地/);
});
t('山岩意志：不會被樹根纏住', () => {
  const b = mk([['s2', 20]], [['w1', 20]]); const [tr, w] = b.units;
  tr.pos = { c: 5, r: 4 }; w.pos = { c: 6, r: 4 }; b.active = tr.id;
  B.act(b, { type: 'attack', target: w.id, from: { c: 5, r: 4 } }); assert.ok(!w.rooted);
});
t('山岩意志：不會被震懾', () => {
  const b = mk([['d5u', 30]], [['w1', 50]]); const [k, e] = b.units; k.abil = Object.assign({}, k.abil, { terror: 1 });
  k.pos = { c: 5, r: 4 }; e.pos = { c: 6, r: 4 }; b.active = k.id;
  B.act(b, { type: 'attack', target: e.id, from: { c: 5, r: 4 } }); assert.ok(!e.stun);
});
t('山岩意志：緩速術無效，電腦也不會對矮人用', () => {
  const b = mk([['a1', 1]], [['w3', 10]], { hero: hero(['slow']) }); const [me, e] = b.units; const s0 = e.spd;
  b.active = me.id; assert.ok(B.act(b, { type: 'cast', spell: 'slow', target: e.id }).ok);
  assert.strictEqual(e.spd, s0); assert.ok(b.log.some(l => /山岩意志/.test(l)));
  const b2 = mk([['a1', 1]], [['w6', 10]], { hero: hero(['slow']) }); b2.active = b2.units[0].id;
  const a = B.ai(b2); assert.ok(!(a.type === 'cast' && a.spell === 'slow'));
});
t('石膚術：防禦 +(3＋魔力×0.5)、不受傷也能施放、同一隊不能重複', () => {
  const b = mk([['w3', 10]], [['n_bandit', 10]], { hero: hero(['stoneskin']) }); const [me] = b.units;
  b.active = me.id; assert.ok(B.act(b, { type: 'cast', spell: 'stoneskin', target: me.id }).ok);
  assert.strictEqual(me.defMod, 5); assert.strictEqual(me.warded, 5);
  b.cast[0] = false; b.active = me.id; assert.ok(!B.act(b, { type: 'cast', spell: 'stoneskin', target: me.id }).ok);
});
t('石膚術讓敵人打得比較輕', () => {
  const run = ward => { const b = mk([['n_wolf', 20]], [['w3', 10]], { hero: null }); const [w, e] = b.units; if (ward) { e.defMod = 5; }
    w.pos = { c: 5, r: 4 }; e.pos = { c: 6, r: 4 }; b.active = w.id; B.act(b, { type: 'attack', target: e.id, from: { c: 5, r: 4 } }); return lost(e); };
  assert.ok(run(true) < run(false));
});
t('電腦開場會用石膚術', () => {
  const b = mk([['w3', 20]], [['n_bandit', 30]], { hero: hero(['stoneskin']) }); b.active = b.units[0].id;
  const a = B.ai(b); assert.strictEqual(a.type, 'cast'); assert.strictEqual(a.spell, 'stoneskin');
});
t('地裂術：目標和旁邊的敵人都受傷', () => {
  const b = mk([['w1', 1]], [['n_bandit', 99], ['n_bandit', 99], ['n_bandit', 99]], { hero: hero(['fissure']) });
  const [me, e1, e2, e3] = b.units; e1.pos = { c: 6, r: 4 }; e2.pos = { c: 7, r: 4 }; e3.pos = { c: 10, r: 0 };
  b.active = me.id; B.act(b, { type: 'cast', spell: 'fissure', target: e1.id });
  assert.strictEqual(lost(e1), 62); assert.strictEqual(lost(e2), 62); assert.strictEqual(lost(e3), 0);
});
t('深層礦道：每週秘銀 +50%、礦石 +100', () => {
  const s = game(); const i0 = C.weeklyIncome(s); s.town.special = true; const i1 = C.weeklyIncome(s);
  assert.strictEqual(i1.rare, Math.round(i0.rare * 1.5)); assert.strictEqual(i1.ore, i0.ore + 100);
  const h = game('heaven'); const h0 = C.weeklyIncome(h).ore; h.town.special = true; assert.strictEqual(C.weeklyIncome(h).ore, h0);
});
t('初代礦坑給無盡礦脈之心（防禦 +3、魔力 +1、知識 +1）', () => {
  const s = game(); assert.deepStrictEqual(W.node('ruin').reward.items, ['legend_vein_heart']);
  s.hero.equip.offhand = 'legend_vein_heart'; const e = C.eff(s); assert.strictEqual(e.def, 3); assert.strictEqual(e.pow, 1);
});
t('熔岩巨龍不怕火、重弩車不是活物', () => {
  assert.ok(U('w7').tags.indexOf('fireproof') >= 0); assert.ok(U('w5').tags.indexOf('living') < 0);
  assert.ok(D.factions.dwarf.units.every(u => u.tags.indexOf('dwarf') >= 0));
});
console.log('dwarf_test：' + n + ' 項通過');
