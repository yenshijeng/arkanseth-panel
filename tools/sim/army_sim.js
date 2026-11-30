// 部隊對戰模擬：天堂各週典型部隊 vs 四種強度的野外遭遇（雙方都由電腦操作）
// 看勝率與「部隊價值損失％」，用來校正遭遇強度（core.LEVELS）
global.ARK = {};
require('../../src/battle');
const { loadCore } = require('../load');
const { core: C } = loadCore();
const N = +process.argv[2] || 150;
const ARMIES = {
  4: [['h1', 50], ['h2', 16]],
  8: [['h1', 80], ['h2', 40], ['h3', 19], ['h4', 8]],
  12: [['h1', 130], ['h2', 80], ['h3', 48], ['h4', 24], ['h5', 12]],
  16: [['h1', 142], ['h2', 96], ['h3', 72], ['h4', 40], ['h5', 24], ['h6', 8]],
  20: [['h1u', 160], ['h2u', 120], ['h3u', 90], ['h4', 50], ['h5', 34], ['h6', 14], ['h7', 4]]
};
const lv = { 4: 3, 8: 5, 12: 7, 16: 9, 20: 11 };
console.log('週\t強度\t勝率\t平均損失（勝場）\t最大損失');
for (const w of Object.keys(ARMIES)) {
  for (const level of ['weak', 'normal', 'strong', 'deadly']) {
    let wins = 0, lossSum = 0, lossMax = 0;
    for (let i = 0; i < N; i++) {
      const st = C.newGame({ faction: 'heaven', heroName: 'sim', aptitude: '均衡發展', seed: i + 1 });
      st.day = (w - 1) * 7 + 1;
      st.army = ARMIES[w].map(([u, n]) => ({ u, n }));
      const L = lv[w]; st.hero.lv = L; st.hero.atk += Math.floor((L - 1) / 4); st.hero.def += Math.floor((L - 1) / 4); st.hero.pow += Math.floor((L - 1) / 4); st.hero.know += Math.floor((L - 1) / 4);
      st.hero.spells = C.spellsFor(st); st.hero.mana = C.maxMana(st.hero);
      const v0 = C.armyValue(st);
      const enc = C.makeEncounter(st, level, i * 97 + w * 13 + 1);
      const b = C.startBattle(st, enc, { seed: i * 7919 + 17 });
      ARK.battle.auto(b);
      const r = C.finishBattle(st);
      if (r.res.win) { wins++; const loss = 1 - C.armyValue(st) / v0; lossSum += loss; lossMax = Math.max(lossMax, loss); }
    }
    console.log(`${w}\t${C.LEVELS[level].name}\t${Math.round(wins / N * 100)}%\t${wins ? Math.round(lossSum / wins * 100) : '-'}%\t${Math.round(lossMax * 100)}%`);
  }
}
