// 十陣營兩兩對打矩陣：每組每週 N 場（攻守輪替），輸出各陣營各週平均勝率與偏差最大的組合
// 用法：node tools/sim/matrix_sim.js [場數=40] [分片=0/1]   → 加 JSON=檔名 會把原始結果寫成 JSON
// 分片：0/2 與 1/2 可以開兩個行程平行跑，最後用 MERGE=a.json,b.json 合併
global.ARK = {};
const fs = require('fs');
const B = require('../../src/battle');
const { loadCore } = require('../load');
const { data: D } = loadCore();
// TUNE='{"academy":{"1":1.1,"5u":0.9}}'：在記憶體裡把某陣營某階（u＝升級型）的生命與傷害乘上倍率，用來試調
if (process.env.TUNE) { const T = JSON.parse(process.env.TUNE); for (const fid in T) for (const k in T[fid]) { const t = parseInt(k), up = /u$/.test(k); const u = D.factions[fid].units.find(x => x.tier === t && !!x.up === up); const m = Math.sqrt(T[fid][k]); u.hp = Math.max(1, Math.round(u.hp * m)); u.dmg = u.dmg.map(d => Math.max(1, Math.round(d * m * 10) / 10)); } }
// PATCH='{"academy":{"a1":{"hp":9}}}'：直接改某兵種的屬性
if (process.env.PATCH) { const T = JSON.parse(process.env.PATCH); for (const fid in T) for (const id in T[fid]) Object.assign(D.factions[fid].units.find(x => x.id === id), T[fid][id]); }
// SPD='{"inferno":{"6":7}}'：試調速度
if (process.env.SPD) { const T = JSON.parse(process.env.SPD); for (const fid in T) for (const k in T[fid]) { const t = parseInt(k), up = /u$/.test(k); D.factions[fid].units.find(x => x.tier === t && !!x.up === up).spd = T[fid][k]; } }
const ARMIES = {
  4: [[1, 0, 50], [2, 0, 16]],
  8: [[1, 0, 80], [2, 0, 40], [3, 0, 19], [4, 0, 8]],
  12: [[1, 0, 130], [2, 0, 80], [3, 0, 48], [4, 0, 24], [5, 0, 12]],
  16: [[1, 0, 142], [2, 0, 96], [3, 0, 72], [4, 0, 40], [5, 0, 24], [6, 0, 8]],
  20: [[1, 1, 160], [2, 1, 120], [3, 1, 90], [4, 0, 50], [5, 0, 34], [6, 0, 14], [7, 0, 4]]
};
const LV = { 4: 3, 8: 5, 12: 7, 16: 9, 20: 11 };
const WEEKS = Object.keys(ARMIES);
const FIDS = Object.values(D.factions).sort((a, b) => a.order - b.order).map(f => f.id);
function side(fid, w) {
  const f = D.factions[fid];
  const stacks = ARMIES[w].map(([t, up, n]) => ({ def: f.units.find(u => u.tier === t && !!u.up === !!up), n, traitVs: f.trait && f.trait.vsTag, spdBonus: (f.trait && f.trait.speed) || 0 }));
  const L = LV[w], bump = Math.floor((L - 1) / 4), un = D.rules.spellUnlock;
  const spells = f.spells.filter((id, i) => L >= un[i]).map(id => JSON.parse(JSON.stringify(D.spells.spells.find(s => s.id === id))));
  const pm = (f.trait && f.trait.spellPow) || 0; if (pm) spells.forEach(s => { if (s.kind !== 'shield') { s.base *= 1 + pm; s.perPow *= 1 + pm; } });
  return { name: f.name, stacks, hero: { atk: 2 + bump, def: 2 + bump, pow: 3 + bump, know: 3 + bump, mana: (3 + bump) * 10 + L * 5, spells } };
}
function run(N, shard, shards) {
  const res = {}; let k = 0;
  for (let i = 0; i < FIDS.length; i++) for (let j = i + 1; j < FIDS.length; j++) {
    if ((k++) % shards !== shard) continue;
    const A = FIDS[i], Bf = FIDS[j], key = A + '|' + Bf; res[key] = {};
    for (const w of WEEKS) {
      let aw = 0, bw = 0;
      for (let s = 0; s < N; s++) {
        const swap = s % 2 === 1, a = side(A, w), b2 = side(Bf, w);
        const b = B.create({ attacker: swap ? b2 : a, defender: swap ? a : b2, seed: s * 7919 + 13 });
        B.auto(b, 6000);
        const win = b.over && b.over.reason === 'wipe' ? b.over.winner : -1, aSide = swap ? 1 : 0;
        if (win === aSide) aw++; else if (win === 1 - aSide) bw++;
      }
      res[key][w] = aw / N; // 平手算 A 沒贏
    }
  }
  return res;
}
function report(res) {
  const name = id => D.factions[id].name;
  const avg = {}; FIDS.forEach(f => { avg[f] = {}; WEEKS.forEach(w => avg[f][w] = []); });
  const pairs = [];
  for (const key in res) {
    const [A, Bf] = key.split('|');
    for (const w of WEEKS) { const r = res[key][w]; avg[A][w].push(r); avg[Bf][w].push(1 - r); pairs.push({ A, B: Bf, w, r }); }
  }
  const pc = x => Math.round(x * 100);
  console.log('陣營\t' + WEEKS.map(w => '第' + w + '週').join('\t') + '\t平均\t偏離50的平均');
  const rows = FIDS.map(f => {
    const ws = WEEKS.map(w => avg[f][w].reduce((a, b) => a + b, 0) / avg[f][w].length);
    const m = ws.reduce((a, b) => a + b, 0) / ws.length, dev = ws.reduce((a, b) => a + Math.abs(b - 0.5), 0) / ws.length;
    return { f, ws, m, dev };
  });
  rows.forEach(r => console.log(name(r.f) + '\t' + r.ws.map(pc).join('\t') + '\t' + pc(r.m) + '\t' + pc(r.dev)));
  const out = pairs.filter(p => p.r > 0.8 || p.r < 0.2).length;
  const spread = pairs.reduce((a, p) => a + Math.abs(p.r - 0.5), 0) / pairs.length;
  console.log('\n組合×週共 ' + pairs.length + ' 筆；超出 20~80% 的有 ' + out + ' 筆；平均偏離 ' + pc(spread) + '；落在 35~65% 的有 ' + pairs.filter(p => p.r >= 0.35 && p.r <= 0.65).length + ' 筆');
  pairs.sort((a, b) => Math.abs(b.r - 0.5) - Math.abs(a.r - 0.5));
  console.log('偏差最大的 12 筆：' + pairs.slice(0, 12).map(p => name(p.A) + 'vs' + name(p.B) + '@' + p.w + '週=' + pc(p.r)).join('，'));
}
if (process.env.MERGE) {
  const res = {}; process.env.MERGE.split(',').forEach(f => Object.assign(res, JSON.parse(fs.readFileSync(f, 'utf8'))));
  report(res);
} else {
  const N = +process.argv[2] || 40, sh = (process.argv[3] || '0/1').split('/').map(Number);
  const res = run(N, sh[0], sh[1]);
  if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(res)); else report(res);
}
