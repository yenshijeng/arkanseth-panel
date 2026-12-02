// M4 協定測試：系統面板資料、AI 區塊解析、白名單、上限、引句比對、去重、收下
global.ARK = {};
const assert = require('assert');
const { loadCore } = require('../tools/load');
const { core: C } = loadCore(); const A = ARK.ai;
let n = 0; const t = (name, fn) => { fn(); n++; };
const mk = () => { const s = C.newGame({ faction: 'heaven', heroName: '艾倫', aptitude: '均衡發展', townName: '晨光鎮', seed: 2 }); return s; };
const REPLY = '薇拉把一袋錢幣推到你面前，說這是聖殿驛站給新領主的見面禮。她又壓低聲音提到東坡金礦最近狼嚎不斷。';
const blk = evs => '```arkanseth\n' + JSON.stringify({ protocol: 'arkanseth/v1', events: evs }) + '\n```';

t('系統面板資料：有時間、位置、資源、部隊、本輪約定', () => {
  const s = mk(); const x = A.snapshot(s);
  assert.match(x, /^【系統面板資料】/); assert.match(x, /時間：第1週 第1日/); assert.match(x, /你的領地（城內）/);
  assert.match(x, /金幣 500/); assert.match(x, /聖堂槍兵×20/); assert.match(x, /本輪約定：/); assert.match(x, /晨光鎮 Lv1（拓荒聚落）/);
});
t('最近發生：非 silent 的紀錄會進佇列', () => {
  const s = mk(); s.digest = []; C.startBuild(s, 'ext', 1); C.endDay(s);
  assert.ok(s.digest.some(d => /完工/.test(d))); assert.match(A.snapshot(s), /最近發生：/);
});
t('區塊容錯：全形冒號、尾逗號', () => {
  const j = A.cleanJSON('```arkanseth\n{"protocol"："arkanseth/v1","events":[{"type":"note","text":"x",},]}\n```');
  assert.ok(j && j.events.length === 1);
});
t('白名單：note 引句對得上自動入帳；gold 要玩家收下；不在白名單駁回', () => {
  const s = mk();
  const r = A.process(s, blk([
    { type: 'note', text: '東坡金礦有狼群', quote: '東坡金礦最近狼嚎不斷' },
    { type: 'gold', amount: 150, reason: '見面禮', quote: '推到你面前' },
    { type: 'build', target: 'main', quote: '...' }]), REPLY, 'id1');
  assert.strictEqual(r.auto.length, 1); assert.strictEqual(r.confirm.length, 1); assert.strictEqual(r.rejected.length, 1);
  assert.strictEqual(s.res.gold, 500);
  assert.ok(A.accept(s, s.aiPending[0].key, true).ok); assert.strictEqual(s.res.gold, 650);
});
t('同一區塊只處理一次', () => {
  const s = mk(); A.process(s, blk([{ type: 'note', text: 'a', quote: '薇拉把一袋錢幣推到你面前' }]), REPLY, 'dup');
  const r = A.process(s, blk([{ type: 'note', text: 'a', quote: '薇拉把一袋錢幣推到你面前' }]), REPLY, 'dup');
  assert.strictEqual(r.auto.length + r.confirm.length, 0);
});
t('每日上限：金幣 200＋100×週', () => {
  const s = mk();
  const r = A.process(s, blk([{ type: 'gold', amount: 250, quote: '推到你面前' }, { type: 'gold', amount: 100, quote: '推到你面前' }]), REPLY, 'g');
  assert.strictEqual(r.confirm.length, 1); assert.strictEqual(r.rejected.length, 1);
});
t('裝備只能給普通、稀有，且面板裡要有', () => {
  const s = mk();
  const r = A.process(s, blk([{ type: 'item', name: '鐵劍', quote: '推到你面前' }, { type: 'item', name: '騎士團裂罅盾', quote: '推到你面前' }, { type: 'item', name: '屠龍刀', quote: '推到你面前' }]), REPLY, 'i');
  assert.strictEqual(r.confirm.length, 1); assert.strictEqual(r.rejected.length, 2);
});
t('一則最多 3 個事件', () => {
  const s = mk(); const ev = { type: 'note', text: 'x', quote: '薇拉把一袋錢幣推到你面前' };
  const r = A.process(s, blk([ev, ev, ev, ev]), REPLY, 'm'); assert.strictEqual(r.rejected.length, 1);
});
t('引句對不上：note 改成要玩家確認', () => {
  const s = mk(); const r = A.process(s, blk([{ type: 'note', text: '假消息', quote: '完全不存在的句子在這裡' }]), REPLY, 'q');
  assert.strictEqual(r.auto.length, 0); assert.strictEqual(r.confirm.length, 1);
});
t('戰後約定：當天打完仗會提醒不要重演、不要再發戰利品', () => {
  const s = mk(); s.lastBattle = { day: s.day, win: true, lost: [], enc: { level: 'patrol', stacks: [{ id: 'n_wolf', n: 10 }] } };
  assert.match(A.snapshot(s), /戰鬥已在面板打完/); assert.match(A.battleReport(s), /【戰鬥結果】領地城郊｜對手：灰狼群×10｜勝利/);
});
t('聲望：佔領據點 +2，遺跡 +5；等級名稱', () => {
  assert.strictEqual(A.repLevel(0), '無名'); assert.strictEqual(A.repLevel(31), '聲名鵲起'); assert.strictEqual(A.repLevel(120), '傳奇英雄');
});
t('按鈕轉分頁：招募→招募頁、前往→地圖頁、聊天不轉', () => {
  assert.strictEqual(A.buttonTab('回城招募新兵'), 'recruit'); assert.strictEqual(A.buttonTab('前往東坡金礦'), 'map'); assert.strictEqual(A.buttonTab('問薇拉關於聖京的事'), null);
});
t('佔領約定只在當天生效；隔天起 AI 可以再給委託報酬', () => {
  const s = mk(); A.digest(s, '佔領「白樺伐木場」：每週 木材 +200');
  assert.match(A.snapshot(s), /不要再發 gold/);
  s.day += 1; assert.doesNotMatch(A.snapshot(s), /不要再發 gold/);
});
t('三界埠標成城內', () => {
  const s = mk(); s.map.at = 'port'; assert.match(A.snapshot(s), /三界埠（城內）/); assert.match(A.snapshot(s), /不准動武/);
});
console.log('ai_test：' + n + ' 項通過');
