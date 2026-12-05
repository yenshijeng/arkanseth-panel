# 瀏覽器測試（M5）：選亡靈開局→北方廢土地圖→打焦木林伐木場→亡者號令→城鎮頁名稱
import subprocess, time, sys
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8770'], cwd='.', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8770/index.html'); pg.wait_for_selector('#nGo')
    opts = pg.eval_on_selector_all('#nFac option', 'o=>o.map(x=>x.value)'); assert opts == ['heaven', 'undead', 'inferno', 'academy', 'sylvan', 'dwarf', 'dungeon', 'horde', 'swamp', 'scholar'], opts
    pg.select_option('#nFac', 'inferno'); pg.fill('#nName', '巴爾'); pg.click('#nGo'); pg.wait_for_selector('#endDay')
    ev = lambda js: pg.evaluate(js)
    assert ev('window.__ark.st.faction') == 'inferno' and ev("window.__ark.st.army[0].u") == 'f1'
    assert '硫磺' in pg.inner_text('#app')
    pg.click('.tabs button[data-t=town]'); assert '小鬼巢穴' in pg.inner_text('#app') and '裂隙王座' in pg.inner_text('#app')
    pg.fill('#tName', '灰燼堡'); pg.click('#tNameGo'); time.sleep(0.2)
    assert ev('window.__ark.st.town.name') == '灰燼堡'
    assert '灰燼堡' in ev('window.__ark.AI.snapshot(window.__ark.st)') if ev('!!window.__ark.AI') else True
    pg.screenshot(path='/tmp/ark_inferno_town.png', full_page=True)
    pg.click('.tabs button[data-t=map]'); pg.wait_for_selector('#mp'); assert '焦木林伐木場' in pg.inner_text('#app')
    pg.screenshot(path='/tmp/ark_inferno_map.png', full_page=True)
    pg.click('#mp .ndg[data-n=saw]'); pg.click('#mGoNode'); pg.click('#mOk')
    pg.click('#nAuto'); pg.wait_for_selector('#bEnd'); pg.click('#bEnd'); time.sleep(0.3)
    txt = pg.inner_text('#modal'); pg.screenshot(path='/tmp/ark_inferno_win.png', full_page=True); pg.click('#mOk')
    assert ev('window.__ark.st.map.nodes.saw.owned'), '沒佔領'
    assert '亡者號令' not in txt, txt
    pg.reload(); pg.wait_for_selector('#endDay'); pg.click('.tabs button[data-t=map]'); assert '焦木林伐木場' in pg.inner_text('#app'), '重新整理後地圖要是北方廢土'
    b.close()
finally:
  srv.terminate()
print('頁面錯誤：', errs or '無'); print('ui_inferno_test 通過' if not errs else '有錯')
