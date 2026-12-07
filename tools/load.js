// Node 端載入全部資料並初始化 core
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
function readJSON(p) { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); }
function loadData() {
  const factions = {};
  for (const f of fs.readdirSync(path.join(ROOT, 'data/factions'))) {
    if (f.endsWith('.json')) { const j = readJSON('data/factions/' + f); factions[j.id] = j; }
  }
  const maps = {};
  for (const f of fs.readdirSync(path.join(ROOT, 'data'))) {
    const m = f.match(/^map_(.+)\.json$/); if (m) maps[m[1]] = readJSON('data/' + f);
  }
  return { rules: readJSON('data/rules.json'), spells: readJSON('data/spells.json'), neutrals: readJSON('data/neutrals.json'), items: readJSON('data/items.json'), skills: readJSON('data/skills.json'), maps, map: maps.central, factions };
}
function loadCore() {
  require(path.join(ROOT, 'src/battle.js')); require(path.join(ROOT, 'src/world.js')); require(path.join(ROOT, 'src/ai.js')); require(path.join(ROOT, 'src/siege.js')); require(path.join(ROOT, 'src/diplo.js')); require(path.join(ROOT, 'src/endgame.js')); require(path.join(ROOT, 'src/people.js'));
  const core = require(path.join(ROOT, 'src/core.js'));
  const data = loadData(); core.init(data); return { core, data };
}
module.exports = { loadData, loadCore, ROOT };
