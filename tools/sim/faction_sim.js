// 陣營對戰模擬：兩個陣營用同樣花費（同階同數量）的典型部隊互打，雙方都有同等級英雄、都由電腦操作
// 用法：node tools/sim/faction_sim.js [場數=200] [陣營A=heaven] [陣營B=undead]
global.ARK = {};
const B = require('../../src/battle');
const { loadCore } = require('../load');
const { core: C, data: D } = loadCore();
if (process.env.NOVS) { for (const f of Object.values(D.factions)) { if (f.trait) delete f.trait.vsTag; f.units.forEach(u => { delete u.abil.vsTag; }); } D.spells.spells.forEach(s => { delete s.vsTag; }); }
const N = +process.argv[2] || 200, FA = process.argv[3] || 'heaven', FB = process.argv[4] || 'undead';
// 依週數的典型部隊（階, 是否升級, 數量）——與 army_sim 的天堂部隊同規模
const ARMIES = {
  4: [[1, 0, 50], [2, 0, 16]],
  8: [[1, 0, 80], [2, 0, 40], [3, 0, 19], [4, 0, 8]],
  12: [[1, 0, 130], [2, 0, 80], [3, 0, 48], [4, 0, 24], [5, 0, 12]],
  16: [[1, 0, 142], [2, 0, 96], [3, 0, 72], [4, 0, 40], [5, 0, 24], [6, 0, 8]],
  20: [[1, 1, 160], [2, 1, 120], [3, 1, 90], [4, 0, 50], [5, 0, 34], [6, 0, 14], [7, 0, 4]]
};
const LV = { 4: 3, 8: 5, 12: 7, 16: 9, 20: 11 };
function side(fid, w) {
  const f = D.factions[fid];
  const stacks = ARMIES[w].map(([t, up, n]) => ({ def: f.units.find(u => u.tier === t && !!u.up === !!up), n, traitVs: f.trait && f.trait.vsTag, spdBonus: process.env.NOSPD ? 0 : ((f.trait && f.trait.speed) || 0) }));
  const L = LV[w], bump = Math.floor((L - 1) / 4), un = D.rules.spellUnlock;
  const spells = f.spells.filter((id, i) => L >= un[i]).map(id => JSON.parse(JSON.stringify(D.spells.spells.find(s => s.id === id))));
  const hero = { atk: 2 + bump, def: 2 + bump, pow: 3 + bump, know: 3 + bump, mana: (3 + bump) * 10 + L * 5, spells };
  const pm = (f.trait && f.trait.spellPow) || 0; if (pm) spells.forEach(s => { if (s.kind !== 'shield') { s.base *= 1 + pm; s.perPow *= 1 + pm; } });
  if (process.env.NOSPELL) hero.spells = [];
  return { name: f.name, stacks, hero };
}
const value = (b, s) => b.units.filter(u => u.side === s).reduce((a, u) => a + u.n * u.hp * u.tier, 0);
console.log(`${D.factions[FA].name} vs ${D.factions[FB].name}（各 ${N} 場，攻守輪替）`);
console.log('週\tA勝率\tB勝率\t平手\tA勝時剩餘\tB勝時剩餘\t平均回合');
for (const w of Object.keys(ARMIES)) {
  let aw = 0, bw = 0, dr = 0, aRest = 0, bRest = 0, rounds = 0;
  for (let i = 0; i < N; i++) {
    const swap = i % 2 === 1, A = side(FA, w), Bs = side(FB, w);
    const b = B.create({ attacker: swap ? Bs : A, defender: swap ? A : Bs, seed: i * 7919 + 13 });
    const va0 = value(b, swap ? 1 : 0), vb0 = value(b, swap ? 0 : 1);
    B.auto(b, 6000); rounds += b.round;
    const win = b.over && b.over.reason === 'wipe' ? b.over.winner : -1;
    const aSide = swap ? 1 : 0;
    if (win === -1) dr++;
    else if (win === aSide) { aw++; aRest += value(b, aSide) / va0; }
    else { bw++; bRest += value(b, 1 - aSide) / vb0; }
  }
  const pc = x => Math.round(x / N * 100) + '%';
  console.log(`${w}\t${pc(aw)}\t${pc(bw)}\t${pc(dr)}\t${aw ? Math.round(aRest / aw * 100) + '%' : '-'}\t${bw ? Math.round(bRest / bw * 100) + '%' : '-'}\t${(rounds / N).toFixed(1)}`);
}
