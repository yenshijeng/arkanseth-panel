// M7 魔法學院測試：奧術精通（法術威力 +20%）、魔法抗性、緩速術、連鎖閃電、尖塔圖書館（經驗 +25%）、中北高塔地圖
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
const game = (f = 'academy') => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 5 });
const hero = sp => ({ atk: 0, def: 0, pow: 4, know: 4, mana: 99, spells: sp.map(SP) });

t('學院開局：中北高塔、見習法師 20、奧術水晶、魔法飛彈', () => {
  const s = game();
  assert.strictEqual(C.data().map.id, 'tower'); assert.strictEqual(W.node('capital').name, '奧術尖塔');
  assert.deepStrictEqual(s.army, [{ u: 'a1', n: 20 }]); assert.strictEqual(C.resName(s, 'rare'), '奧術水晶');
  assert.deepStrictEqual(s.hero.spells, ['magic_arrow']);
  assert.match(A.snapshot(s), /中北高塔・你的領地/);
});
t('奧術精通：學院英雄的法術威力 +20%，天堂沒有', () => {
  const s = game(); const sp = C.heroForBattle(s).spells[0];
  assert.strictEqual(sp.base, 18); assert.strictEqual(sp.perPow, 9.6);
  const h = game('heaven'); h.hero.spells = ['dispel_dark']; assert.strictEqual(C.heroForBattle(h).spells[0].base, 20);
});
t('法術威力加成不會把烈焰護盾的比例吃掉', () => {
  const s = game('inferno'); s.hero.spells = ['fire_shield']; s.hero.skills = Object.keys(D.skills).filter(k => D.skills[k].eff && D.skills[k].eff.spellPowMult).slice(0, 1);
  assert.strictEqual(C.heroForBattle(s).spells[0].base, 0.3);
});
t('魔法抗性：石魔像只吃一半法術傷害，鋼鐵魔像吃四分之一', () => {
  const b = mk([['h1', 1]], [['n_bandit', 50], ['a2', 50], ['a2u', 50]], { hero: hero(['magic_arrow']) });
  const [me, x, g, gu] = b.units; const amt = SP('magic_arrow').base + SP('magic_arrow').perPow * 4;
  [x, g, gu].forEach(e => { b.cast[0] = false; b.active = me.id; B.act(b, { type: 'cast', spell: 'magic_arrow', target: e.id }); });
  const lost = e => e.n0 * e.hp - ((e.n - 1) * e.hp + e.top);
  assert.strictEqual(lost(x), amt); assert.strictEqual(lost(g), Math.round(amt * 0.5)); assert.strictEqual(lost(gu), Math.round(amt * 0.25));
  assert.ok(b.log.some(l => /魔法抗性/.test(l)));
});
t('緩速術：速度 −(2＋魔力×0.3)，最低剩 1', () => {
  const b = mk([['a1', 10]], [['n_wolf', 10], ['a2', 10]], { hero: hero(['slow']) }); const [me, w, g] = b.units;
  b.active = me.id; assert.ok(B.act(b, { type: 'cast', spell: 'slow', target: w.id }).ok);
  assert.strictEqual(w.spd, U('n_wolf').spd - 3);
  const b2 = mk([['a1', 10]], [['a2', 10]], { hero: Object.assign(hero(['slow']), { pow: 20 }) }); const g2 = b2.units[1];
  b2.active = b2.units[0].id; B.act(b2, { type: 'cast', spell: 'slow', target: g2.id }); assert.strictEqual(g2.spd, 1);
});
t('連鎖閃電：最多三隊，每跳減半，跳到最近的敵軍', () => {
  const b = mk([['a1', 1]], [['n_bandit', 99], ['n_bandit', 99], ['n_bandit', 99], ['n_bandit', 99]], { hero: hero(['chain_lightning']) });
  const [me, e1, e2, e3, e4] = b.units; e1.pos = { c: 5, r: 4 }; e2.pos = { c: 6, r: 4 }; e3.pos = { c: 7, r: 4 }; e4.pos = { c: 10, r: 0 };
  b.active = me.id; assert.ok(B.act(b, { type: 'cast', spell: 'chain_lightning', target: e1.id }).ok);
  const lost = e => e.n0 * e.hp - ((e.n - 1) * e.hp + e.top), amt = 35 + 16 * 4;
  assert.strictEqual(lost(e1), amt); assert.strictEqual(lost(e2), Math.round(amt / 2)); assert.strictEqual(lost(e3), Math.round(amt / 4)); assert.strictEqual(lost(e4), 0);
});
t('電腦會用連鎖閃電和緩速術', () => {
  const b = mk([['a1', 5]], [['n_bandit', 40], ['n_bandit', 40]], { hero: hero(['chain_lightning']) });
  b.units[1].pos = { c: 6, r: 4 }; b.units[2].pos = { c: 6, r: 5 }; b.active = b.units[0].id;
  const a = B.ai(b); assert.strictEqual(a.type, 'cast'); assert.strictEqual(a.spell, 'chain_lightning');
  const b2 = mk([['a1', 5]], [['n_wolf', 60]], { hero: hero(['slow']) }); b2.active = b2.units[0].id;
  const a2 = B.ai(b2); assert.strictEqual(a2.type, 'cast'); assert.strictEqual(a2.spell, 'slow');
});
t('尖塔圖書館：英雄經驗 +25%', () => {
  const s = game(), ev = []; assert.strictEqual(C.gainXP(s, 40, ev), 40);
  s.town.special = true; assert.strictEqual(C.gainXP(s, 40, ev), 50);
  const h = game('heaven'); h.town.special = true; assert.strictEqual(C.gainXP(h, 40, []), 40);
});
t('星隕禁庫給無界推演之書（魔力 +2、知識 +2、法術威力 +10%）', () => {
  const s = game(); assert.deepStrictEqual(W.node('ruin').reward.items, ['legend_infinite_tome']);
  s.hero.equip.offhand = 'legend_infinite_tome'; const e = C.eff(s); assert.strictEqual(e.pow, 2); assert.strictEqual(e.know, 2); assert.strictEqual(e.spellPowMult, 0.1);
});
t('學院沒有戰後復活法術', () => {
  const s = game(); s.hero.spells = ['magic_arrow', 'slow', 'chain_lightning']; assert.strictEqual(C.postSpell(s), null);
});
t('泰坦會射擊，巨人不會', () => {
  assert.ok(U('a7u').abil.shots > 0); assert.ok(!U('a7').abil.shots);
});
console.log('academy_test：' + n + ' 項通過');
