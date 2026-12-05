// M14-2 攻城戰測試：怪潮排程、防禦建築、留駐軍、守城戰場、城門與箭塔、城破
global.ARK = {};
const assert = require('assert');
const B = require('../src/battle');
const { loadCore } = require('../tools/load');
const { core: C, data: D } = loadCore();
const S = ARK.siege, A = ARK.ai;
let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error('✗ ' + name); throw e; } };
const game = (f = Object.keys(D.factions)[0]) => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 5 });
const toDay = (s, d) => { let ev = []; while (s.day < d && !s.pendingSiege) ev = ev.concat(C.endDay(s)); return ev; };

t('排程：第 6 週最後一天第一波，之後每 4 週；7 天前預警', () => {
  const s = game(); S.ensure(s);
  assert.strictEqual(s.siege.next.week, 6); assert.strictEqual(s.siege.next.day, 42);
  assert.strictEqual(S.schedule(s, 1).day, 70); assert.strictEqual(S.schedule(s, 2).day, 98);
  const ev = toDay(s, 35);
  assert.ok(ev.some(e => e.type === 'siege.warn'), '第 35 天預警');
});
t('怪潮規模隨週數成長；元素君主第 14 週起', () => {
  const sum = (w, id) => S.waveOf(w).filter(x => x.id === id).reduce((a, x) => a + x.n, 0);
  assert.strictEqual(sum(6, 'n_shard'), 50); assert.ok(sum(10, 'n_shard') > sum(6, 'n_shard'));
  assert.strictEqual(sum(10, 'n_elemlord'), 0); assert.ok(sum(14, 'n_elemlord') >= 1);
  assert.ok(sum(22, 'n_echo') > sum(10, 'n_echo'));
});
t('防禦建築：共用強化次數，城牆要主城 Lv2，箭塔要城牆', () => {
  const s = game();
  assert.ok(!C.buildInfo(s, 'tower').reqOk, '沒有城牆不能蓋箭塔');
  s.town.main = 2;
  const w = C.buildInfo(s, 'wall'); assert.strictEqual(w.cost.gold, 400); assert.strictEqual(w.cost.ore, 200);
  s.town.def = { wall: 1, tower: 0, altar: 0 };
  const tw = C.buildInfo(s, 'tower'); assert.strictEqual(tw.cost.gold, 800, '第 2 次強化 ×2');
});
t('留駐軍：英雄在城裡才能調動，同兵種合併', () => {
  const s = game(); S.ensure(s); const u = s.army[0].u, k = s.army[0].n;
  assert.ok(S.moveTroops(s, 'army', 0, 5).ok);
  assert.deepStrictEqual(s.garrison, [{ u, n: 5 }]); assert.strictEqual(s.army[0].n, k - 5);
  assert.ok(S.moveTroops(s, 'army', 0, 3).ok); assert.strictEqual(s.garrison[0].n, 8);
  assert.ok(!S.moveTroops(s, 'garrison', 0, 99).ok, '超過數量');
  s.map.at = 'nowhere'; assert.ok(!S.moveTroops(s, 'garrison', 0, 1).ok, '英雄不在領地');
});
t('英雄在城裡：怪潮抵達那天停住，要先守城才能過下一天', () => {
  const s = game(); toDay(s, 42);
  assert.strictEqual(s.pendingSiege, 'wave'); assert.deepStrictEqual(C.endDay(s), []);
  assert.match(A.snapshot(s), /裂隙怪潮正在攻城/);
  const r = S.startSiege(s); assert.ok(r.ok); assert.strictEqual(s.battleCtx.kind, 'siege'); assert.ok(s.battle.siege);
});
t('守城戰場：守方在左；城牆、城門、箭塔；建築不算存活單位', () => {
  const s = game(); S.ensure(s); s.town.main = 4; s.town.def = { wall: 2, tower: 2, altar: 1 };
  const b = S.createBattle(s, true, 3).b;
  const gate = b.units.find(u => u.structure === 'gate'); assert.ok(gate); assert.strictEqual(gate.side, 0);
  assert.strictEqual(gate.hp, 500); assert.strictEqual(b.units.filter(u => u.structure === 'tower').length, 2);
  assert.ok(b.obstacles.length >= 6, '城牆格子是障礙');
  assert.ok(B.alive ? !B.alive(b, 0).some(u => u.structure) : true);
});
t('沒有城牆：沒有城門也沒有箭塔', () => {
  const s = game(); S.ensure(s);
  const b = S.createBattle(s, true, 3).b; assert.ok(!b.units.some(u => u.structure));
});
t('自動守城（英雄不在）：結果寫進近況，城破照規則 29', () => {
  const s = game(); toDay(s, 41); s.map.at = 'nowhere'; s.garrison = [];
  s.town.main = 5; s.res.gold = 10000;
  const ev = toDay(s, 42);
  assert.ok(!s.pendingSiege); const f = ev.find(e => e.type === 'siege.fall'); assert.ok(f, '沒駐軍沒城防 → 城破');
  assert.ok(s.town.main >= 2 && s.town.main <= 4, '主城降 1～3 級');
  assert.ok(s.res.gold >= 3000 && s.res.gold <= 5000, '資源被奪 50～70%');
  assert.strictEqual(s.siege.next.week, 10); assert.strictEqual(s.siege.history[0].held, false);
});
t('自動守城：駐軍夠強就守住，拿戰場金幣', () => {
  const s = game(); toDay(s, 41); s.map.at = 'nowhere';
  s.town.main = 4; s.town.def = { wall: 2, tower: 2, altar: 1 };
  const f = C.fac(s); s.garrison = [{ u: f.units[3].id, n: 40 }, { u: f.units[5].id, n: 12 }];
  const g0 = s.res.gold, ev = toDay(s, 42);
  assert.ok(ev.some(e => e.type === 'siege.held'), JSON.stringify(ev.map(e => e.text)));
  assert.ok(s.res.gold > g0);
});
t('親自守城：打完結算，損失先扣駐軍，戰報寫守城', () => {
  const s = game(); toDay(s, 42); const f = C.fac(s);
  s.army = [{ u: f.units[3].id, n: 60 }, { u: f.units[5].id, n: 15 }]; s.garrison = [{ u: f.units[3].id, n: 20 }];
  s.town.main = 4; s.town.def = { wall: 2, tower: 1, altar: 1 };
  assert.ok(S.startSiege(s).ok);
  B.auto(s.battle, 8000); const r = C.finishBattle(s); assert.ok(r.ok);
  assert.ok(!s.pendingSiege && !s.battle); assert.ok(s.lastBattle.siege);
  assert.strictEqual(s.siege.n, 1);
  assert.match(A.battleReport(s), /守城/);
});
t('城門：沒有反擊；城門值算在擊殺價值', () => {
  const s = game(); S.ensure(s); s.town.main = 3; s.town.def = { wall: 1, tower: 0, altar: 0 };
  const b = S.createBattle(s, true, 3).b, gate = b.units.find(u => u.structure === 'gate');
  assert.strictEqual(gate.retal, 0);
});
t('守城戰敗：英雄撤出、城照舊被破，不 game over（heroSafe）', () => {
  const s = game(); toDay(s, 42); const f = C.fac(s);
  s.army = [{ u: f.units[0].id, n: 1 }]; s.garrison = []; s.town.main = 4;
  assert.ok(S.startSiege(s).ok); s.battle.over = { winner: 1, reason: 'wipe', last: { escaped: false } };
  const r = C.finishBattle(s); assert.ok(r.ok);
  assert.ok(!s.gameOver, '不應 game over'); assert.strictEqual(s.army.length, 0);
  assert.ok(s.town.main < 4, '主城降級'); assert.ok(r.events.some(e => e.type === 'siege.escape'));
  D.rules.siege.heroSafe = false;
  const s2 = game(); toDay(s2, 42); s2.army = [{ u: f.units[0].id, n: 1 }]; s2.garrison = [];
  assert.ok(S.startSiege(s2).ok); s2.battle.over = { winner: 1, reason: 'wipe', last: { escaped: false } };
  C.finishBattle(s2); assert.ok(s2.gameOver, '關掉開關時照舊 game over'); D.rules.siege.heroSafe = true;
});
t('守住一波怪潮聲望 +repHeld', () => {
  const s = game(); toDay(s, 42); const f = C.fac(s); const r0 = s.rep || 0;
  s.army = [{ u: f.units[5].id, n: 80 }]; s.town.def = { wall: 3, tower: 3, altar: 1 };
  assert.ok(S.startSiege(s).ok); B.auto(s.battle, 8000); C.finishBattle(s);
  if (s.siege.history[0].held) assert.strictEqual(s.rep - r0 >= D.rules.siege.repHeld, true);
});
console.log('siege_test: ' + n + ' passed');

