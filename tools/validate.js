// 資料驗證：陣營檔欄位、兵種 14 隻、法術存在、升級型態成對
const { loadData } = require('./load');
const ABIL = new Set(['shots','doubleShot','fly','retal','defendX2','heal','noMeleePenalty','charge','resurrect','vsTag','noRetal','drain','deathBlow','splash','terror','fireShield','spellResist','root','poison','repair']);
const UNIT_KEYS = new Set(['id','tier','up','name','atk','def','dmg','hp','spd','tags','abil','img']);
const fs = require('fs'), path = require('path');
function run() {
  const d = loadData(), err = [], warn = [], ids = new Set();
  const spellIds = new Set(d.spells.spells.map(s => s.id));
  for (const f of Object.values(d.factions)) {
    const P = f.name + '：';
    if (f.schema !== 'ark.faction.v1') err.push(P + 'schema 錯誤');
    for (const k of ['id','name','region','rare','school','trait','buildings','units','spells']) if (!(k in f)) err.push(P + '缺 ' + k);
    if (f.buildings.dwell.length !== 7) err.push(P + '兵種建築要 7 棟');
    if (f.units.length !== 14) err.push(P + '兵種要 14 隻（目前 ' + f.units.length + '）');
    for (let t = 1; t <= 7; t++) {
      const b = f.units.filter(u => u.tier === t && !u.up), up = f.units.filter(u => u.tier === t && u.up);
      if (b.length !== 1 || up.length !== 1) err.push(P + `第${t}階要剛好一隻基本、一隻升級`);
    }
    for (const u of f.units) {
      if (ids.has(u.id)) err.push(P + '重複 id ' + u.id); ids.add(u.id);
      for (const k of Object.keys(u)) if (!UNIT_KEYS.has(k)) err.push(P + u.name + ' 未知欄位 ' + k);
      for (const k of Object.keys(u.abil || {})) if (!ABIL.has(k)) err.push(P + u.name + ' 未知能力 ' + k);
      for (const k of ['atk','def','hp','spd']) if (!(Number.isInteger(u[k]) && u[k] > 0)) err.push(P + u.name + ' ' + k + ' 不正確');
      if (!(Array.isArray(u.dmg) && u.dmg[0] >= 1 && u.dmg[1] >= u.dmg[0])) err.push(P + u.name + ' 傷害範圍不正確');
      if (u.abil.doubleShot && !u.abil.shots) err.push(P + u.name + ' 連射但不是遠程');
      if (u.img && !fs.existsSync(path.join(__dirname, '../img/' + u.img + '.webp'))) warn.push(P + u.name + ' 還沒有圖片 ' + u.img);
    }
    if (f.spells.length !== 3) err.push(P + '主修法術要 3 個');
    for (const s of f.spells) if (!spellIds.has(s)) err.push(P + '法術不存在 ' + s);
    if (!d.maps[f.map || 'central']) err.push(P + '找不到地圖 ' + f.map);
    const imgs = [f.hero && f.hero.img, f.town && f.town.img].concat(['main','tavern','lumber','mine','refine','special'].map(k => f.buildings[k].img), f.buildings.dwell.map(x => x.img)).filter(Boolean);
    for (const im of imgs) if (!fs.existsSync(path.join(__dirname, '../img/' + im + (/town_/.test(im) ? '.jpg' : '.webp')))) warn.push(P + '還沒有圖片 ' + im);
  }
  for (const m of Object.values(d.maps)) for (const n of m.nodes) {
    for (const g of n.guard || []) if (!d.neutrals.units.some(u => u.id === g.id)) err.push(m.name + ' ' + n.name + ' 守軍不存在 ' + g.id);
    for (const it of (n.reward && n.reward.items) || []) if (!d.items.items.some(x => x.id === it)) err.push(m.name + ' ' + n.name + ' 獎勵物品不存在 ' + it);
  }
  for (const u of d.neutrals.units) if (u.img && !fs.existsSync(path.join(__dirname, '../img/' + u.img + '.webp'))) warn.push('中立 ' + u.name + ' 還沒有圖片 ' + u.img);
  run.warn = warn;
  return err;
}
if (require.main === module) {
  const e = run(); if (run.warn.length) console.log('提醒（缺圖不擋建置）：\n' + run.warn.join('\n')); console.log(e.length ? e.join('\n') : '資料驗證通過'); process.exit(e.length ? 1 : 0);
}
module.exports = { run };
