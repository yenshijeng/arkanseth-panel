// M14-4 終局測試：歸途裂隙浮現、歸途之影、回家的四種結果、宇宮颯親征與處置、AI homeward
global.ARK = {};
const assert = require('assert');
const B = require('../src/battle');
const { loadCore } = require('../tools/load');
const { core: C, data: D } = loadCore();
const X = ARK.diplo, S = ARK.siege, A = ARK.ai, W = ARK.world, E = ARK.endgame;
let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error('✗ ' + name); throw e; } };
const game = (f = 'dwarf') => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed: 5 });
const blk = evs => '```arkanseth\n' + JSON.stringify({ protocol: 'arkanseth/v1', events: evs }) + '\n```';
const win = s => { s.battle.units.filter(u => u.side === 1).forEach(u => { u.n = 0; }); s.battle.over = { winner: 0, reason: 'wipe' }; return C.finishBattle(s); };
const opened = (o = {}) => { const s = game(); s.rep = 100; s.hero.lv = 15; C.endDay(s); s.army = [{ u: 'w7', n: 20 }]; Object.assign(s.other, { met: true, stage: 'met', rel: 2 }, o); return s; };

t('條件未到：歸途裂隙看不見、走不到，快照不提', () => {
  const s = game(); s.rep = 100; s.hero.lv = 14; C.endDay(s);
  assert.ok(!s.endgame.open); assert.ok(!W.visible(s, 'rift')); assert.strictEqual(W.path(s, 'home', 'rift'), null);
  assert.doesNotMatch(A.snapshot(s), /歸途裂隙：/);
});
t('傳奇英雄＋15 級：座標浮現、地圖多一個節點', () => {
  const s = game(); s.rep = 100; s.hero.lv = 15; const ev = C.endDay(s);
  assert.ok(ev.some(e => e.type === 'end.open')); assert.ok(W.visible(s, 'rift')); assert.ok(W.path(s, 'home', 'rift'));
  assert.match(A.snapshot(s), /歸途裂隙：座標已經出現/);
});
t('歸途之影：盟約時另一位異界者帶兵助戰，盟軍損失不算自己的', () => {
  const s = opened(); s.map.at = 'rift';
  const r = W.fightNode(s); assert.ok(r.ok); assert.ok(r.ally);
  assert.ok(s.battle.units.some(u => u.side === 1 && u.uid === 'n_shadow'));
  const ally = s.battle.units.find(u => u.side === 0 && u.uid === r.ally.id); assert.ok(ally); ally.n = 1;
  win(s); assert.ok(s.endgame.bossDown); assert.deepStrictEqual(s.army.map(x => x.u), ['w7']);
});
t('一起回家：盟約、神崎薰（一定想回家）→ 終章', () => {
  const s = opened({ who: 'kaoru', name: '神崎薰' }); s.map.at = 'rift'; W.fightNode(s); win(s);
  assert.strictEqual(E.pathState(s).kind, 'both');
  const r = E.choose(s, 'go'); assert.ok(r.ok); assert.strictEqual(s.gameOver.reason, 'home'); assert.strictEqual(s.endgame.ending, 'together');
  assert.match(E.endingText(s), /一起穿過/);
});
t('留下：對方獨自回家、裂隙關上、遊戲繼續', () => {
  const s = opened({ who: 'kaoru', name: '神崎薰' }); s.map.at = 'rift'; W.fightNode(s); win(s);
  E.choose(s, 'stay'); assert.ok(!s.gameOver); assert.ok(s.other.gone); assert.ok(s.endgame.closed);
});
t('宇宮颯還不想回家：只能獨自回家或一起留下；AI homeward 之後就能一起走', () => {
  const s = opened({ who: 'hayate', name: '宇宮颯' }); s.map.at = 'rift'; W.fightNode(s); win(s);
  assert.strictEqual(E.pathState(s).kind, 'solo');
  const reply = '他望著遠方說，如果有路，他想回去看看家人。';
  const o = A.process(s, blk([{ type: 'homeward', quote: '如果有路，他想回去看看家人' }]), reply, 'h1');
  assert.strictEqual(o.auto.length, 1); assert.strictEqual(E.pathState(s).kind, 'both');
});
t('還沒到盟約：路徑算不出來，裂隙開著，之後可以再來', () => {
  const s = opened({ rel: 1, who: 'kaoru', name: '神崎薰' }); s.map.at = 'rift'; W.fightNode(s); win(s);
  assert.strictEqual(E.pathState(s).kind, 'wait'); assert.ok(!s.endgame.closed); assert.ok(!E.choose(s, 'go').ok);
  s.other.rel = 2; assert.strictEqual(E.pathState(s).kind, 'both');
});
t('決裂：打倒歸途之影後裂隙永久關閉', () => {
  const s = opened({ rel: -1 }); s.map.at = 'rift'; W.fightNode(s); win(s);
  assert.ok(s.endgame.closed); assert.match(A.snapshot(s), /永久關閉/);
});
t('宇宮颯決裂 → 親自領軍攻城；守住後由玩家處置', () => {
  const s = game(); Object.assign(s.other, { who: 'hayate', name: '宇宮颯', fac: 'scholar', met: true, stage: 'met', rel: 0, lastBond: -99 });
  const ev = []; X.setRel(s, -1, ev, '背叛');
  assert.ok(s.other.vendetta); assert.ok(ev.some(e => e.type === 'other.vendetta')); assert.strictEqual(X.levelName(s, 'scholar'), '敵對');
  while (!s.siege.raid) C.endDay(s);
  assert.strictEqual(s.siege.raid.leader, '宇宮颯'); assert.strictEqual(s.siege.raid.fac, 'scholar');
  while (s.pendingSiege !== 'raid') { if (s.pendingSiege) { S.startSiege(s); if (s.battle) win(s); continue; } C.endDay(s); }
  assert.match(S.threatName(s), /宇宮颯率領的學者共和軍/);
  s.army = [{ u: 'w1', n: 50 }]; S.startSiege(s); win(s);
  assert.ok(s.other.captive); assert.ok(!s.other.vendetta); assert.match(A.snapshot(s), /宇宮颯被俘/);
  const r = E.judge(s, true); assert.ok(r.ok); assert.strictEqual(s.other.alive, false);
});
t('放走宇宮颯：活著、他的陣營關係 +30', () => {
  const s = game(); Object.assign(s.other, { who: 'hayate', name: '宇宮颯', fac: 'scholar', met: true, captive: true, rel: -1 });
  s.diplo.pts.scholar = -70; E.judge(s, false); assert.ok(s.other.alive); assert.strictEqual(s.diplo.pts.scholar, -40);
});
t('攻下宇宮颯陣營的哨站也會讓他來算帳', () => {
  const s = game(); Object.assign(s.other, { who: 'hayate', name: '宇宮颯', fac: 'scholar', met: true, stage: 'met' });
  s.map.at = 'op2'; s.diplo.war.scholar = s.day + 20; W.fightNode(s); win(s);
  assert.ok(s.other.vendetta);
});
t('死掉的異界者：裂隙關閉；AI 不能用事件讓人死', () => {
  const s = opened(); s.other.alive = false; assert.strictEqual(E.pathState(s).kind, 'closed');
  const o = A.process(s, blk([{ type: 'death', quote: '他倒下了不再起來' }]), '他倒下了不再起來。', 'x');
  assert.match(o.rejected[0].why, /白名單/);
});
console.log('endgame_test: ' + n + ' passed');
