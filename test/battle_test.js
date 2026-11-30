// 戰棋引擎測試：格子、傷害公式、反擊、撤退、施法、存讀檔一致、亂打不變量
global.ARK = {};
const assert = require('assert');
const B = require('../src/battle');
const { loadCore } = require('../tools/load');
const { core: C, data: D } = loadCore();
const U = id => D.factions.heaven.units.find(x => x.id === id) || D.neutrals.units.find(x => x.id === id);
let n = 0; const t = (name, fn) => { fn(); n++; };
const mk = (a, d, o = {}) => B.create(Object.assign({ attacker: { name: 'A', stacks: a.map(([id, k]) => ({ def: U(id), n: k })) }, defender: { name: 'D', stacks: d.map(([id, k]) => ({ def: U(id), n: k })) }, seed: 7, obstacles: 0 }, o));

t('六角格距離與鄰格', () => {
  assert.strictEqual(B.dist({ c: 0, r: 0 }, { c: 10, r: 0 }), 10);
  assert.strictEqual(B.dist({ c: 0, r: 0 }, { c: 0, r: 1 }), 1);
  assert.strictEqual(B.dist({ c: 1, r: 1 }, { c: 1, r: 0 }), 1); assert.strictEqual(B.dist({ c: 1, r: 1 }, { c: 0, r: 0 }), 2);
  assert.strictEqual(B.neighbors(5, 4).length, 6); assert.strictEqual(B.neighbors(0, 0).length, 2);
});
t('部署：進攻方第 0 欄、防守方第 10 欄', () => {
  const b = mk([['h1', 10], ['h2', 5]], [['n_bandit', 10]]);
  assert.ok(b.units.filter(u => u.side === 0).every(u => u.pos.c === 0));
  assert.ok(b.units.filter(u => u.side === 1).every(u => u.pos.c === 10));
});
t('出手順序依速度', () => {
  const b = mk([['h1', 10]], [['n_wolf', 10]]); // 狼速 7 > 槍兵 4
  assert.strictEqual(B.unit(b, b.active).name, '灰狼群');
});
t('傷害公式：攻高於防 +5%/點，上限 ×3；防高於攻 −2.5%/點，下限 ×0.3', () => {
  const b = mk([['h1', 10]], [['n_bandit', 10]]);
  const a = b.units[0], d = b.units[1];
  a.atk = 10; d.def = 0; const x = B.calcDamage(b, a, d, { avg: true }); assert.strictEqual(x, Math.round(10 * 2 * 1.5));
  a.atk = 0; d.def = 50; assert.strictEqual(B.calcDamage(b, a, d, { avg: true }), Math.round(20 * 0.3));
  a.atk = 100; d.def = 0; assert.strictEqual(B.calcDamage(b, a, d, { avg: true }), 60);
});
t('天堂對亡靈 +25%（陣營特性）', () => {
  const b = B.create({ attacker: { stacks: [{ def: U('h1'), n: 10, traitVs: { undead: 0.25 } }] }, defender: { stacks: [{ def: U('n_skel'), n: 10 }] }, seed: 1, obstacles: 0 });
  const a = b.units[0], d = b.units[1]; a.atk = 4; d.def = 4;
  assert.strictEqual(B.calcDamage(b, a, d, { avg: true }), 25);
});
t('近戰會被反擊一次；第二次攻擊不再被反擊', () => {
  const b = mk([['h1', 20], ['h1u', 20]], [['n_bandit', 50]]);
  const d = b.units.find(u => u.side === 1); d.pos = { c: 1, r: 3 };
  const [a1, a2] = b.units.filter(u => u.side === 0); a1.pos = { c: 0, r: 2 }; a2.pos = { c: 0, r: 4 };
  b.active = a1.id; B.act(b, { type: 'attack', target: d.id, from: a1.pos });
  assert.strictEqual(d.retal, 0);
  const before = a2.n; b.active = a2.id; B.act(b, { type: 'attack', target: d.id, from: a2.pos });
  assert.strictEqual(a2.n, before);
});
t('遠程被貼身就不能射擊', () => {
  const b = mk([['h2', 10]], [['n_bandit', 10]]); const a = b.units[0], d = b.units[1];
  b.active = a.id; assert.ok(B.canShoot(b, a));
  d.pos = { c: 1, r: a.pos.r }; assert.ok(!B.canShoot(b, a));
});
t('英雄每回合只能施法一次，扣法力', () => {
  const sp = D.spells.spells.find(s => s.id === 'dispel_dark');
  const b = mk([['h1', 10]], [['n_bandit', 30]], { attacker: { stacks: [{ def: U('h1'), n: 10 }], hero: { atk: 0, def: 0, pow: 2, know: 2, mana: 25, spells: [sp] } } });
  const tgt = b.units.find(u => u.side === 1); if (B.unit(b, b.active).side !== 0) B.act(b, { type: 'defend' });
  assert.ok(B.act(b, { type: 'cast', spell: 'dispel_dark', target: tgt.id }).ok);
  assert.strictEqual(b.heroes[0].mana, 15);
  assert.strictEqual(B.act(b, { type: 'cast', spell: 'dispel_dark', target: tgt.id }).ok, false);
});
t('撤退：機率照規則 42，失敗後下降 10%', () => {
  const b = mk([['h1', 5]], [['n_titan', 5]]);
  assert.strictEqual(B.fleeChance(b), 0.5); b.fleeFails = 2; assert.strictEqual(B.fleeChance(b), 0.3);
});
t('存讀檔一致：中途 JSON 化後續打，結果與不中斷相同', () => {
  const A = mk([['h1', 40], ['h2', 20], ['h4', 6]], [['n_wolf', 30], ['n_spear', 20]], { seed: 99, obstacles: 3 });
  const Bb = JSON.parse(JSON.stringify(A));
  for (let i = 0; i < 6; i++) { B.act(A, B.ai(A)); B.act(Bb, B.ai(Bb)); }
  const C2 = JSON.parse(JSON.stringify(Bb));
  B.auto(A); B.auto(C2);
  assert.deepStrictEqual(B.summary(A), B.summary(C2));
});
t('亂打 400 場：不變量（數量、生命、位置不重疊、一定會結束）', () => {
  const ids = ['h1', 'h1u', 'h2', 'h2u', 'h3', 'h3u', 'h4', 'h4u', 'h5', 'h6u', 'h7u', 'n_wolf', 'n_garg', 'n_centaur', 'n_titan', 'n_skel'];
  for (let s = 1; s <= 400; s++) {
    let x = s; const r = () => (x = (x * 1103515245 + 12345) >>> 0) / 4294967296;
    const side = () => Array.from({ length: 1 + Math.floor(r() * 7) }, () => [ids[Math.floor(r() * ids.length)], 1 + Math.floor(r() * 40)]);
    const b = mk(side(), side(), { seed: s, obstacles: Math.floor(r() * 5) });
    let steps = 0;
    while (!b.over && steps++ < 4000) {
      const u = B.unit(b, b.active), op = B.options(b, u);
      const choices = [{ type: 'defend' }, { type: 'wait' }];
      Object.keys(op.reach).forEach(k => choices.push({ type: 'move', to: op.reach[k] }));
      Object.keys(op.melee).forEach(id => choices.push({ type: 'attack', target: id }));
      op.shoot.forEach(id => choices.push({ type: 'shoot', target: id }));
      op.heal.forEach(id => choices.push({ type: 'heal', target: id }));
      const a = r() < 0.5 ? B.ai(b) : choices[Math.floor(r() * choices.length)];
      const res = B.act(b, a); if (!res.ok) B.act(b, { type: 'defend' });
      const occ = new Set();
      for (const v of b.units) {
        assert.ok(v.n >= 0 && Number.isInteger(v.n) && v.n <= v.n0, 'n ' + v.n);
        if (v.n > 0) { assert.ok(v.top > 0 && v.top <= v.hp, 'top ' + v.top); const k = v.pos.c + ',' + v.pos.r; assert.ok(!occ.has(k), '重疊'); occ.add(k); assert.ok(!b.obstacles.includes(k), '站在障礙上'); }
      }
      if (b.round > 80) break;
    }
    assert.ok(b.over || b.round > 80, '沒結束 seed ' + s);
  }
});
t('core 整合：巡邏遭遇 → 自動戰鬥 → 結算（經驗、戰利品、部隊扣損）', () => {
  const st = C.newGame({ faction: 'heaven', heroName: 't', aptitude: '均衡發展', seed: 3 });
  st.army = [{ u: 'h1', n: 60 }, { u: 'h2', n: 20 }];
  const enc = C.makeEncounter(st, 'weak', 5); assert.ok(enc.stacks.length >= 1);
  const b = C.startBattle(st, enc, { seed: 11 }); B.auto(b);
  const r = C.finishBattle(st); assert.ok(r.ok);
  if (r.res.win) { assert.ok(r.res.xp >= 30); assert.ok(st.hero.xp > 0 || st.hero.lv > 1); }
  assert.deepStrictEqual(C.check(st), []); assert.strictEqual(st.battle, null);
});
t('戰後窗口：生命回歸只能用一次', () => {
  const st = C.newGame({ faction: 'heaven', heroName: 't', aptitude: '奧術鑽研', seed: 3 });
  st.hero.spells = ['dispel_dark', 'radiance', 'life_return']; st.hero.mana = 80;
  st.army = [{ u: 'h1', n: 10 }];
  st.lastBattle = { win: true, resWindow: true, resUsed: false, lost: [{ src: 0, uid: 'h1', name: '聖堂槍兵', lost: 8, left: 10 }] };
  const r = C.postBattleResurrect(st, 0); assert.ok(r.ok); assert.strictEqual(r.back, Math.min(8, Math.floor((40 + 20 * 4) / 10)));
  assert.strictEqual(C.postBattleResurrect(st, 0).ok, false);
});
console.log('battle_test：' + n + ' 項通過');
