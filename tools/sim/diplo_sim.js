// M14-3 強度檢查：敵對陣營派軍攻城、攻打邊境哨站
// 每個陣營 × 它地圖上的兩個鄰國（＋固定死敵）× 第 8、12、16、20、24 週
// 玩家部隊用 rules.diplo.typ 的典型兵力（和 siege_sim、matrix_sim 同一套）
// 用法：node tools/sim/diplo_sim.js [場數=30]；RAID_K、OP_K 環境變數可覆寫係數
global.ARK = {};
const B = require('../../src/battle');
const { loadCore } = require('../load');
const { core: C, data: D } = loadCore();
const X = ARK.diplo, R = D.rules.diplo;
if (process.env.RAID_K) R.raid.k = +process.env.RAID_K;
if (process.env.OP_K) R.outpost.k = +process.env.OP_K;
const N = +process.argv[2] || 30, WEEKS = [8, 12, 16, 20, 24];
const LV = w => Math.round(3 + w * 0.4), MAIN = w => Math.min(12, Math.round(2 + w * 0.42));
const DEF = w => w < 10 ? [1, 1, 0] : w < 14 ? [2, 1, 1] : w < 20 ? [2, 2, 1] : [3, 2, 2];
function me(fid, w) {
  const f = D.factions[fid], ty = X.typArmy(w);
  const stacks = Object.keys(ty).map(Number).map(t => ({ def: f.units.find(u => u.tier === t && !u.up), n: Math.round(ty[t]), traitVs: f.trait && f.trait.vsTag, spdBonus: (f.trait && f.trait.speed) || 0 }));
  const L = LV(w), bump = Math.floor((L - 1) / 4), un = D.rules.spellUnlock;
  const spells = f.spells.filter((id, i) => L >= un[i]).map(id => JSON.parse(JSON.stringify(D.spells.spells.find(s => s.id === id))));
  return { name: f.name, stacks, hero: { atk: 2 + bump, def: 2 + bump, pow: 3 + bump, know: 3 + bump, mana: (3 + bump) * 10 + L * 5, spells } };
}
function foe(fid, list) { const f = D.factions[fid]; return { name: f.name, stacks: list.map(s => ({ def: C.neutralById(s.id), n: s.n, traitVs: f.trait && f.trait.vsTag, spdBonus: (f.trait && f.trait.speed) || 0 })) }; }
function run(mk) {
  let win = 0, loss = 0;
  for (let i = 0; i < N; i++) {
    const b = mk(i); B.auto(b, 8000);
    const ok = b.over && (b.over.winner === 0 || (b.siege && b.over.reason === 'timeout'));
    if (ok) { win++; let v0 = 0, v1 = 0; b.units.filter(u => u.side === 0 && !u.structure).forEach(u => { v0 += u.n0 * u.hp; v1 += u.n * u.hp; }); loss += 1 - v1 / v0; }
  }
  return { w: win / N, l: win ? loss / win : null };
}
const agg = {};
const fmtR = r => Math.round(r.w * 100) + '%' + (r.l != null ? '/' + Math.round(r.l * 100) : '');
console.log('勝率/勝場損失%\n我方\t敵方\t週\t派軍(無城防)\t派軍(合理城防)\t攻哨站');
for (const fid of Object.keys(D.factions)) {
  const st = C.newGame({ faction: fid, heroName: 's', aptitude: '均衡發展', seed: 3 });
  for (const en of X.neighbors(st)) for (const w of WEEKS) {
    const raid = X.raidArmy(en, w), op = X.facArmy(en, w, R.outpost.k, 5);
    const r0 = run(i => B.create({ attacker: me(fid, w), defender: foe(en, raid), seed: i * 7919 + 3, siege: { side: 0, wall: 0, tower: 0, altar: 0, townLv: MAIN(w) } }));
    const d = DEF(w);
    const r1 = run(i => B.create({ attacker: me(fid, w), defender: foe(en, raid), seed: i * 7919 + 5, siege: { side: 0, wall: d[0], tower: d[1], altar: d[2], townLv: MAIN(w) } }));
    const r2 = run(i => B.create({ attacker: me(fid, w), defender: foe(en, op), seed: i * 7919 + 7 }));
    console.log([D.factions[fid].name, D.factions[en].name, w, fmtR(r0), fmtR(r1), fmtR(r2)].join('\t'));
    [r0, r1, r2].forEach((r, c) => { const k = w + '|' + c; agg[k] = agg[k] || { w: 0, l: 0, n: 0, ln: 0 }; agg[k].w += r.w; agg[k].n++; if (r.l != null) { agg[k].l += r.l; agg[k].ln++; } });
  }
}
console.log('\n平均\n週\t派軍(無城防)\t派軍(合理城防)\t攻哨站');
for (const w of WEEKS) console.log(w + '\t' + [0, 1, 2].map(c => { const a = agg[w + '|' + c]; return Math.round(a.w / a.n * 100) + '%/' + (a.ln ? Math.round(a.l / a.ln * 100) : '-'); }).join('\t'));
