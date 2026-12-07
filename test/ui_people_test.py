# 瀏覽器測試（M15）：見聞頁（人物、線索、行囊、情報）、AI 事件入帳、刪除
import subprocess, time, sys, json
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8781'], cwd='.', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); errs = []
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    pg.goto('http://localhost:8781/index.html'); pg.wait_for_selector('#nGo')
    pg.fill('#nName', '艾倫'); pg.click('#nGo'); pg.wait_for_selector('#endDay')
    st = lambda js: pg.evaluate(js)
    tab = lambda t: pg.evaluate("document.querySelector('.tabs button[data-t=%s]').click()" % t)
    tab('people'); time.sleep(0.3)
    body = pg.inner_text('body'); assert '人物' in body and '薇拉' in body and '行囊' in body
    blk = '```arkanseth\n' + json.dumps({'protocol': 'arkanseth/v1', 'events': [
      {'type': 'npc', 'name': '老約翰', 'who': '領地鐵匠', 'where': '領地', 'plan': '找兒子', 'desc': '左臂燙傷'},
      {'type': 'keep', 'name': '銀鑰匙', 'desc': '能開北礦坑的鐵門', 'from': '老約翰'},
      {'type': 'clue', 'name': '失蹤的礦工', 'stage': '開始', 'text': '三天沒人回來'},
      {'type': 'note', 'text': '北礦坑有狼群', 'quote': '老約翰說北礦坑有狼群出沒'}]}, ensure_ascii=False) + '\n```'
    st("(b=>{const s=window.__ark.st; ARK.ai.process(s,b,'鐵匠老約翰把銀鑰匙交給你，老約翰說北礦坑有狼群出沒。','u1'); s.rev++;})(%s)" % json.dumps(blk))
    tab('home'); tab('people'); time.sleep(0.3)
    body = pg.inner_text('body')
    assert '老約翰' in body and '領地鐵匠' in body and '銀鑰匙' in body and '失蹤的礦工' in body and '北礦坑有狼群' in body, body
    assert '找兒子' not in body   # 打算只給 AI
    pg.screenshot(path='/tmp/ark_people.png', full_page=True)
    pg.click('[data-pdel="k|銀鑰匙"]'); time.sleep(0.3)
    assert st('window.__ark.st.keeps.length') == 0
    assert '人物動向' in st('ARK.ai.snapshot(window.__ark.st)')
    b.close()
finally:
  srv.terminate()
print('頁面錯誤：', errs or '無')
assert not errs
