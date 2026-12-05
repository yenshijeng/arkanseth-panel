# 瀏覽器測試（M5）：選亡靈開局→北方廢土地圖→打枯木林伐木場→亡者號令→城鎮頁名稱
import subprocess, time, sys
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8769'], cwd='.', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8769/index.html'); pg.wait_for_selector('#nGo')
    opts = pg.eval_on_selector_all('#nFac option', 'o=>o.map(x=>x.value)'); assert opts == ['heaven', 'undead', 'inferno', 'academy', 'sylvan', 'dwarf', 'dungeon', 'horde', 'swamp', 'scholar'], opts
    pg.select_option('#nFac', 'undead'); pg.fill('#nName', '莉莉絲'); pg.click('#nGo'); pg.wait_for_selector('#endDay')
    ev = lambda js: pg.evaluate(js)
    assert ev('window.__ark.st.faction') == 'undead' and ev("window.__ark.st.army[0].u") == 'd1'
    assert '靈魂石' in pg.inner_text('#app')
    pg.click('.tabs button[data-t=town]'); assert '骸骨墳場' in pg.inner_text('#app') and '巫妖殿' in pg.inner_text('#app')
    pg.screenshot(path='/tmp/ark_undead_town.png', full_page=True)
    pg.click('.tabs button[data-t=map]'); pg.wait_for_selector('#mp'); assert '枯木林伐木場' in pg.inner_text('#app')
    pg.screenshot(path='/tmp/ark_undead_map.png', full_page=True)
    pg.click('#mp .ndg[data-n=saw]'); pg.click('#mGoNode'); pg.click('#mOk')
    pg.click('#nAuto'); pg.wait_for_selector('#bEnd'); pg.click('#bEnd'); time.sleep(0.3)
    txt = pg.inner_text('#modal'); pg.screenshot(path='/tmp/ark_undead_win.png', full_page=True); pg.click('#mOk')
    assert ev('window.__ark.st.map.nodes.saw.owned'), '沒佔領'
    assert '亡者號令' in txt, txt
    pg.reload(); pg.wait_for_selector('#endDay'); pg.click('.tabs button[data-t=map]'); assert '枯木林伐木場' in pg.inner_text('#app'), '重新整理後地圖要是北方廢土'
    b.close()
finally:
  srv.terminate()
print('頁面錯誤：', errs or '無'); print('ui_undead_test 通過' if not errs else '有錯')
