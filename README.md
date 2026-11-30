# arkanseth-panel

《阿爾坎瑟斯：異界領主 V2.0》的系統面板（LunaTalk 全面板＋載入器架構）。

- 設計文件：專案「阿爾坎瑟斯V2/」，本機 `D:\Lunatalk\阿爾坎瑟斯`
- 目前進度：M1（城鎮經濟骨架）

## 結構
```
index.html            建置產物（GitHub Pages 直接提供），不要手改
build.js              node build.js → 把 src 與 data 組成 index.html
src/core.js           規則引擎（時鐘、經濟、城鎮、招募、市場），Node 與瀏覽器共用
src/ui.js             面板介面
src/lt-store.js       共用存檔模組 v1.0（IndexedDB）
src/template.html     版面
data/rules.json       經濟常數（世界書規則 05、33、36、37、43、44、53）
data/spells.json      法術
data/factions/*.json  一個陣營一個檔（目前：天堂）
tools/validate.js     資料驗證
tools/budget.js       兵種強度預算檢查
tools/sim/econ_sim.js 經濟自動模擬
test/core_test.js     核心單元測試
test/ui_test.py       瀏覽器測試（Playwright）
```

## 指令
```
node tools/validate.js
node tools/budget.js
node test/core_test.js
node tools/sim/econ_sim.js 104 greedy
node build.js
```
