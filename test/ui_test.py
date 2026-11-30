# 瀏覽器測試：新局→開工→過週→招募→升級→市場→重新整理讀回
import subprocess, time, sys, json
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765'], cwd=sys.argv[1] if len(sys.argv)>1 else '.', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept('5'))
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_selector('#nGo')
    pg.fill('#nName', '艾倫'); pg.fill('#nTown', '晨光鎮'); pg.click('#nGo')
    pg.wait_for_selector('#endDay')
    st = lambda: pg.evaluate('window.__ark.st')
    assert st()['hero']['name'] == '艾倫'
    pg.click('.tabs button[data-t=town]')
    pg.click('[data-build="ext:1"]')
    assert st()['res']['gold'] == 400, st()['res']
    for i in range(7):
      pg.click('#endDay')
      if pg.is_visible('#mOk'): pg.click('#mOk')
    s = st(); assert s['day'] == 8 and s['town']['dwell']['1']['ext'] and s['avail']['1'] == 15, (s['day'], s['avail'])
    pg.screenshot(path='/tmp/ark_home.png', full_page=True)
    pg.click('.tabs button[data-t=recruit]')
    pg.fill('#rq1true', '5'); pg.click('[data-rec="1:1"]')
    s = st(); assert any(a['u']=='h1u' and a['n']==5 for a in s['army']), s['army']
    pg.screenshot(path='/tmp/ark_recruit.png', full_page=True)
    pg.click('.tabs button[data-t=army]'); pg.click('[data-up="0"]')
    s = st(); assert [a['n'] for a in s['army'] if a['u']=='h1u'][0] == 10, s['army']
    pg.click('.tabs button[data-t=market]'); pg.fill('#mAmt','10'); pg.select_option('#mFrom','ore'); pg.select_option('#mTo','gold'); pg.click('#mGo')
    g = st()['res']['gold']
    pg.click('.tabs button[data-t=hero]'); pg.screenshot(path='/tmp/ark_hero.png', full_page=True)
    pg.click('.tabs button[data-t=town]'); pg.screenshot(path='/tmp/ark_town.png', full_page=True)
    time.sleep(0.3); pg.reload(); pg.wait_for_selector('#endDay')
    s2 = st(); assert s2['res']['gold'] == g and s2['day'] == 8, (s2['res'], g)
    print('mode', pg.evaluate('window.__ark.KS.mode'))
    b.close()
finally:
  srv.terminate()
print('頁面錯誤：', errs if errs else '無'); print('ui_test 通過' if not errs else 'ui_test 有錯')
