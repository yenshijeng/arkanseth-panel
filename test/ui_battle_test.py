# 瀏覽器測試（M2）：城外巡邏 → 親自指揮幾步 → 重新整理續打 → 自動打完 → 結算
import subprocess, time, sys
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766'], cwd='.', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); errs = []
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    pg.goto('http://localhost:8766/index.html'); pg.wait_for_selector('#nGo')
    pg.fill('#nName', '艾倫'); pg.click('#nGo'); pg.wait_for_selector('#endDay')
    pg.evaluate("(()=>{const s=window.__ark.st; s.army=[{u:'h1',n:60},{u:'h2',n:25},{u:'h4',n:6}]; s.hero.mana=45;})()")
    pg.click('.tabs button[data-t=map]'); pg.wait_for_selector('#pFight')
    pg.screenshot(path='/tmp/ark_field.png', full_page=True)
    pg.click('#pFight'); pg.wait_for_selector('#bf')
    st = lambda js: pg.evaluate(js)
    for i in range(6):
      time.sleep(0.6)
      if st('!!(window.__ark.st.battle && window.__ark.st.battle.over)'): break
      side = st("(()=>{const b=window.__ark.st.battle;const u=b.units.find(x=>x.id===b.active);return u?u.side:-1})()")
      if side == 0:
        tg = pg.query_selector('#bf circle.tg')
        if tg: tg.click(force=True)
        else:
          rc = pg.query_selector('#bf polygon.rc')
          if rc: rc.click(force=True)
          else: pg.click('#bDef')
    pg.screenshot(path='/tmp/ark_battle.png', full_page=True)
    rnd = st('window.__ark.st.battle && window.__ark.st.battle.round')
    time.sleep(0.4); pg.reload(); pg.wait_for_selector('#bf')
    assert st('window.__ark.st.battle.round') >= rnd  # 重新整理後電腦可能接著行動
    if not st('window.__ark.st.battle.over'): pg.click('#bAuto')
    pg.wait_for_selector('#bEnd'); pg.click('#bEnd')
    pg.wait_for_selector('#mOk'); pg.screenshot(path='/tmp/ark_result.png', full_page=True)
    pg.click('#mOk')
    assert st('window.__ark.st.battle') is None
    assert st('window.__ark.st.lastBattle') is not None
    print('勝負', st('window.__ark.st.lastBattle.win'), '英雄', st('JSON.stringify({lv:window.__ark.st.hero.lv,xp:window.__ark.st.hero.xp})'))
    b.close()
finally:
  srv.terminate()
print('頁面錯誤：', errs or '無'); print('ui_battle_test 通過' if not errs else '有錯')
