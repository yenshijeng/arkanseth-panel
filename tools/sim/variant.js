// 用不同規則跑整局機器人：node tools/sim/variant.js '{"capWeek":30,"repHeld":2,"heroSafe":true}' [legendRep]
const ov = JSON.parse(process.argv[2] || '{}'), legend = +process.argv[3] || 0;
process.argv = [0, 0, 'all', '1', '60'];
const P = require('./playthrough.js');
const D = ARK.core.data(); Object.assign(D.rules.siege, ov); if (ov.lockedFirstWeek) D.rules.diplo.raid.lockedFirstWeek = ov.lockedFirstWeek; if (legend) D.rules.endgame.rep = legend;
const out = [];
for (const fid of Object.keys(D.factions)) for (const seed of [1, 2]) {
  const r = P.runOne(fid, { seed }); const s = r.s, m = r.mark;
  out.push([D.factions[fid].name.slice(0, 2), seed, s.gameOver ? (s.gameOver.reason === 'home' ? '回家' : '陣亡') : '存活', 'w' + Math.ceil(s.day / 7), 'rep' + s.rep, 'Lv' + s.hero.lv, '裂隙w' + (m.rift || '-'), '城破' + s.siege.history.filter(h => !h.held).length, r.errs.length ? 'ERR' : ''].join(' '));
}
console.log(out.join('\n'));
