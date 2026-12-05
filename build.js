// 把 src 與 data 組成單一 index.html（GitHub Pages 直接提供，載入器以 iframe 開啟）
const fs = require('fs'), path = require('path');
const { loadData } = require('./tools/load');
const R = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
const data = loadData();
let html = R('src/template.html');
const put = (mark, code) => { if (!html.includes(mark)) throw new Error('找不到 ' + mark); html = html.split(mark).join(code.replace(/<\/script/gi, '<\\/script')); };
put('/*__DATA__*/', 'window.ARK_DATA=' + JSON.stringify(data) + ';');
put('/*__LTSTORE__*/', R('src/lt-store.js'));
put('/*__BATTLE__*/', R('src/battle.js'));
put('/*__WORLD__*/', R('src/world.js'));
put('/*__SIEGE__*/', R('src/siege.js'));
put('/*__DIPLO__*/', R('src/diplo.js'));
put('/*__ENDGAME__*/', R('src/endgame.js'));
put('/*__AI__*/', R('src/ai.js'));
put('/*__CORE__*/', R('src/core.js'));
put('/*__UI__*/', R('src/ui.js'));
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log('index.html ' + Buffer.byteLength(html) + ' bytes');
