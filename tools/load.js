// Node 端載入全部資料並初始化 core
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
function readJSON(p) { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); }
function loadData() {
  const factions = {};
  for (const f of fs.readdirSync(path.join(ROOT, 'data/factions'))) {
    if (f.endsWith('.json')) { const j = readJSON('data/factions/' + f); factions[j.id] = j; }
  }
  return { rules: readJSON('data/rules.json'), spells: readJSON('data/spells.json'), factions };
}
function loadCore() {
  const core = require(path.join(ROOT, 'src/core.js'));
  const data = loadData(); core.init(data); return { core, data };
}
module.exports = { loadData, loadCore, ROOT };
