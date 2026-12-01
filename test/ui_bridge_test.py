# 瀏覽器測試（M4）：模擬載入器宿主頁，驗證 hello、arm、開局送出、劇情顯示、AI 區塊入帳、換對話
import subprocess, time, sys, json
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8768'], cwd='.', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); errs = []
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 420, 'height': 860})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8768/test/mock/host.html'); time.sleep(2)
    fr = pg.frame_locator('#f'); fx = pg.frames[1]
    fx.on('dialog', lambda d: d.accept()) if hasattr(fx,'on') else None
    got = lambda: pg.evaluate('window.got')
    ts = [m['t'] for m in got()]
    assert 'hello' in ts and 'want' in ts, ts
    pg.evaluate("toPanel({t:'conv',id:'conv-A',u:0})"); time.sleep(0.3)
    fr.locator('#nName').fill('艾倫'); fr.locator('#nTown').fill('晨光鎮'); fr.locator('#nGo').click(); time.sleep(0.5)
    fills = [m for m in got() if m['t'] == 'fill']
    assert fills and fills[-1]['text'].startswith('【開局】') and '艾倫' in fills[-1]['text'], fills
    arms = [m for m in got() if m['t'] == 'arm' and not m.get('off')]
    assert arms and '【系統面板資料】' in arms[-1]['text']
    st = lambda js: fx.evaluate(js)
    assert st('window.__ark.st.conv') == 'conv-A'
    # 劇情顯示＋按鈕
    pg.evaluate("toPanel({t:'story',id:'s1',blocks:[{k:'st',t:'阿爾坎瑟斯紀元 第1週 第1日｜午後｜三界埠'},{k:'p',t:'薇拉闔上名冊，把一袋錢推到你面前。'},{k:'d',t:'薇拉：「這是驛站給新領主的見面禮。」'},{k:'btn',s:'問薇拉聖京的事',t:'1. 問聖京'},{k:'btn',s:'回領地招募新兵',t:'2. 回城招募'}]})"); time.sleep(0.4)
    assert fr.locator('text=薇拉闔上名冊').count() == 1
    assert fr.locator('text=（打開面板）').count() == 1
    # AI 區塊
    blk = '```arkanseth\n{"protocol":"arkanseth/v1","events":[{"type":"gold","amount":150,"reason":"見面禮","quote":"把一袋錢推到你面前"},{"type":"build","quote":"x"}]}\n```'
    pg.evaluate("toPanel(%s)" % json.dumps({'t':'events','id':'e1','text':blk,'reply':'薇拉闔上名冊，把一袋錢推到你面前。'}))
    time.sleep(0.4)
    ing = [m for m in got() if m['t'] == 'ingested']
    assert ing and ing[-1]['id'] == 'e1' and ing[-1]['status'] == 'ok', ing
    assert st('window.__ark.st.aiPending.length') == 1
    pg.screenshot(path='/tmp/ark_story.png', full_page=True)
    fr.locator('[data-acc]').first.click(); time.sleep(0.3)
    assert st('window.__ark.st.res.gold') == 650
    # consumed 清空最近發生
    pg.evaluate("toPanel({t:'consumed'})"); time.sleep(0.2)
    assert st('window.__ark.st.digest.length') == 0
    # 換到別的新對話 → 跳窗；選重新開始
    pg.evaluate("toPanel({t:'conv',id:'conv-B',u:0})"); time.sleep(0.4)
    assert fr.locator('#cvNew').count() == 1
    fr.locator('#cvNew').click(); time.sleep(0.3)
    assert st('window.__ark.st') is None
    # 回到 conv-A：載回原進度
    pg.evaluate("toPanel({t:'conv',id:'conv-A',u:3})"); time.sleep(0.4)
    assert st('window.__ark.st && window.__ark.st.hero.name') == '艾倫'
    b.close()
finally:
  srv.terminate()
print('頁面錯誤：', errs or '無'); print('ui_bridge_test 通過' if not errs else '有錯')
