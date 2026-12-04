// M11 部落測試：血戰狂怒、戰吼、雷擊／雷暴、荒原競技場、東部荒原地圖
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
const game = (f = 'horde') => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 5 });
const hero = sp => ({ atk: 0, def: 0, pow: 4, know: 4, mana: 99, spells: sp.map(SP) });
const lost = e => e.n0 * e.hp - ((e.n - 1) * e.hp + e.top);

t('部落開局：東部荒原、哥布林 20、圖騰骨、雷擊', () => {
  const s = game();
  assert.strictEqual(C.data().map.id, 'steppe'); assert.strictEqual(W.node('capital').name, '怒吼營地');
  assert.deepStrictEqual(s.army, [{ u: 'o1', n: 20 }]); assert.strictEqual(C.resName(s, 'rare'), '圖騰骨');
  assert.deepStrictEqual(s.hero.spells, ['thunder_strike']);
  assert.match(A.snapshot(s), /東部荒原・你的領地/);
});
t('血戰狂怒：折損過半後傷害 ×1.3；剛好一半不算；其他陣營沒有', () => {
  const b = mk([['o4', 20], ['h4', 20]], [['n_bandit', 99]]); const [o, h, e] = b.units; b.round = 2;
  const full = B.calcDamage(b, o, e, { avg: true });
  o.n = 10; const half = B.calcDamage(b, o, e, { avg: true }); assert.strictEqual(half, Math.round(full / 2));
  o.n = 9; const low = B.calcDamage(b, o, e, { avg: true }); assert.strictEqual(low, Math.round(full * 9 / 20 * 1.3));
  const hf = B.calcDamage(b, h, e, { avg: true }); h.n = 9; assert.strictEqual(B.calcDamage(b, h, e, { avg: true }), Math.round(hf * 9 / 20));
});
t('戰吼：攻擊 +(3＋魔力×0.5)、不用受傷也能施放、同一隊不能重複', () => {
  const b = mk([['o4', 10]], [['n_bandit', 10]], { hero: hero(['war_cry']) }); const [me] = b.units;
  b.active = me.id; assert.ok(B.act(b, { type: 'cast', spell: 'war_cry', target: me.id }).ok);
  assert.strictEqual(me.atkMod, 5); b.cast[0] = false; b.active = me.id;
  assert.ok(!B.act(b, { type: 'cast', spell: 'war_cry', target: me.id }).ok);
});
t('戰吼讓攻擊變重', () => {
  const b = mk([['o4', 10]], [['n_bandit', 99]]); const [o, e] = b.units; b.round = 2;
  const d0 = B.calcDamage(b, o, e, { avg: true }); o.atkMod = 5; assert.ok(B.calcDamage(b, o, e, { avg: true }) > d0);
});
t('電腦會用戰吼', () => {
  const b = mk([['o4', 20]], [['n_bandit', 30]], { hero: hero(['war_cry']) }); b.active = b.units[0].id;
  const a = B.ai(b); assert.strictEqual(a.type, 'cast'); assert.strictEqual(a.spell, 'war_cry');
});
t('雷暴：目標和旁邊的敵人都受傷', () => {
  const b = mk([['o1', 1]], [['n_bandit', 99], ['n_bandit', 99], ['n_bandit', 99]], { hero: hero(['storm_call']) });
  const [me, e1, e2, e3] = b.units; e1.pos = { c: 6, r: 4 }; e2.pos = { c: 7, r: 4 }; e3.pos = { c: 10, r: 0 };
  b.active = me.id; B.act(b, { type: 'cast', spell: 'storm_call', target: e1.id });
  assert.strictEqual(lost(e1), 60); assert.strictEqual(lost(e2), 60); assert.strictEqual(lost(e3), 0);
});
t('荒原競技場：英雄攻擊 +2，戰鬥裡也算進去', () => {
  const s = game(); const a0 = C.eff(s).atk; s.town.special = true; assert.strictEqual(C.eff(s).atk, a0 + 2);
  assert.strictEqual(C.heroForBattle(s).atk, s.hero.atk + a0 + 2);
  const h = game('heaven'); h.town.special = true; assert.strictEqual(C.eff(h).atk, 0);
});
t('大會盟舊址給荒原狼牙戰甲（攻擊 +2、防禦 +3）', () => {
  const s = game(); assert.deepStrictEqual(W.node('ruin').reward.items, ['legend_wolf_armor']);
  s.hero.equip.body = 'legend_wolf_armor'; const e = C.eff(s); assert.strictEqual(e.atk, 2); assert.strictEqual(e.def, 3);
});
t('部落部隊都帶 orc 標籤、是活物', () => {
  assert.ok(D.factions.horde.units.every(u => u.tags.indexOf('orc') >= 0 && u.tags.indexOf('living') >= 0));
});
t('大薩滿會治療、遠古圖騰巨獸有致命一擊', () => {
  assert.ok(U('o5u').abil.heal > 0); assert.ok(U('o7u').abil.deathBlow > 0);
});
console.log('horde_test：' + n + ' 項通過');
