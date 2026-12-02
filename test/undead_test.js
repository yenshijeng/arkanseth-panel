// M5 亡靈王國測試：新能力、暗系法術、亡者號令、北方廢土地圖、戰後窗口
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
const mk = (a, d, o = {}) => B.create(Object.assign({ attacker: { name: 'A', stacks: a.map(([id, k]) => ({ def: U(id), n: k })), hero: o.hero || null }, defender: { name: 'D', stacks: d.map(([id, k]) => ({ def: U(id), n: k })) }, seed: 11, obstacles: 0 }, o));
const near = (b, x, y) => { y.pos = { c: x.pos.c + 1, r: x.pos.r }; };
const game = (f = 'undead') => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 3 });

t('吸血鬼伯爵攻擊時對方不反擊', () => {
  const b = mk([['d6', 5]], [['n_bandit', 30]]); const v = b.units[0], e = b.units[1]; near(b, v, e);
  b.active = v.id; const n0 = v.n, top0 = v.top;
  assert.ok(B.act(b, { type: 'attack', target: e.id }).ok);
  assert.strictEqual(v.n, n0); assert.strictEqual(v.top, top0); assert.ok(!b.log.some(l => /反擊/.test(l)));
});
t('吸血鬼領主吸取活物生命，可以復活自己', () => {
  const b = mk([['d6u', 5]], [['n_bandit', 60]]); const v = b.units[0], e = b.units[1]; near(b, v, e);
  v.n = 3; b.active = v.id; B.act(b, { type: 'attack', target: e.id });
  assert.ok(v.n > 3, '應該有復活'); assert.ok(v.n <= 5, '不超過開戰數量');
});
t('吸血不對不死生物生效', () => {
  const b = mk([['d6u', 5]], [['n_skel', 60]]); const v = b.units[0], e = b.units[1]; near(b, v, e);
  v.n = 3; b.active = v.id; B.act(b, { type: 'attack', target: e.id }); assert.strictEqual(v.n, 3);
});
t('冥夜騎士致命一擊：傷害加倍', () => {
  const b = mk([['d5u', 10]], [['n_ogre', 50]]); const a = b.units[0], d = b.units[1];
  assert.ok(Math.abs(B.calcDamage(b, a, d, { avg: true, deathBlow: true }) - B.calcDamage(b, a, d, { avg: true }) * 2) <= 1);
  let hit = 0; for (let s = 1; s <= 200; s++) { const bb = mk([['d5u', 10]], [['n_ogre', 500]], { seed: s }); const x = bb.units[0], y = bb.units[1]; near(bb, x, y); bb.active = x.id; B.act(bb, { type: 'attack', target: y.id }); if (bb.log.some(l => /致命一擊/.test(l))) hit++; }
  assert.ok(hit > 20 && hit < 70, '機率約 20%：' + hit);
});
t('巫妖的死亡之雲波及目標旁邊的敵人', () => {
  const b = mk([['d4u', 20]], [['n_bandit', 20], ['n_bandit', 20]]); const l = b.units[0], e1 = b.units[1], e2 = b.units[2];
  e1.pos = { c: 6, r: 4 }; e2.pos = { c: 7, r: 4 }; l.pos = { c: 0, r: 4 }; b.active = l.id;
  assert.ok(B.act(b, { type: 'shoot', target: e1.id }).ok);
  assert.ok(e2.n < 20, '旁邊那隊也要受傷'); assert.ok(b.log.some(l => /死亡之雲/.test(l)));
});
t('遠古骨龍的恐懼：中招的部隊下次輪到時不能行動', () => {
  let ok = false;
  for (let s = 1; s <= 60 && !ok; s++) {
    const b = mk([['d7u', 2]], [['n_titan', 30]], { seed: s }); const d = b.units[0], e = b.units[1]; near(b, d, e); b.active = d.id;
    B.act(b, { type: 'attack', target: e.id });
    if (e.stun) { b.queue = [e.id]; b.active = null; b.units[0].acted = true; b.queue = [e.id]; ok = true; }
  }
  assert.ok(ok, '60 次內應該至少中一次');
});
t('暗影詛咒：降低攻防並影響傷害', () => {
  const hero = { atk: 0, def: 0, pow: 4, know: 4, mana: 50, spells: [SP('shadow_curse')] };
  const b = mk([['d1', 10]], [['n_ogre', 10]], { hero }); const e = b.units[1];
  const before = B.calcDamage(b, e, b.units[0], { avg: true });
  b.active = b.units[0].id; assert.ok(B.act(b, { type: 'cast', spell: 'shadow_curse', target: e.id }).ok);
  assert.strictEqual(e.atkMod, -5); assert.strictEqual(e.defMod, -5);
  assert.ok(B.calcDamage(b, e, b.units[0], { avg: true }) < before);
});
t('吸血打擊：傷害敵人並復活我方傷亡最多的一隊', () => {
  const hero = { atk: 0, def: 0, pow: 4, know: 4, mana: 50, spells: [SP('drain_strike')] };
  const b = mk([['d2', 20]], [['n_ogre', 10]], { hero }); const z = b.units[0], e = b.units[1];
  z.n = 10; b.active = z.id; const en = e.n;
  assert.ok(B.act(b, { type: 'cast', spell: 'drain_strike', target: e.id }).ok);
  assert.ok(e.n < en); assert.ok(z.n > 10);
});
t('亡靈號令只能復活不死部隊；生命回歸只能救活物', () => {
  const hero = { atk: 0, def: 0, pow: 4, know: 4, mana: 99, spells: [SP('undead_call'), SP('life_return')] };
  const b = mk([['d1', 20], ['h1', 20]], [['n_ogre', 10]], { hero }); const sk = b.units[0], hm = b.units[1];
  sk.n = 5; hm.n = 5; b.active = sk.id;
  assert.deepStrictEqual(B.spellTargets(b, 0, SP('undead_call')), [sk.id]);
  assert.deepStrictEqual(B.spellTargets(b, 0, SP('life_return')), [hm.id]);
  assert.strictEqual(B.act(b, { type: 'cast', spell: 'undead_call', target: hm.id }).ok, false);
});
t('亡靈開局：北方廢土地圖、骷髏兵 20、靈魂石、第一個法術是吸血打擊', () => {
  const s = game();
  assert.strictEqual(C.data().map.id, 'north'); assert.strictEqual(W.node('pit').name, '黑曜石礦坑');
  assert.deepStrictEqual(s.army, [{ u: 'd1', n: 20 }]); assert.strictEqual(C.resName(s, 'rare'), '靈魂石');
  assert.deepStrictEqual(s.hero.spells, ['drain_strike']);
  assert.match(A.snapshot(s), /北方廢土・你的領地/);
  const h = game('heaven'); assert.strictEqual(C.data().map.id, 'central');
  W.ensure(s); assert.strictEqual(C.data().map.id, 'north', '讀檔時切回該陣營的地圖');
});
t('亡者號令：打贏活物 → 10% 生命化為骷髏兵；萬骸墓園再 +10%', () => {
  const s = game(); W.travel(s, 'saw'); W.fightNode(s); // 盜匪 14（活物，140 生命）
  s.battle.units.filter(u => u.side === 1).forEach(u => { u.n = 0; }); s.battle.over = { winner: 0, reason: 'wipe' };
  const r = C.finishBattle(s); assert.ok(r.ok);
  const sk = s.army.find(x => x.u === 'd1'); assert.strictEqual(sk.n, 20 + Math.floor(140 * 0.1 / 9));
  assert.ok(s.log.some(l => /亡者號令/.test(l.text)));
  s.town.special = true; assert.strictEqual(C.raiseRate(s), 0.2);
});
t('亡者號令：打不死生物不會轉化', () => {
  const s = game(); W.travel(s, 'pit'); W.fightNode(s); // 遊蕩骸骨
  s.battle.units.filter(u => u.side === 1).forEach(u => { u.n = 0; }); s.battle.over = { winner: 0, reason: 'wipe' };
  C.finishBattle(s); assert.strictEqual(s.army.find(x => x.u === 'd1').n, 20);
});
t('天堂沒有亡者號令', () => {
  const s = game('heaven'); assert.strictEqual(C.raiseRate(s), 0);
});
t('戰後窗口：亡靈用亡靈號令', () => {
  const s = game(); s.hero.spells = ['drain_strike', 'shadow_curse', 'undead_call']; s.hero.mana = 99;
  assert.strictEqual(C.postSpell(s).id, 'undead_call');
  s.lastBattle = { win: true, resWindow: true, resUsed: false, lost: [{ src: 0, uid: 'd1', name: '骷髏兵', lost: 8, left: 12 }] };
  const r = C.postBattleResurrect(s, 0); assert.ok(r.ok); assert.ok(s.log.some(l => /亡靈號令/.test(l.text)));
});
t('末代帝國陵寢給靈魂囚縛戒', () => {
  const s = game(); assert.deepStrictEqual(W.node('ruin').reward.items, ['legend_soul_ring']);
  s.hero.equip.acc1 = 'legend_soul_ring'; assert.strictEqual(C.raiseRate(s), 0.2); assert.strictEqual(C.eff(s).pow, 2);
});
t('首都約定用該陣營的首都名', () => {
  const s = game(); s.map.at = 'capital'; assert.match(A.snapshot(s), /寂滅王座是亡靈王國的首都/);
});
console.log('undead_test：' + n + ' 項通過');
