// 核心規則單元測試
const assert = require('assert');
const { loadCore } = require('../tools/load');
const { core: C } = loadCore();
let n = 0; function t(name, fn) { fn(); n++; }
const mk = () => C.newGame({ faction: 'heaven', heroName: '測試', aptitude: '運籌帷幄', townName: '晨光鎮' });

t('開局配置照規則 36', () => {
  const s = mk();
  assert.deepStrictEqual(s.res, { gold: 500, wood: 200, ore: 200, rare: 50 });
  assert.strictEqual(s.town.main, 1); assert.strictEqual(s.town.dwell[1].built, true); assert.strictEqual(s.town.dwell[2].built, false);
  assert.deepStrictEqual(s.army, [{ u: 'h1', n: 20 }]); assert.strictEqual(s.avail[1], 0);
});
t('開局就有第一個主修法術；法力＝知識×10＋等級×5', () => {
  const s = mk(); assert.deepStrictEqual(s.hero.spells, ['dispel_dark']); assert.strictEqual(s.hero.mana, 4 * 10 + 5);
});
t('屬性超過上限會擋', () => {
  assert.throws(() => C.newGame({ faction: 'heaven', attrs: { atk: 5, def: 3, pow: 1, know: 1 } }));
  assert.throws(() => C.newGame({ faction: 'heaven', attrs: { atk: 3, def: 3, pow: 1, know: 1 } }));
});
t('主城升 2 級成本（v0.3 經濟）', () => {
  const s = mk(); const b = C.buildInfo(s, 'main');
  assert.deepStrictEqual(b.cost, { gold: 1000, wood: 200, ore: 200, rare: 20 }); assert.strictEqual(b.days, 2);
  assert.strictEqual(b.ok, false); // 金幣只有 500
});
t('第 N 階兵種建築需要主城 Lv N', () => {
  const s = mk(); s.res = { gold: 9999, wood: 999, ore: 999, rare: 999 };
  const b = C.buildInfo(s, 'dwell', 2); assert.strictEqual(b.ok, false); assert.match(b.reason, /主城需達 Lv2/);
  assert.deepStrictEqual(b.cost, { gold: 800, wood: 160, ore: 160, rare: 16 }); assert.strictEqual(b.days, 3);
  s.town.main = 2; assert.strictEqual(C.buildInfo(s, 'dwell', 2).ok, true);
});
t('擴建＝50% 成本，工期取整', () => {
  const s = mk(); const b = C.buildInfo(s, 'ext', 1);
  assert.deepStrictEqual(b.cost, { gold: 100, wood: 20, ore: 20, rare: 2 }); assert.strictEqual(b.days, 1);
});
t('工地一次一件、開工扣錢、到期完工', () => {
  const s = mk(); assert.ok(C.startBuild(s, 'ext', 1).ok);
  assert.strictEqual(s.res.gold, 400);
  assert.strictEqual(C.buildInfo(s, 'lumber').ok, false);
  assert.strictEqual(s.town.dwell[1].ext, false);
  const ev = C.endDay(s); assert.strictEqual(s.town.dwell[1].ext, true); assert.ok(ev.some(e => e.type === 'build.done'));
});
t('第 7 天結束時週結算：產出與名額（擴建 ×1.5 捨去）', () => {
  const s = mk(); s.town.dwell[1].ext = true; s.town.dwell[2].built = true;
  for (let i = 0; i < 6; i++) C.endDay(s);
  assert.strictEqual(s.res.gold, 500);
  const ev = C.endDay(s);
  assert.strictEqual(s.day, 8); assert.ok(ev.some(e => e.type === 'week'));
  assert.deepStrictEqual(s.res, { gold: 3500, wood: 500, ore: 500, rare: 100 });
  assert.strictEqual(s.avail[1], 15); assert.strictEqual(s.avail[2], 8);
});
t('招募：名額、價格、合併同兵種', () => {
  const s = mk(); s.avail[1] = 10;
  assert.strictEqual(C.recruit(s, 1, false, 11).ok, false);
  assert.ok(C.recruit(s, 1, false, 10).ok); assert.strictEqual(s.res.gold, 350); assert.deepStrictEqual(s.army, [{ u: 'h1', n: 30 }]);
  assert.strictEqual(s.avail[1], 0);
});
t('升級兵種價格 ×1.3（取整到 5），稀有資源無條件進位', () => {
  assert.deepStrictEqual(C.priceOf(1, true), { gold: 20, rare: 0 });
  assert.deepStrictEqual(C.priceOf(4, true), { gold: 130, rare: 2 });
  assert.deepStrictEqual(C.priceOf(7, true), { gold: 780, rare: 11 });
});
t('升級需擴建；部分升級會分成兩隊', () => {
  const s = mk(); assert.strictEqual(C.upgradeStack(s, 0, 5).ok, false);
  s.town.dwell[1].ext = true; assert.ok(C.upgradeStack(s, 0, 5).ok);
  assert.deepStrictEqual(s.army, [{ u: 'h1', n: 15 }, { u: 'h1u', n: 5 }]); assert.strictEqual(s.res.gold, 475);
  assert.ok(C.upgradeStack(s, 0, 15).ok); assert.deepStrictEqual(s.army, [{ u: 'h1u', n: 20 }]);
});
t('市場匯率 1 礦＝2 木＝5 金；稀有只能賣', () => {
  const s = mk();
  assert.strictEqual(C.tradeQuote(s, 'ore', 'gold', 10).get, 50);
  assert.strictEqual(C.tradeQuote(s, 'ore', 'wood', 10).get, 20);
  assert.strictEqual(C.tradeQuote(s, 'wood', 'ore', 10).get, 5);
  assert.strictEqual(C.tradeQuote(s, 'gold', 'ore', 12).get, 2);
  assert.strictEqual(C.tradeQuote(s, 'rare', 'gold', 5).get, 100);
  assert.strictEqual(C.tradeQuote(s, 'gold', 'rare', 100).ok, false);
});
t('資源建築等級不能超過主城', () => {
  const s = mk(); s.res.gold = 999; s.res.ore = 999;
  const b = C.buildInfo(s, 'lumber'); assert.strictEqual(b.ok, false); assert.match(b.reason, /主城需達 Lv2/);
});
t('存檔檢查', () => { const s = mk(); assert.deepStrictEqual(C.check(s), []); s.res.gold = -1; assert.ok(C.check(s).length); });
console.log('core_test：' + n + ' 項通過');
