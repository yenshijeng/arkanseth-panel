// M14-3 外交測試：五級外交、贈禮、開戰申請、邊境哨站、敵對陣營派軍、同盟援軍、另一位異界者、AI 事件
global.ARK = {};
const assert = require('assert');
const B = require('../src/battle');
const { loadCore } = require('../tools/load');
const { core: C, data: D } = loadCore();
const X = ARK.diplo, S = ARK.siege, A = ARK.ai, W = ARK.world;
let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error('✗ ' + name); throw e; } };
const game = (f = 'dwarf', seed = 5) => C.newGame({ faction: f, heroName: '測', aptitude: '奧術鑽研', seed });
const toDay = (s, d) => { let ev = []; while (s.day < d && !s.pendingSiege) ev = ev.concat(C.endDay(s)); return ev; };
// 一路過日子，裂隙怪潮直接自動打掉（停在陣營軍）
const pass = (s, d) => { let ev = []; while (s.day < d) { if (s.pendingSiege === 'wave') { S.startSiege(s); if (s.battle) { B.auto(s.battle, 8000); C.finishBattle(s); } continue; } if (s.pendingSiege) break; ev = ev.concat(C.endDay(s)); } return ev; };
const blk = evs => '```arkanseth\n' + JSON.stringify({ protocol: 'arkanseth/v1', events: evs }) + '\n```';

