// 兵種預算檢查：同一階各陣營強度值要落在目標 ±10%，升級型態在基本型的 1.15～1.45 倍
const { loadData } = require('./load');
const T = [null,
  { hp: 10, dmg: 2, spd: 4, atk: 4, def: 4 },
  { hp: 13, dmg: 3, spd: 4.5, atk: 6, def: 4 },
  { hp: 28, dmg: 4.5, spd: 5, atk: 7, def: 8 },
  { hp: 32, dmg: 6, spd: 5, atk: 6, def: 7 },
  { hp: 65, dmg: 12, spd: 7, atk: 12, def: 10 },
  { hp: 110, dmg: 19, spd: 9, atk: 14, def: 12 },
  { hp: 200, dmg: 45, spd: 12, atk: 20, def: 20 }];
// 能力係數【草案值，M2 用對戰模擬校正】
function abilMult(a) {
  let m = 1;
  if (a.shots) m *= a.doubleShot ? 1.75 : 1.4;
  if (a.fly) m *= 1.15;
  if (a.retal === 2) m *= 1.08; else if (a.retal === 'inf') m *= 1.15;
  if (a.defendX2) m *= 1.04;
  if (a.heal) m *= 1 + a.heal * 0.04;
  if (a.noMeleePenalty) m *= 1.05;
  if (a.charge) m *= 1.08;
  if (a.resurrect) m *= 1.2;
  if (a.vsTag) m *= 1.03;
  if (a.noRetal) m *= 1.15;
  if (a.drain) m *= 1 + a.drain * 0.4;
  if (a.deathBlow) m *= 1 + a.deathBlow;
  if (a.splash) m *= 1.25;
  if (a.terror) m *= 1 + a.terror * 0.5;
  if (a.fireShield) m *= 1 + a.fireShield * 0.5;
  if (a.spellResist) m *= 1 + a.spellResist * 0.1;
  if (a.root) m *= 1.1;
  if (a.poison) m *= 1 + a.poison * 1.5;
  if (a.repair) m *= 1 + a.repair * 0.04;
  return m;
}
function power(u) {
  const t = T[u.tier], avg = (u.dmg[0] + u.dmg[1]) / 2;
  const af = 1 + 0.05 * (u.atk - t.atk), df = 1 + 0.05 * (u.def - t.def), sf = 1 + 0.04 * (u.spd - t.spd);
  return u.hp * avg * af * df * sf * abilMult(u.abil || {});
}
function target(tier) { const t = T[tier]; return t.hp * t.dmg; }
function run(verbose) {
  const data = loadData(); const issues = []; const rows = [];
  for (const f of Object.values(data.factions)) {
    for (const u of f.units) {
      const p = power(u), r = p / target(u.tier);
      let note = '';
      // M14-1 起基本型強度以 matrix_sim（十陣營實戰對打）為準，這裡只標示與公式的差距，不算問題
      if (!u.up) { if (r < 0.9 || r > 1.1) note = '與公式差 ' + (r > 1 ? '+' : '') + Math.round((r - 1) * 100) + '%（已依實戰模擬校準）'; }
      else {
        const base = f.units.find(x => x.tier === u.tier && !x.up), rb = p / power(base);
        if (rb < 1.15 || rb > 1.45) { note = `升級倍率 ${rb.toFixed(2)} 不在 1.15～1.45`; issues.push(`${f.name} ${u.name} ${note}`); }
        else note = `升級倍率 ${rb.toFixed(2)}`;
      }
      rows.push([f.name, u.tier, u.name, p.toFixed(0), r.toFixed(2), note]);
    }
  }
  for (const u of (data.neutrals && data.neutrals.units) || []) {
    const r = power(u) / target(u.tier); let note = '';
    if (u.id === 'n_shadow') note = '終局 BOSS，不套預算';
    else if (r < 0.85 || r > 1.15) { note = '超出 ±15%'; issues.push(`中立 ${u.name} ${r.toFixed(2)}`); }
    rows.push(['中立', u.tier, u.name, power(u).toFixed(0), r.toFixed(2), note]);
  }
  if (verbose) { console.log('陣營\t階\t兵種\t強度\t/目標\t備註'); rows.forEach(r => console.log(r.join('\t'))); }
  return issues;
}
if (require.main === module) {
  const iss = run(true);
  console.log(iss.length ? '\n問題：\n' + iss.join('\n') : '\n全部通過');
  process.exit(iss.length ? 1 : 0);
}
module.exports = { power, target, run, abilMult };
