// 地圖守軍檢查：每個據點 vs 「預定週數」的典型天堂部隊（電腦對電腦）
global.ARK = {};
const { loadCore } = require('../load');
const { core: C } = loadCore(); const W = ARK.world, B = ARK.battle;
const N = +process.argv[2] || 100, FAC = process.argv[3] || 'heaven';
const PFX = { heaven: 'h', undead: 'd', inferno: 'f', academy: 'a', sylvan: 's', dwarf: 'w', dungeon: 'k', horde: 'o', swamp: 'l', scholar: 'g' }[FAC];
const ARMIES = { 1: [['h1', 20]], 2: [['h1', 40], ['h2', 8]], 3: [['h1', 45], ['h2', 12]], 4: [['h1', 50], ['h2', 16]], 6: [['h1', 65], ['h2', 28], ['h3', 10], ['h4', 4]], 7: [['h1', 72], ['h2', 34], ['h3', 14], ['h4', 6]], 8: [['h1', 80], ['h2', 40], ['h3', 19], ['h4', 8]], 12: [['h1', 130], ['h2', 80], ['h3', 48], ['h4', 24], ['h5', 12]] };
const LV = { 1: 1, 2: 2, 3: 2, 4: 3, 6: 4, 7: 4, 8: 5, 12: 7 };
console.log('據點\t預定週\t勝率\t平均損失');
C.useMap({ faction: FAC });
for (const nd of C.data().map.nodes.filter(x => x.guard && (!process.env.NODE || x.id === process.env.NODE))) {
  let w = 0, loss = 0;
  for (let i = 0; i < N; i++) {
    const st = C.newGame({ faction: FAC, heroName: 's', aptitude: '均衡發展', seed: i + 1 });
    st.army = ARMIES[nd.week].map(([u, n]) => ({ u: PFX + u.slice(1), n })); st.hero.lv = LV[nd.week]; st.day = (nd.week - 1) * 7 + 1;
    st.hero.spells = C.spellsFor(st); st.hero.mana = C.maxManaOf(st);
    const v0 = C.armyValue(st); st.map.at = nd.id; W.fightNode(st); B.auto(st.battle);
    const r = C.finishBattle(st); if (r.res.win) { w++; loss += 1 - C.armyValue(st) / v0; }
  }
  console.log(`${nd.name}\t第${nd.week}週\t${Math.round(w / N * 100)}%\t${w ? Math.round(loss / w * 100) : '-'}%`);
}
