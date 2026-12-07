// M15 見聞測試：人物建檔、行囊、線索、被提到才補資料
global.ARK = {};
const assert = require('assert');
require('../src/battle');
const { loadCore } = require('../tools/load');
const { core: C, data: D } = loadCore();
const A = ARK.ai, P = ARK.people;
let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error('✗ ' + name); throw e; } };
const game = (f = 'heaven') => C.newGame({ faction: f, heroName: '測試者', aptitude: '奧術鑽研', seed: 3 });
const blk = evs => '```arkanseth\n' + JSON.stringify({ protocol: 'arkanseth/v1', events: evs }) + '\n```';

t('開局就有薇拉，帶立繪、標成固定人物', () => {
  const s = game(); assert.ok(s.people['薇拉'] && s.people['薇拉'].fixed && s.people['薇拉'].img);
});
t('npc：名字出現在正文才記，身分、陣營、所在地、打算都記下', () => {
  const s = game(), reply = '鐵匠老約翰擦了擦汗：「北邊的礦坑最近不太平。」';
  const r = A.process(s, blk([{ type: 'npc', name: '老約翰', who: '領地鐵匠', faction: '天堂', where: '領地', plan: '想去北礦坑找兒子', desc: '左臂有燙傷疤' }]), reply, 'a1');
  assert.strictEqual(r.auto.length, 1); assert.ok(r.auto[0].record);
  const p = s.people['老約翰']; assert.strictEqual(p.who, '領地鐵匠'); assert.strictEqual(p.fac, 'heaven'); assert.strictEqual(p.plan, '想去北礦坑找兒子');
  const r2 = A.process(s, blk([{ type: 'npc', name: '瑪莎', who: '酒館老闆' }]), reply, 'a2');
  assert.strictEqual(r2.auto.length, 0); assert.match(r2.rejected[0].why, /正文裡沒有/);
});
t('紀錄事件不佔 3 個獎勵事件的名額，自己最多 4 個', () => {
  const s = game(), reply = '甲乙丙丁戊五人都在場，商人把一袋錢推到你面前。';
  const evs = ['甲', '乙', '丙', '丁', '戊'].map(x => ({ type: 'npc', name: x + '某', who: '路人' }));
  const r0 = A.process(s, blk(evs), '甲某乙某丙某丁某戊某都在場', 'b0');
  assert.strictEqual(r0.auto.length, 4); assert.strictEqual(r0.rejected.length, 1);
  const r = A.process(s, blk([{ type: 'gold', amount: 50, quote: '商人把一袋錢推到你面前' }, { type: 'xp', amount: 10, quote: '商人把一袋錢推到你面前' }, { type: 'rep', amount: 1, quote: '商人把一袋錢推到你面前' }, { type: 'npc', name: '甲某', where: '酒館' }]), reply + '甲某', 'b1');
  assert.strictEqual(r.auto.length, 4);
});
t('另一位異界者、歸途之影、玩家自己不收', () => {
  const s = game(), reply = '神崎薰、宇宮颯、歸途之影、測試者';
  const r = A.process(s, blk([{ type: 'npc', name: '神崎薰' }, { type: 'npc', name: '宇宮颯' }, { type: 'npc', name: '歸途之影' }, { type: 'npc', name: '測試者' }]), reply, 'c1');
  assert.strictEqual(r.auto.length, 0); assert.strictEqual(Object.keys(s.people).length, 1);
});
t('世界書英雄用簡稱也對到固定資料', () => {
  const s = game(), reply = '涅菈靠在柱子上冷冷看著你。';
  A.process(s, blk([{ type: 'npc', name: '涅菈', who: '亂寫的身分', where: '三界埠' }]), reply, 'd1');
  const p = s.people['涅菈・蛛語']; assert.ok(p && p.fixed && p.img); assert.match(p.who, /地下城/); assert.strictEqual(p.where, '三界埠');
});
t('keep／lose：劇情物品進出行囊；裝備名稱擋下', () => {
  const s = game(), reply = '她把一封密信和一把鐵劍塞給你。';
  let r = A.process(s, blk([{ type: 'keep', name: '密信', desc: '封蠟印著黑蜘蛛', from: '涅菈' }, { type: 'keep', name: '鐵劍' }]), reply, 'e1');
  assert.strictEqual(s.keeps.length, 1); assert.match(r.rejected[0].why, /item/);
  r = A.process(s, blk([{ type: 'lose', name: '密信' }]), '你把密信交了出去', 'e2');
  assert.strictEqual(s.keeps.length, 0);
});
t('clue：新線索、進展、結案', () => {
  const s = game();
  A.process(s, blk([{ type: 'clue', name: '失蹤的礦工', stage: '開始', text: '北礦坑三天沒人回來' }]), 'x', 'f1');
  A.process(s, blk([{ type: 'clue', name: '失蹤的礦工', stage: '找到腳印' }]), 'x', 'f2');
  assert.strictEqual(s.clues[0].stage, '找到腳印'); assert.strictEqual(s.clues[0].text, '北礦坑三天沒人回來');
  A.process(s, blk([{ type: 'clue', name: '失蹤的礦工', done: true }]), 'x', 'f3');
  assert.ok(s.clues[0].done);
});
t('快照：人物動向（含打算）、行囊、進行中的線索', () => {
  const s = game();
  A.process(s, blk([{ type: 'npc', name: '老約翰', where: '北礦坑', plan: '找兒子' }, { type: 'keep', name: '銀鑰匙' }, { type: 'clue', name: '失蹤的礦工', stage: '開始' }]), '老約翰給你銀鑰匙', 'g1');
  const snap = A.snapshot(s);
  assert.match(snap, /人物動向.*老約翰＠北礦坑；找兒子/); assert.match(snap, /行囊.*銀鑰匙/); assert.match(snap, /線索：失蹤的礦工（開始）/);
});
t('被提到才補：命中名字、3 回合內不重送', () => {
  const s = game();
  A.process(s, blk([{ type: 'npc', name: '老約翰', who: '鐵匠', desc: '左臂燙傷' }]), '老約翰', 'h1');
  let hit = P.recallFor(s, '我去找老約翰');
  assert.strictEqual(hit.length, 1); assert.match(hit[0].l, /鐵匠/);
  P.consumed(s, hit.map(h => h.k));
  assert.strictEqual(P.recallFor(s, '老約翰在嗎').length, 0);
  P.consumed(s, []); P.consumed(s, []); assert.strictEqual(P.recallFor(s, '老約翰在嗎').length, 0); P.consumed(s, []);
  assert.strictEqual(P.recallFor(s, '老約翰在嗎').length, 1);
});
t('舊存檔沒有 people 也能用', () => {
  const s = game(); delete s.people; delete s.keeps; delete s.clues; delete s.recall;
  assert.ok(A.snapshot(s)); assert.ok(Array.isArray(P.pool(s))); assert.ok(s.people['薇拉']);
});
t('載入器 v1.1 的 recall 和面板規則一致', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../loader/loader_host_v1.1.js'), 'utf8');
  const fn = new Function(src.match(/function recall[\s\S]*?\n/)[0] + 'return recall;')();
  const s = game(); A.process(s, blk([{ type: 'npc', name: '老約翰', who: '鐵匠' }, { type: 'keep', name: '銀鑰匙' }]), '老約翰銀鑰匙', 'i1');
  const r = fn({ pool: P.pool(s), mx: 6 }, '拿 銀鑰匙 給老約翰看');
  assert.deepStrictEqual(r.keys.sort(), ['k:銀鑰匙', 'p:老約翰']); assert.match(r.txt, /相關人物（玩家這則提到的/);
});
t('線索名帶「的」時，只說前半段也補得到', () => {
  const s = game(); A.process(s, blk([{ type: 'clue', name: '灰岩礦坑的青白光', stage: '聽聞' }]), 'x', 'j1');
  assert.strictEqual(P.recallFor(s, '那兩個看到灰岩礦坑青白光的孩子').length, 1);
  P.consumed(s, []); P.consumed(s, []); P.consumed(s, []);
  assert.strictEqual(P.recallFor(s, '我要去灰岩礦坑').length, 1);
});
t('檢查名字與 quote 時扣掉區塊本身；物品名只要主體名詞出現', () => {
  const s = game(), body = '他拎出一盞提燈——銅的，巴掌大。';
  const b = blk([{ type: 'keep', name: '銅製提燈' }, { type: 'npc', name: '瑪莎' }, { type: 'gold', amount: 30, quote: '瑪莎塞給你一袋錢' }]);
  const r = A.process(s, b, body + b.replace(/```arkanseth|```/g, ''), 'k1');
  assert.strictEqual(s.keeps.length, 1); assert.ok(!s.people['瑪莎']); assert.strictEqual(r.confirm.length, 1);
});
t('物品只說主體名詞（提燈）也補得到', () => {
  const s = game(); A.process(s, blk([{ type: 'keep', name: '銅製提燈', desc: '燈罩有裂' }]), '銅製提燈', 'l1');
  assert.strictEqual(P.recallFor(s, '把那盞提燈拿給他看').length, 1);
});
console.log('people_test: ' + n + ' passed');
