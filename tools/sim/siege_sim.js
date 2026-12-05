// 裂隙怪潮強度檢查：各陣營在每一波（第 6、10、14、18、22 週）的守城勝率與損失
// 情境：
//   英雄＋全軍（無城防）、英雄＋全軍（該週合理城防）、只有駐軍（全軍 30%）＋合理城防、只有駐軍＋滿級城防
// 用法：node tools/sim/siege_sim.js [場數=40] [陣營=all]
global.ARK = {};
const B = require('../../src/battle');
const { loadCore } = require('../load');
const { data: D } = loadCore();
const S = ARK.siege; if (process.env.WAVE) Object.assign(S.WAVE, JSON.parse(process.env.WAVE));
const GF = +(process.env.GF || 0.5);
const N = +process.argv[2] || 40, ONLY = process.argv[3];
// 怪潮前兩週的典型部隊（和 matrix_sim 同一套，第 6 週用 node_sim 的第 6 週）
const ARMIES = {
  6: [[1, 0, 65], [2, 0, 28], [3, 0, 10], [4, 0, 4]],
  10: [[1, 0, 80], [2, 0, 40], [3, 0, 19], [4, 0, 8]],
  14: [[1, 0, 130], [2, 0, 80], [3, 0, 48], [4, 0, 24], [5, 0, 12]],
  18: [[1, 0, 142], [2, 0, 96], [3, 0, 72], [4, 0, 40], [5, 0, 24], [6, 0, 8]],
  22: [[1, 1, 160], [2, 1, 120], [3, 1, 90], [4, 0, 50], [5, 0, 34], [6, 0, 14], [7, 0, 4]]
};
const LV = { 6: 4, 10: 5, 12: 7, 14: 7, 18: 9, 22: 11 };
const MAIN = { 6: 4, 10: 6, 14: 7, 18: 9, 22: 11 };       // 該週大約的主城等級
const DEF = { 6: [1, 1, 0], 10: [2, 1, 1], 14: [2, 2, 1], 18: [3, 2, 2], 22: [3, 3, 2] }; // 該週合理城防（牆、塔、祭壇）
function side(fid, w, frac, withHero) {
  const f = D.factions[fid];
  const stacks = ARMIES[w].map(([t, up, n]) => ({ def: f.units.find(u => u.tier === t && !!u.up === !!up), n: Math.max(1, Math.round(n * frac)), traitVs: f.trait && f.trait.vsTag, spdBonus: (f.trait && f.trait.speed) || 0 }));
  if (!withHero) return { name: '駐軍', stacks, hero: null };
  const L = LV[w], bump = Math.floor((L - 1) / 4), un = D.rules.spellUnlock;
  const spells = f.spells.filter((id, i) => L >= un[i]).map(id => JSON.parse(JSON.stringify(D.spells.spells.find(s => s.id === id))));
  return { name: f.name, stacks, hero: { atk: 2 + bump, def: 2 + bump, pow: 3 + bump, know: 3 + bump, mana: (3 + bump) * 10 + L * 5, spells } };
}
function wave(w) { return { name: '裂隙怪潮', stacks: S.waveOf(w).map(s => ({ def: D.neutrals.units.find(u => u.id === s.id), n: s.n })) }; }
const AGG = {};
function run(fid, w, frac, withHero, def, col) {
  let win = 0, loss = 0;
  for (let i = 0; i < N; i++) {
    const a = side(fid, w, frac, withHero);
    const b = B.create({ attacker: a, defender: wave(w), seed: i * 7919 + 17, siege: { side: 0, wall: def[0], tower: def[1], altar: def[2], townLv: MAIN[w] } });
    B.auto(b, 8000);
    const held = b.over && (b.over.winner === 0 || b.over.reason === 'timeout');
    if (held) {
      win++;
      let v0 = 0, v1 = 0; b.units.filter(u => u.side === 0 && !u.structure).forEach(u => { v0 += u.n0 * u.hp; v1 += u.n * u.hp; });
      loss += 1 - v1 / v0;
    }
  }
  const k = w + '|' + col; AGG[k] = AGG[k] || { w: 0, l: 0, lw: 0, n: 0 }; AGG[k].w += win / N; AGG[k].n++; if (win) { AGG[k].l += loss / win; AGG[k].lw++; }
  return Math.round(win / N * 100) + '%' + (win ? '/' + Math.round(loss / win * 100) : '');
}
const FIDS = Object.values(D.factions).sort((a, b) => a.order - b.order).map(f => f.id).filter(f => !ONLY || ONLY === 'all' || f === ONLY);
console.log('勝率/勝場平均損失%\n陣營\t週\t怪潮\t英雄全軍·無城防\t英雄全軍·合理城防\t駐軍'+GF*100+'%·合理城防\t駐軍'+GF*100+'%·滿城防');
for (const fid of FIDS) for (const w of [6, 10, 14, 18, 22]) {
  console.log([D.factions[fid].name, w, S.waveText(S.waveOf(w)),
    run(fid, w, 1, true, [0, 0, 0], 0), run(fid, w, 1, true, DEF[w], 1), run(fid, w, GF, false, DEF[w], 2), run(fid, w, GF, false, [3, 3, 3], 3)].join('\t'));
}
console.log('\n十陣營平均（勝率/勝場損失）\n週\t英雄全軍·無城防\t英雄全軍·合理城防\t駐軍'+GF*100+'%·合理城防\t駐軍'+GF*100+'%·滿城防');
for (const w of [6, 10, 14, 18, 22]) console.log(w + '\t' + [0, 1, 2, 3].map(c => { const a = AGG[w + '|' + c]; return Math.round(a.w / a.n * 100) + '%/' + (a.lw ? Math.round(a.l / a.lw * 100) : '-'); }).join('\t'));
