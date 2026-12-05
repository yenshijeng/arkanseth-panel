# 瀏覽器測試（M14-2）：怪潮預警卡、城防格、留駐/帶走、兵臨城下按鈕、守城戰場（城牆/城門/箭塔）、結算
import subprocess, time, sys
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8778'], cwd='.', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); errs = []
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept('10'))
    pg.goto('http://localhost:8778/index.html'); pg.wait_for_selector('#nGo')
    pg.fill('#nName', '艾倫'); pg.click('#nGo'); pg.wait_for_selector('#endDay')
    st = lambda js: pg.evaluate(js)
    st("(()=>{const s=window.__ark.st; s.day=36; s.army=[{u:'h1',n:80},{u:'h2',n:30},{u:'h4',n:8}]; s.town.main=4; s.town.def={wall:2,tower:2,altar:1}; s.rev++;})()")
    pg.click('.tabs button[data-t=home]'); time.sleep(0.3)
    assert '天後' in pg.inner_text('body') and '裂隙怪潮' in pg.inner_text('body')
    pg.screenshot(path='/tmp/ark_siege_home.png', full_page=True)
    pg.click('.tabs button[data-t=town]'); time.sleep(0.3)
    assert '石砌城牆' in pg.inner_text('body')
    pg.click('.tabs button[data-t=army]'); pg.wait_for_selector('[data-gar="army:0"]')
    pg.click('[data-gar="army:0"]'); time.sleep(0.3)
    assert st('window.__ark.st.garrison[0].n') == 10
    pg.screenshot(path='/tmp/ark_siege_army.png', full_page=True)
    for i in range(10):
      if st('window.__ark.st.pendingSiege'): break
      pg.click('#endDay'); time.sleep(0.25)
      if pg.query_selector('#mOk'): pg.click('#mOk')
    assert st('window.__ark.st.pendingSiege')
    assert '迎戰裂隙怪潮' in pg.inner_text('#endDay')
    pg.click('#endDay'); pg.wait_for_selector('#bf')
    assert pg.query_selector('#bf .hx.wl') and pg.query_selector('#bf .stb.gt') and pg.query_selector('#bf .stb.tw')
    pg.screenshot(path='/tmp/ark_siege_battle.png', full_page=True)
    if not st('window.__ark.st.battle.over'): pg.click('#bAuto')
    pg.wait_for_selector('#bEnd'); pg.click('#bEnd'); pg.wait_for_selector('#mOk'); pg.click('#mOk')
    assert st('window.__ark.st.battle') is None and not st('window.__ark.st.pendingSiege')
    assert st('window.__ark.st.siege.n') == 1
    b.close()
finally:
  srv.terminate()
print('頁面錯誤：', errs or '無')
assert not errs
print('ui_siege_test 通過')
