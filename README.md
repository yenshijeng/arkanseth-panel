# arkanseth-panel

《阿爾坎瑟斯：異界領主 V2.0》的系統面板（LunaTalk 全面板＋載入器架構）。

- 設計文件：專案「阿爾坎瑟斯V2/」，本機 `D:\Lunatalk\阿爾坎瑟斯`
- 目前進度：M4a（載入器、AI 協定、劇情頁）

## 結構
```
loader/               卡片載入器與版面規則（node tools/make_rules.js 產生 author_asset.json）
index.html            建置產物（GitHub Pages 直接提供），不要手改
build.js              node build.js → 把 src 與 data 組成 index.html
src/core.js           規則引擎（時鐘、經濟、城鎮、招募、市場、遭遇、戰鬥結算），Node 與瀏覽器共用
src/ai.js             AI ↔ 面板協定 arkanseth/v1（系統面板資料、AI 區塊驗證）
src/world.js          大地圖、行軍、據點、巢穴、遺跡、商店、裝備、消耗品
src/battle.js         六角格戰棋引擎（移動、攻擊、反擊、射擊、治療、施法、撤退、敵方電腦）
src/ui.js             面板介面
src/lt-store.js       共用存檔模組 v1.0（IndexedDB）
src/template.html     版面
data/rules.json       經濟常數（世界書規則 05、33、36、37、43、44、53）
data/spells.json      法術
data/neutrals.json    中立生物
data/map_central.json 中央平原地圖（節點、路線、守軍）
data/items.json       裝備、消耗品、商店
data/skills.json      英雄技能
data/factions/*.json  一個陣營一個檔（目前：天堂）
tools/validate.js     資料驗證
tools/budget.js       兵種強度預算檢查
tools/sim/econ_sim.js 經濟自動模擬
tools/sim/army_sim.js 部隊 vs 野外遭遇模擬（校正遭遇強度）
tools/sim/node_sim.js 地圖守軍 vs 預定週數的部隊
test/core_test.js     核心單元測試
test/battle_test.js   戰棋測試（含 400 場亂打不變量）
test/ui_test.py       瀏覽器測試：城鎮
test/ui_battle_test.py 瀏覽器測試：戰鬥
test/world_test.js    地圖、商店、裝備、技能測試
test/ui_map_test.py   瀏覽器測試：地圖與商店
test/ai_test.js       協定測試
test/ui_bridge_test.py 瀏覽器測試：模擬宿主頁（test/mock/host.html）
```

## 指令
```
node tools/validate.js
node tools/budget.js
node test/core_test.js
node test/battle_test.js
node tools/sim/econ_sim.js 30
node tools/sim/army_sim.js 150
node build.js
```
