# 瀏覽器測試（M3）：地圖行軍 → 攻打礦點（自動）→ 佔領；英雄學技能、裝備；三界埠商店
import subprocess, time, sys
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8767'], cwd='.', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); errs = []
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto('http://localhost:8767/index.html'); pg.wait_for_selector('#nGo')
    pg.fill('#nName', '艾倫'); pg.click('#nGo'); pg.wait_for_selector('#endDay')
    ev = lambda js: pg.evaluate(js)
    ev("(()=>{const s=window.__ark.st; s.army=[{u:'h1',n:80},{u:'h2',n:30}]; s.hero.skillPts=1; s.hero.bag=['r_longsword']; s.res.gold=20000;})()")
    pg.click('.tabs button[data-t=map]'); pg.wait_for_selector('#mp')
    pg.screenshot(path='/tmp/ark_map.png', full_page=True)
    pg.click('#mp .ndg[data-n=saw]'); pg.click('#mGoNode'); pg.click('#mOk')
    assert ev('window.__ark.st.map.at') == 'saw' and ev('window.__ark.st.day') == 2
    pg.click('#nAuto'); pg.wait_for_selector('#bEnd'); pg.click('#bEnd'); pg.click('#mOk')
    assert ev('window.__ark.st.map.nodes.saw.owned'), '沒佔領'
    pg.click('.tabs button[data-t=hero]'); pg.click('[data-skill=sk_command]'); pg.click('[data-eq=r_longsword]')
    assert ev("window.__ark.C.attr(window.__ark.st,'atk')") == ev('window.__ark.st.hero.atk') + 4
    pg.screenshot(path='/tmp/ark_hero.png', full_page=True)
    ev("(()=>{const s=window.__ark.st; s.map.at='port'; if(!s.map.visited.includes('port')) s.map.visited.push('port');})()")
    pg.click('.tabs button[data-t=map]'); pg.wait_for_selector('[data-buy=c_sword]')
    pg.click('[data-buy=c_sword]'); pg.fill('#rbN', '5'); pg.click('#rbGo')
    assert 'c_sword' in ev('window.__ark.st.hero.bag') and ev('window.__ark.st.res.rare') == 55
    pg.screenshot(path='/tmp/ark_shop.png', full_page=True)
    b.close()
finally:
  srv.terminate()
print('頁面錯誤：', errs or '無'); print('ui_map_test 通過' if not errs else '有錯')