t('開局關係：天堂對亡靈、地獄鎖在敵對；矮人對地下城冷淡；其他中立', () => {
  const h = game('heaven');
  assert.strictEqual(X.levelName(h, 'undead'), '敵對'); assert.strictEqual(X.levelName(h, 'inferno'), '敵對');
  assert.ok(X.locked(h, 'undead')); assert.strictEqual(X.change(h, 'undead', 50), 0);
  const d = game('dwarf');
  assert.strictEqual(X.levelName(d, 'dungeon'), '冷淡'); assert.strictEqual(X.levelName(d, 'academy'), '中立');
  assert.deepStrictEqual(X.neighbors(d), ['dungeon', 'scholar']);
});
t('贈禮：要在領地、每週一次、關係 +15，跨級時有事件', () => {
  const s = game(); s.res.gold = 9999;
  const r = X.gift(s, 'dungeon'); assert.ok(r.ok); assert.strictEqual(s.diplo.pts.dungeon, -10);
  assert.ok(r.events.some(e => e.type === 'diplo.level'), '冷淡→中立');
  assert.ok(!X.gift(s, 'dungeon').ok, '同週第二次');
  s.map.at = 'cross'; assert.ok(!X.gift(s, 'academy').ok, '不在領地');
});
t('關係每週往原本立場回：好感掉 3、仇恨退 1', () => {
  const s = game(); s.diplo.pts.academy = 30; s.diplo.pts.scholar = -50; toDay(s, 8); assert.strictEqual(s.diplo.pts.academy, 27); assert.strictEqual(s.diplo.pts.scholar, -49);
});
t('開戰申請：依關係決定天數；回覆後才有授權；攻打友邦扣聲望', () => {
  const s = game(); s.diplo.pts.dungeon = -80;
  const r = X.requestWar(s, 'dungeon'); assert.ok(r.ok); assert.strictEqual(r.days, 1); assert.strictEqual(r.chance, 1);
  assert.ok(!X.requestWar(s, 'scholar').ok, '一次只能一份');
  assert.ok(!X.warOn(s, 'dungeon'));
  const ev = C.endDay(s); assert.ok(ev.some(e => e.type === 'diplo.war')); assert.ok(X.warOn(s, 'dungeon'));
  const s2 = game(); s2.diplo.pts.scholar = 40; s2.rep = 10;
  const r2 = X.requestWar(s2, 'scholar'); assert.strictEqual(r2.days, 7); assert.strictEqual(s2.rep, 8);
});
t('邊境哨站：沒授權不能打；打下來關係 −40、每週產出', () => {
  const s = game(); const op = W.node('op1');
  assert.strictEqual(op.type, 'outpost'); assert.strictEqual(op.fac, 'dungeon');
  assert.ok(W.guarded(s, 'op1')); assert.ok(s.map.nodes.op1.guard.every(g => D.factions.dungeon.units.some(u => u.id === g.id)));
  s.map.at = 'op1';
  const r = W.fightNode(s); assert.ok(!r.ok); assert.match(r.err, /申請/);
  s.diplo.war.dungeon = s.day + 10;
  assert.ok(W.fightNode(s).ok); s.battle.units.filter(u => u.side === 1).forEach(u => { u.n = 0; }); s.battle.over = { winner: 0, reason: 'wipe' };
  const before = s.diplo.pts.dungeon, fr = C.finishBattle(s);
  assert.ok(s.map.nodes.op1.owned); assert.strictEqual(s.diplo.pts.dungeon, before - 40);
  assert.ok(fr.events.some(e => e.type === 'outpost.take'));
  assert.strictEqual(C.mineIncome(s).gold, 750); assert.strictEqual(C.mineIncome(s).ore, 150);
});
t('敵對鄰國派軍：第 8 週起排程、7 天前預警、英雄在城裡要親自守城', () => {
  const s = game(); s.diplo.pts.dungeon = -100;
  const ev = pass(s, 56);
  assert.ok(s.siege.raid); assert.strictEqual(s.siege.raid.fac, 'dungeon'); assert.strictEqual(s.siege.raid.week, 8);
  assert.ok(ev.some(e => e.type === 'raid.warn'));
  assert.strictEqual(s.pendingSiege, 'raid'); assert.match(S.threatName(s), /地下城軍/);
  assert.match(A.snapshot(s), /地下城軍正在攻城/);
  s.army = [{ u: 'w1', n: 150 }, { u: 'w3', n: 30 }];
  assert.ok(S.startSiege(s).ok); assert.strictEqual(s.battleCtx.threat, 'raid');
  assert.ok(s.battle.units.some(u => u.side === 1 && D.factions.dungeon.units.some(x => x.id === u.uid)));
  B.auto(s.battle, 8000); C.finishBattle(s);
  assert.ok(!s.siege.raid); assert.strictEqual(s.siege.history.slice(-1)[0].kind, 'raid');
  assert.match(A.battleReport(s), /地下城軍/);
});
t('關係改善到冷淡以上，派軍取消', () => {
  const s = game(); s.diplo.pts.dungeon = -100; pass(s, 50); assert.ok(s.siege.raid);
  s.diplo.pts.dungeon = -40; const ev = C.endDay(s);
  assert.ok(!s.siege.raid); assert.ok(ev.some(e => e.type === 'raid.cancel'));
});
t('英雄不在：駐軍自動迎戰陣營軍', () => {
  const s = game(); s.diplo.pts.dungeon = -100; pass(s, 55); s.map.at = 'cross';
  const f = C.fac(s); s.garrison = [{ u: f.units[0].id, n: 200 }, { u: f.units[4].id, n: 30 }]; s.town.def = { wall: 2, tower: 2, altar: 1 }; s.town.main = 5;
  const ev = C.endDay(s); assert.ok(ev.some(e => e.type === 'siege.auto' && /地下城軍/.test(e.text)));
  assert.ok(!s.pendingSiege && !s.siege.raid);
});
t('天堂只對固定死敵時，第 20 週才來、之後隔一次（20、28）', () => {
  const s = game('heaven'); assert.strictEqual(X.nextRaidWeek(s, 'undead'), 20); assert.strictEqual(X.nextRaidWeek(s, 'horde'), 8);
  s.day = 140; assert.strictEqual(X.nextRaidWeek(s, 'undead'), 28); assert.strictEqual(X.nextRaidWeek(s, 'horde'), 24);
});
t('同盟援軍：守城時多一隊盟軍，損失不扣自己的部隊', () => {
  const s = game(); S.ensure(s); s.diplo.pts.academy = 80; s.garrison = [{ u: C.fac(s).units[0].id, n: 30 }];
  const cb = S.createBattle(s, false, 3, 'wave');
  assert.ok(cb.aid && cb.aid.fac === 'academy'); assert.ok(cb.map.some(x => x.ally));
  const ally = cb.b.units.find(u => u.side === 0 && D.factions.academy.units.some(x => x.id === u.uid)); assert.ok(ally);
  S.applyLosses(s, cb, { lost: cb.map.map((x, i) => ({ src: i, lost: x.ally ? 5 : 0 })) });
  assert.strictEqual(s.garrison[0].n, 30);
});
t('另一位異界者：開局暗中選定；聲望到 30 才有傳聞', () => {
  const s = game(); assert.ok(['kaoru', 'hayate'].includes(s.other.who)); assert.notStrictEqual(s.other.fac, s.faction);
  assert.strictEqual(s.other.stage, 'hidden'); assert.doesNotMatch(A.snapshot(s), /神崎薰|宇宮颯|崛起得很快/);
  s.rep = 30; const ev = C.endDay(s); assert.ok(ev.some(e => e.type === 'other.rumor'));
  assert.match(A.snapshot(s), /崛起得很快/);
  // 名字只出現在「只給 AI 的資料」那句（讓 AI 相遇時寫對外貌），傳聞那行不寫名字
  const snap = A.snapshot(s); assert.doesNotMatch(snap.split('\n').find(l => l.startsWith('傳聞')), new RegExp(s.other.name)); assert.match(snap, new RegExp('只給 AI 的資料：他是' + s.other.name));
});
t('AI 事件 meet、bond：要有傳聞、要引句、三天一次；宇宮颯決裂就宣戰', () => {
  let s = game(); s.other.who = 'hayate'; s.other.name = '宇宮颯'; s.other.fac = 'horde';
  const reply = '你在人群裡看見他胸前那圈淡淡的亮光。';
  let o = A.process(s, blk([{ type: 'meet', quote: '胸前那圈淡淡的亮光' }]), reply, 'm1');
  assert.strictEqual(o.rejected.length, 1, '沒有傳聞不能相遇');
  s.other.stage = 'rumor';
  o = A.process(s, blk([{ type: 'meet', quote: '胸前那圈淡淡的亮光' }]), reply, 'm2');
  assert.ok(s.other.met); assert.match(A.snapshot(s), /另一位異界者：宇宮颯/);
  o = A.process(s, blk([{ type: 'bond', dir: -1, quote: '胸前那圈淡淡的亮光' }]), reply, 'm3');
  assert.match(o.rejected[0].why, /頻繁/);
  s.day += 3;
  o = A.process(s, blk([{ type: 'bond', dir: -1, quote: '胸前那圈淡淡的亮光' }]), reply, 'm4');
  assert.strictEqual(s.other.rel, -1); assert.strictEqual(X.levelName(s, 'horde'), '敵對');
});
t('AI 事件 diplo：每週最多 2 次、要引句、固定死敵不變', () => {
  const s = game(); const reply = '博林的使者拍著桌子大笑，說這筆生意做得痛快。';
  const q = '說這筆生意做得痛快';
  let o = A.process(s, blk([{ type: 'diplo', faction: '學者共和', dir: 1, quote: q }, { type: 'diplo', faction: '魔法學院', dir: 1, quote: q }, { type: 'diplo', faction: '沼澤', dir: 1, quote: q }]), reply, 'd1');
  assert.strictEqual(o.auto.length, 2); assert.match(o.rejected[0].why, /上限/);
  assert.strictEqual(s.diplo.pts.scholar, 20);
  o = A.process(s, blk([{ type: 'diplo', faction: '部落', dir: -1, quote: '完全對不上的一句話喔' }]), reply, 'd2');
  assert.strictEqual(o.rejected.length, 1);
  const h = game('heaven'); o = A.process(h, blk([{ type: 'diplo', faction: '亡靈王國', dir: 1, quote: q }]), reply, 'd3');
  assert.match(o.rejected[0].why, /死敵/);
});
t('快照有外交行與邊境鄰國', () => {
  const s = game(); assert.match(A.snapshot(s), /外交：.*地下城冷淡.*｜邊境鄰國：地下城、學者共和/);
});
console.log('diplo_test: ' + n + ' passed');
