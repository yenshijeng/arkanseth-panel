# 瀏覽器測試（M14-3）：外交頁（贈禮、申請開戰）、地圖哨站、陣營軍預警卡、迎戰陣營軍按鈕、同鄉傳聞
import subprocess, time, sys
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8779'], cwd='.', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); errs = []
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    pg.goto('http://localhost:8779/index.html'); pg.wait_for_selector('#nGo')
    pg.fill('#nName', '艾倫'); pg.click('#nGo'); pg.wait_for_selector('#endDay')
    st = lambda js: pg.evaluate(js)
    def okb():
      m = pg.query_selector('#mOk')
      if m and m.is_visible(): m.click()
    tab = lambda t: pg.evaluate("document.querySelector('.tabs button[data-t=%s]').click()" % t)
    st("(()=>{const s=window.__ark.st; s.res.gold=20000; s.rev++;})()")
    tab('diplo'); pg.wait_for_selector('[data-gift]')
    body = pg.inner_text('body'); assert '外交' in body and '亡靈王國' in body and '敵對' in body
    pg.click('[data-gift="academy"]'); time.sleep(0.3)
    assert st('window.__ark.st.diplo.pts.academy') == 15
    pg.click('[data-war="undead"]'); time.sleep(0.3)
    assert st('window.__ark.st.diplo.req.fac') == 'undead'
    pg.screenshot(path='/tmp/ark_diplo.png', full_page=True)
    pg.click('#endDay'); time.sleep(0.3)
    okb()
    assert st("window.__ark.C.data().rules && window.__ark.st.diplo.war.undead > 0")
    # 地圖哨站
    tab('map'); pg.wait_for_selector('#mp')
    pg.click('#mp .ndg[data-n="op2"]'); time.sleep(0.3)
    assert '邊境哨站' in pg.inner_text('body')
    pg.screenshot(path='/tmp/ark_outpost.png', full_page=True)
    # 陣營軍：直接排一支在 7 天後
    st("(()=>{const s=window.__ark.st; s.day=49; s.siege.next=ARK.siege.schedule(s,1); s.siege.raid={week:8,day:56,fac:'undead',stacks:ARK.diplo.raidArmy('undead',8)}; s.army=[{u:'h1',n:120},{u:'h2',n:50},{u:'h3',n:25},{u:'h4',n:10}]; s.rev++;})()")
    tab('home'); time.sleep(0.3)
    assert '亡靈王國軍' in pg.inner_text('body')
    pg.screenshot(path='/tmp/ark_raidcard.png', full_page=True)
    for i in range(10):
      if st('window.__ark.st.pendingSiege'): break
      pg.click('#endDay'); time.sleep(0.25)
      okb()
    assert st('window.__ark.st.pendingSiege') == 'raid'
    assert '迎戰亡靈王國軍' in pg.inner_text('#endDay')
    pg.click('#endDay'); pg.wait_for_selector('#bf')
    if not st('window.__ark.st.battle.over'): pg.click('#bAuto')
    pg.wait_for_selector('#bEnd'); pg.click('#bEnd'); pg.wait_for_selector('#mOk'); pg.click('#mOk')
    assert st('window.__ark.st.siege.raid') is None
    # 同鄉傳聞
    st("(()=>{const s=window.__ark.st; s.rep=40; s.rev++;})()")
    pg.click('#endDay'); time.sleep(0.3)
    okb()
    tab('diplo'); time.sleep(0.3)
    assert '崛起得很快' in pg.inner_text('body')
    b.close()
finally:
  srv.terminate()
print('頁面錯誤：', errs or '無')
assert not errs
print('ui_diplo_test 通過')
