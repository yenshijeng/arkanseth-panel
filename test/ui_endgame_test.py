# 瀏覽器測試（M14-4）：歸途裂隙浮現在地圖、挑戰歸途之影、一起回家的終章畫面；俘虜處置
import subprocess, time, sys
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8780'], cwd='.', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); errs = []
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    pg.goto('http://localhost:8780/index.html'); pg.wait_for_selector('#nGo')
    pg.fill('#nName', '艾倫'); pg.click('#nGo'); pg.wait_for_selector('#endDay')
    st = lambda js: pg.evaluate(js)
    tab = lambda t: pg.evaluate("document.querySelector('.tabs button[data-t=%s]').click()" % t)
    def okb():
      m = pg.query_selector('#mOk')
      if m and m.is_visible(): m.click()
    tab('map'); time.sleep(0.2)
    assert not pg.query_selector('#mp .ndg[data-n="rift"]')
    st("(()=>{const s=window.__ark.st; s.rep=100; s.hero.lv=15; Object.assign(s.other,{who:'kaoru',name:'神崎薰',met:true,stage:'met',rel:2}); s.army=[{u:'h7',n:30},{u:'h6',n:40}]; s.rev++;})()")
    pg.click('#endDay'); time.sleep(0.3); okb()
    tab('map'); time.sleep(0.2)
    assert pg.query_selector('#mp .ndg[data-n="rift"]')
    st("(()=>{window.__ark.st.map.at='rift';})()")
    tab('diplo'); time.sleep(0.2); assert '歸途裂隙' in pg.inner_text('body')
    tab('map'); time.sleep(0.2)
    pg.screenshot(path='/tmp/ark_rift.png', full_page=True)
    assert '神崎薰會帶' in pg.inner_text('body')
    pg.click('#nAuto'); pg.wait_for_selector('#bEnd'); pg.screenshot(path='/tmp/ark_boss.png', full_page=True)
    st("(()=>{const b=window.__ark.st.battle; b.units.filter(u=>u.side===1).forEach(u=>u.n=0); b.over={winner:0,reason:'wipe'};})()")
    pg.click('#bEnd'); pg.wait_for_selector('#mOk'); okb()
    assert st('window.__ark.st.endgame.bossDown')
    tab('map'); time.sleep(0.2)
    pg.click('#mp .ndg[data-n="rift"]'); time.sleep(0.2)
    pg.click('[data-end="go"]'); time.sleep(0.3)
    assert '終章' in pg.inner_text('body') and '一起穿過歸途裂隙' in pg.inner_text('body')
    pg.screenshot(path='/tmp/ark_ending.png', full_page=True)
    b.close()
finally:
  srv.terminate()
print('頁面錯誤：', errs or '無')
assert not errs
print('ui_endgame_test 通過')
