// M14-4 歸途之影強度檢查：十陣營的典型全軍（第 W 週、英雄 15 級）挑戰 BOSS，有／沒有另一位異界者助戰
// 用法：node tools/sim/boss_sim.js [場數=30] [週=30]；BOSS 環境變數可覆寫編成（JSON）
global.ARK = {};
const B = require('../../src/battle');
const { loadCore } = require('../load');
const { core: C, data: D } = loadCore();
const X = ARK.diplo, E = D.rules.endgame;
if (process.env.BOSS) E.boss = JSON.parse(process.env.BOSS);
if (process.env.SHADOW) Object.assign(D.neutrals.units.find(u => u.id === 'n_shadow'), JSON.parse(process.env.SHADOW));
const N = +process.argv[2] || 30, WK = +process.argv[3] || 30, LV = 15;
function me(fid, ally) {
  const f = D.factions[fid], ty = X.typArmy(WK);
  const stacks = Object.keys(ty).map(Number).map(t => ({ def: f.units.find(u => u.tier === t && !!u.up === (t <= 3)) || f.units.find(u => u.tier === t), n: Math.round(ty[t]), traitVs: f.trait && f.trait.vsTag, spdBonus: (f.trait && f.trait.speed) || 0 }));
  if (ally) { const af = D.factions[ally], u = af.units.find(x => x.tier === 6 && !x.up); stacks.push({ def: u, n: Math.round((ty[6] || 8) * E.allyK) }); }
  const bump = Math.floor((LV - 1) / 4), un = D.rules.spellUnlock;
  const spells = f.spells.filter((id, i) => LV >= un[i]).map(id => JSON.parse(JSON.stringify(D.spells.spells.find(s => s.id === id))));
  return { name: f.name, stacks, hero: { atk: 3 + bump, def: 3 + bump, pow: 4 + bump, know: 4 + bump, mana: (4 + bump) * 10 + LV * 5, spells } };
}
const boss = () => ({ name: '歸途之影', stacks: E.boss.map(s => ({ def: C.neutralById(s.id), n: s.n })) });
let tw = 0, tl = 0, aw = 0, al = 0, k = 0;
console.log('陣營\t單挑勝率/損失\t盟約助戰勝率/損失');
for (const fid of Object.keys(D.factions)) {
  const ally = fid === 'horde' ? 'academy' : 'horde';
  const r = [null, ally].map(a => { let w = 0, l = 0; for (let i = 0; i < N; i++) { const b = B.create({ attacker: me(fid, a), defender: boss(), seed: i * 104729 + 11 }); B.auto(b, 12000); if (b.over && b.over.winner === 0) { w++; let v0 = 0, v1 = 0; b.units.filter(u => u.side === 0).forEach(u => { v0 += u.n0 * u.hp; v1 += u.n * u.hp; }); l += 1 - v1 / v0; } } return { w: w / N, l: w ? l / w : null }; });
  console.log(D.factions[fid].name + '\t' + r.map(x => Math.round(x.w * 100) + '%' + (x.l != null ? '/' + Math.round(x.l * 100) : '')).join('\t'));
  tw += r[0].w; aw += r[1].w; if (r[0].l != null) tl += r[0].l; if (r[1].l != null) al += r[1].l; k++;
}
console.log('平均\t' + Math.round(tw / k * 100) + '%/' + Math.round(tl / k * 100) + '\t' + Math.round(aw / k * 100) + '%/' + Math.round(al / k * 100));
