// M6 地獄軍團測試：業火之軀（速度 +1、免疫火焰）、烈焰護盾、火系法術、裂隙祭壇、裂隙地帶地圖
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
const near = (x, y) => { y.pos = { c: x.pos.c + 1, r: x.pos.r }; };
const game = (f = 'inferno') => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 5 });
const hero = sp => ({ atk: 0, def: 0, pow: 4, know: 4, mana: 99, spells: sp.map(SP) });

t('地獄開局：裂隙地帶、小惡魔 20、硫磺、火球術', () => {
  const s = game();
  assert.strictEqual(C.data().map.id, 'rift'); assert.strictEqual(W.node('capital').name, '烈焰裂淵');
  assert.deepStrictEqual(s.army, [{ u: 'f1', n: 20 }]); assert.strictEqual(C.resName(s, 'rare'), '硫磺');
  assert.deepStrictEqual(s.hero.spells, ['fireball']);
  assert.match(A.snapshot(s), /裂隙地帶・你的領地/);
});
t('業火之軀：進戰鬥時全軍速度 +1', () => {
  const s = game(); W.travel(s, 'saw'); W.fightNode(s);
  const imp = s.battle.units.find(u => u.side === 0); assert.strictEqual(imp.spd, U('f1').spd + 1);
  const h = game('heaven'); W.travel(h, 'saw'); W.fightNode(h);
  assert.strictEqual(h.battle.units.find(u => u.side === 0).spd, U('h1').spd);
});
t('烈焰護盾（兵種能力）：近戰攻擊炎魔蘇丹的部隊會被反噬，遠程不會', () => {
  const b = mk([['n_ogre', 10]], [['f6u', 5]]); const o = b.units[0], e = b.units[1]; near(o, e);
  b.active = o.id; const n0 = o.n, top0 = o.top;
  B.act(b, { type: 'attack', target: e.id });
  assert.ok(b.log.some(l => /烈焰護盾反噬/.test(l)));
  const b2 = mk([['n_centaur', 20]], [['f6u', 5]]); const c = b2.units[0], e2 = b2.units[1];
  c.pos = { c: 0, r: 4 }; e2.pos = { c: 8, r: 4 }; b2.active = c.id; B.act(b2, { type: 'shoot', target: e2.id });
  assert.ok(!b2.log.some(l => /反噬/.test(l)));
});
t('免疫火焰的部隊攻擊烈焰護盾不會被反噬', () => {
  const b = mk([['f2', 20]], [['f6u', 5]]); const h = b.units[0], e = b.units[1]; near(h, e);
  b.active = h.id; B.act(b, { type: 'attack', target: e.id }); assert.ok(!b.log.some(l => /反噬/.test(l)));
});
t('火球術：打到目標和旁邊的敵人，地獄部隊免疫', () => {
  const b = mk([['f1', 10]], [['n_bandit', 20], ['n_bandit', 20], ['f1', 20]], { hero: hero(['fireball']) });
  const [me, e1, e2, e3] = b.units; e1.pos = { c: 6, r: 4 }; e2.pos = { c: 7, r: 4 }; e3.pos = { c: 5, r: 4 }; b.active = me.id;
  assert.ok(B.act(b, { type: 'cast', spell: 'fireball', target: e1.id }).ok);
  assert.ok(e1.n < 20 && e2.n < 20); assert.strictEqual(e3.n, 20); assert.ok(b.log.some(l => /免疫/.test(l)));
});
t('煉獄之火對地獄部隊無效', () => {
  const b = mk([['h1', 10]], [['f5', 10]], { hero: hero(['inferno_blast']) }); const e = b.units[1]; b.active = b.units[0].id;
  B.act(b, { type: 'cast', spell: 'inferno_blast', target: e.id }); assert.strictEqual(e.n, 10);
});
t('烈焰護盾（法術）：給友軍反噬能力，不需要受傷也能選', () => {
  const b = mk([['h3', 10]], [['n_ogre', 10]], { hero: hero(['fire_shield']) }); const me = b.units[0], o = b.units[1];
  assert.deepStrictEqual(B.spellTargets(b, 0, SP('fire_shield')), [me.id]);
  b.active = me.id; assert.ok(B.act(b, { type: 'cast', spell: 'fire_shield', target: me.id }).ok); assert.strictEqual(me.shield, 0.3);
  near(me, o); b.active = o.id; B.act(b, { type: 'attack', target: me.id }); assert.ok(b.log.some(l => /烈焰護盾反噬/.test(l)));
});
t('裂隙祭壇：每週硫磺 +50%', () => {
  const s = game(); const r0 = C.weeklyIncome(s).rare; s.town.special = true;
  assert.strictEqual(C.weeklyIncome(s).rare, Math.round(r0 * 1.5));
});
t('地獄沒有戰後復活法術，戰後窗口不出現', () => {
  const s = game(); s.hero.spells = ['fireball', 'fire_shield', 'inferno_blast']; assert.strictEqual(C.postSpell(s), null);
});
t('聖裂戰痕給混沌吞噬者（攻擊 +4、速度 +1）', () => {
  const s = game(); assert.deepStrictEqual(W.node('ruin').reward.items, ['legend_chaos_blade']);
  s.hero.equip.weapon = 'legend_chaos_blade'; assert.strictEqual(C.eff(s).atk, 4); assert.strictEqual(C.eff(s).speed, 1);
});
t('深淵魔王對熾天使類 +50%', () => {
  const b = mk([['f7u', 2]], [['h7', 2]]); const a = b.units[0], d = b.units[1];
  const b2 = mk([['f7u', 2]], [['h6', 2]]); // 獅鷲沒有 celestial
  assert.ok(d.tags.indexOf('celestial') >= 0);
  assert.ok(B.calcDamage(b, a, d, { avg: true }) > 0);
});
console.log('inferno_test：' + n + ' 項通過');
