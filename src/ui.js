/* 阿爾坎瑟斯 V2.0 — 面板介面（M1：總覽、城鎮、招募、部隊、英雄、市場、紀錄、存檔） */
(function () {
  'use strict';
  var C = ARK.core, BT = ARK.battle, W = ARK.world, AI = ARK.ai, SG = ARK.siege, DP = ARK.diplo, EG = ARK.endgame, PP = ARK.people, VERSION = 'M15 0.15.0';
  function pic(name, cls, size) { if (!name) return ''; var src = 'img/' + name + (/cover|port_bell|town_/.test(name) ? '.jpg' : '.webp'); return '<img class="' + (cls || 'th') + '" src="' + src + '" alt="" loading="lazy"' + (size ? ' style="width:' + size + 'px;height:' + size + 'px"' : '') + ' onerror="this.style.display=\'none\'">'; }
  var EMB = window.parent !== window, busy = false, storyBlocks = [], bridgeStat = '';
  C.init(window.ARK_DATA);
  var KS = LTStore.create('arkanseth', {});
  var KEY = 'save.cur';
  var st = null, tab = EMB ? 'story' : 'home', app = document.getElementById('app');

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n) { return Number(n).toLocaleString('en-US'); }
  function costText(c) {
    return C.RES.filter(function (k) { return c[k]; }).map(function (k) {
      var lack = st && c[k] > st.res[k];
      return '<span class="' + (lack ? 'bad' : '') + '">' + C.resName(st, k) + ' ' + fmt(c[k]) + '</span>';
    }).join('　');
  }
  var toastT = 0;
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(function () { t.style.display = 'none'; }, 2600); }
  function save() {
    var j = JSON.stringify(st); KS.set(KEY, j);
    if (st && st.conv) { KS.set('conv.' + st.conv, j); var idx = []; try { idx = JSON.parse(KS.get('cidx') || '[]'); } catch (e) {} idx = idx.filter(function (x) { return x !== st.conv; }); idx.push(st.conv); while (idx.length > 6) KS.del('conv.' + idx.shift()); KS.set('cidx', JSON.stringify(idx)); }
    arm();
  }
  /* ---------- 與載入器溝通 ---------- */
  function post(m) { if (EMB) try { window.parent.postMessage(Object.assign({ ak: 1 }, m), '*'); } catch (e) {} }
  function arm() { if (st && !st.battle && !st.gameOver) post({ t: 'arm', text: AI.snapshot(st), tail: '', pool: PP ? PP.pool(st) : [], mx: 6 }); else post({ t: 'arm', off: true }); }
  function pendingHint() { var n = st && st.aiPending ? st.aiPending.length : 0; post({ t: 'hint', s: n ? n + ' 件待確認' : '' }); }
  function sendToAI(text) {
    if (!EMB) { toast('目前是獨立網頁模式，要從 LunaTalk 卡片打開面板才能送給 AI'); return false; }
    arm(); post({ t: 'fill', text: text, send: true, keep: true }); return true;
  }
  window.addEventListener('message', function (e) {
    var d = e.data; if (!d || d.ak !== 1 || e.source !== window.parent) return;
    if (d.t === 'story') { storyBlocks = d.blocks || []; if (tab === 'story' && st && !st.battle) render(); }
    else if (d.t === 'busy') { busy = !!d.on; if (tab === 'story') render(); }
    else if (d.t === 'consumed') { if (st) { st.digest = []; if (st.lastBattle) st.lastBattle.reported = true; if (PP) PP.consumed(st, d.keys || []); save(); } }
    else if (d.t === 'fillres') toast(d.s);
    else if (d.t === 'stat') bridgeStat = d.s || '';
    else if (d.t === 'events') {
      if (!st) return post({ t: 'ingested', id: d.id, status: 'nosave' });
      var r = AI.process(st, d.text, d.reply || '', d.id); save();
      var got = r.auto.filter(function (x) { return !x.record; }).map(function (x) { return x.label; }), rec = r.auto.filter(function (x) { return x.record; }).map(function (x) { return x.label; });
      var msg = [got.length ? '已入帳：' + got.join('、') : '', rec.length ? '見聞：' + rec.join('、') : '', r.confirm.length ? r.confirm.length + ' 件待確認' : '', r.rejected.length ? r.rejected.length + ' 件未採用' : ''].filter(Boolean).join('｜');
      post({ t: 'ingested', id: d.id, status: 'ok', msg: msg, notify: got.length + r.confirm.length > 0 }); pendingHint();
      if (got.length || rec.length) toast([got.length ? '已入帳：' + got.join('、') : '', rec.length ? '見聞：' + rec.join('、') : ''].filter(Boolean).join('｜'));
      else if (r.confirm.length) toast('AI 提出 ' + r.confirm.length + ' 件獎勵，劇情裡找不到對應的段落，請到「劇情」頁確認');
      render();
    } else if (d.t === 'conv') onConv(d.id, d.u);
  });
  function onConv(id, u) {
    if (!id) return;
    var bak = KS.get('conv.' + id);
    if (!st) { if (bak) { try { st = JSON.parse(bak); W.ensure(st); KS.set(KEY, bak); toast('已載入這個對話的進度'); render(); } catch (e) {} } else pendingConv = id; return; }
    if (!st.conv) { st.conv = id; save(); return; }
    if (st.conv === id) return;
    if (bak) { try { st = JSON.parse(bak); W.ensure(st); KS.set(KEY, bak); arm(); toast('切換到這個對話的進度'); render(); } catch (e) {} return; }
    modal('<h3>這是新的對話</h3><p>要把目前的進度（' + esc(st.hero.name) + '，' + C.dateOf(st.day).label + '）帶到這個對話繼續玩，還是重新登記一位新英雄？</p>' +
      '<button class="btn pri" id="cvGo">接續進度</button> <button class="btn" id="cvNew">重新開始</button>');
    $('#cvGo').onclick = function () { $('#modal').style.display = 'none'; st.conv = id; save(); sendToAI('【接續進度】我回來了，請接著上次的局勢繼續。（最近大事：' + st.log.filter(function (x) { return x.lvl === 'narrate'; }).slice(-6).map(function (x) { return x.text; }).join('；') + '）'); render(); };
    $('#cvNew').onclick = function () { $('#modal').style.display = 'none'; save(); st = null; KS.del(KEY); pendingConv = id; render(); };
  }
  var pendingConv = null;
  function act(r, okMsg) { if (r && r.ok === false) { toast(r.err || r.reason || '無法執行'); return false; } save(); if (okMsg) toast(okMsg); render(); return true; }

  KS.onError = function (e) { var b = $('#banner'); if (b) { b.style.display = 'block'; b.textContent = '存檔失敗（' + e.msg + '），請到「存檔」頁匯出 JSON 備份。'; } };

  /* ---------- 新遊戲 ---------- */
  function renderNew() {
    var apt = Object.keys(C.data().rules.aptitude);
    app.innerHTML =
      '<div class="card" style="margin-top:16px;padding:0;overflow:hidden">' + pic('ark_port_bell', 'hero-img') + '</div><div class="card"><h3>英雄名冊登記</h3>' +
      '<p class="dim">三界埠・鐘樓下。薇拉把名冊攤開在你面前。（目前開放天堂、亡靈王國、地獄軍團，其他陣營製作中。）</p>' +
      '<p>你的名字<br><input id="nName" maxlength="12" placeholder="輸入名字"></p>' +
      '<p>效忠的陣營<br><select id="nFac">' + Object.keys(C.data().factions).sort(function (a, b) { return (C.data().factions[a].order || 99) - (C.data().factions[b].order || 99); }).map(function (k) { var f = C.data().factions[k]; return '<option value="' + k + '">' + esc(f.name) + '（' + esc(f.region) + '）</option>'; }).join('') + '</select></p>' +
      '<p>你比較擅長什麼？<br>' + apt.map(function (a, i) { return '<label class="opt"><input type="radio" name="apt" value="' + a + '"' + (i === 4 ? ' checked' : '') + '>' + a + '</label>'; }).join('') +
      '<label class="opt"><input type="radio" name="apt" value="custom">我想自己分配</label></p>' +
      '<p id="custom" style="display:none">攻擊 <input type="number" id="aAtk" min="0" max="4" value="3"> 防禦 <input type="number" id="aDef" min="0" max="4" value="3"> 魔力 <input type="number" id="aPow" min="0" max="4" value="2"> 知識 <input type="number" id="aKnow" min="0" max="4" value="2"><br><span class="dim">總和 10，單項不超過 4</span></p>' +
      '<p>領地名稱（可以之後在劇情裡取）<br><input id="nTown" maxlength="10" placeholder="例：晨光鎮"></p>' +
      '<p>穿越前的你（只寫進系統面板，薇拉看不見，選填）<br><input id="nBg" maxlength="40" placeholder="例：28歲上班族，加班到半夜在公車上睡著" style="width:100%"></p>' +
      '<button class="btn pri" id="nGo">宣誓登記</button></div>' +
      '<div class="foot">阿爾坎瑟斯：異界領主 V2.0｜面板 ' + VERSION + '｜存檔：' + KS.mode + '</div>';
    app.querySelectorAll('input[name=apt]').forEach(function (r) { r.onchange = function () { $('#custom').style.display = $('input[name=apt]:checked').value === 'custom' ? 'block' : 'none'; }; });
    $('#nGo').onclick = function () {
      var a = $('input[name=apt]:checked').value, o = { faction: $('#nFac').value, heroName: $('#nName').value.trim() || '無名', townName: $('#nTown').value.trim(), seed: Date.now() };
      if (a === 'custom') o.attrs = { atk: +$('#aAtk').value, def: +$('#aDef').value, pow: +$('#aPow').value, know: +$('#aKnow').value };
      else o.aptitude = a;
      try { st = C.newGame(o); } catch (e) { toast(e.message); return; }
      st.bg = $('#nBg').value.trim(); st.apt = a === 'custom' ? '自己分配' : a;
      if (pendingConv) { st.conv = pendingConv; pendingConv = null; }
      save(); tab = EMB ? 'story' : 'home'; render();
      if (EMB) sendToAI('【開局】我在三界埠鐘樓下的英雄名冊上寫下名字「' + st.hero.name + '」，宣誓效忠' + C.fac(st).name + '。薇拉問我擅長什麼，我回答：' + st.apt + '。' + (st.town.name ? '我想把領地取名為「' + st.town.name + '」。' : '') + (st.bg ? '（穿越前：' + st.bg + '）' : ''));
    };
  }

  /* ---------- 共用框架 ---------- */
  var TABS = [['story', '劇情'], ['home', '總覽'], ['map', '地圖'], ['town', '城鎮'], ['recruit', '招募'], ['army', '部隊'], ['hero', '英雄'], ['diplo', '外交'], ['people', '見聞'], ['market', '市場'], ['log', '紀錄'], ['sys', '存檔']];
  function frame(body) {
    var d = C.dateOf(st.day), f = C.fac(st);
    var resHtml = C.RES.map(function (k) { return '<span>' + C.resName(st, k) + ' <b>' + fmt(st.res[k]) + '</b></span>'; }).join('');
    app.innerHTML =
      '<div class="top"><div class="bar"><span class="date">' + d.label + '・' + d.season + '</span>' +
      '<span>' + esc(st.town.name || '（未命名的領地）') + ' Lv' + st.town.main + '</span><span class="dim">' + f.name + '</span><span>📍' + esc(W.node(st.map.at).name) + '</span>' +
      '<div class="res">' + resHtml + '</div></div>' +
      '<div class="tabs">' + TABS.map(function (t) { return '<button data-t="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="banner" id="banner"></div>' + body +
      '<div class="foot">面板 ' + VERSION + '｜存檔 ' + KS.mode + '｜修訂 ' + st.rev + '</div>' +
      '<div class="endday">' + (st.pendingSiege ? '<button class="btn pri" id="endDay" style="background:#a33">迎戰' + esc(SG.threatName(st)) + ' ⚔</button>' : '<button class="btn pri" id="endDay">結束今天 ▶</button>') + '</div>';
    app.querySelectorAll('.tabs button').forEach(function (b) { b.onclick = function () { tab = b.dataset.t; render(); window.scrollTo(0, 0); }; });
    $('#endDay').onclick = st.pendingSiege ? startSiege : endDay;
    if (KS.lastError) KS.onError(KS.lastError);
  }

  function startSiege() {
    var r = SG.startSiege(st); save();
    if (!r.ok) return toast(r.err);
    if (r.auto) { modal('<h3>守城</h3>' + r.events.map(function (e) { return '<p>' + esc(e.text) + '</p>'; }).join('') + '<button class="btn pri" id="mOk">好</button>'); }
    render();
  }
  function endDay() {
    if (st.battle) { toast('戰鬥中不能結束今天'); return; }
    if (st.pendingSiege) return startSiege();
    var ev = C.endDay(st); save();
    var show = ev.filter(function (e) { return e.lvl !== 'silent'; });
    if (show.length) modal('<h3>' + C.dateOf(st.day).label + '</h3>' + show.map(function (e) { return '<p>' + esc(e.text) + '</p>'; }).join('') + '<button class="btn pri" id="mOk">好</button>');
    else toast('進入' + C.dateOf(st.day).label);
    render();
  }
  function modal(html) {
    var m = $('#modal'); $('#modalBody').innerHTML = html; m.style.display = 'flex';
    var ok = $('#mOk'); if (ok) ok.onclick = function () { m.style.display = 'none'; };
  }

  function nextHint() {
    if (!C.atHome(st)) return ['英雄在「' + W.node(st.map.at).name + '」。可以在地圖頁繼續行軍，或回領地招募', 'map'];
    for (var t = 7; t >= 1; t--) if (st.avail[t] > 0 && C.maxRecruit(st, t, false) > 0) return ['有新兵可以招募：' + C.unitOf(st, t, false).name + ' ' + st.avail[t] + ' 名', 'recruit'];
    if (!st.town.queue.length) {
      var ok = C.listBuilds(st).filter(function (b) { return b.ok; });
      if (ok.length) return ['工地空著，有 ' + ok.length + ' 項建築可以開工', 'town'];
      return ['工地空著，但資源不夠蓋任何東西。可以到市場換資源，或結束今天等週結算', 'market'];
    }
    return ['工程進行中，結束今天讓時間往前走', null];
  }

  /* ---------- 各頁 ---------- */
  function pageHome() {
    var d = C.dateOf(st.day), inc = C.weeklyIncome(st), toWeek = 8 - d.dow, h = nextHint();
    var q = st.town.queue.map(function (x) { return '<div class="row"><div class="main">' + esc(x.name) + '<div class="sub">剩 ' + x.left + ' 日（共 ' + x.days + ' 日）</div></div></div>'; }).join('') || '<div class="dim">工地空著</div>';
    var army = st.army.map(function (s) { var u = C.unitById(st, s.u); return u.name + ' ×' + s.n; }).join('、');
    return '<div class="card" style="padding:0;overflow:hidden">' + pic((C.fac(st).town || {}).img, 'hero-img town-img') + '</div>' + tutorialCard() + '<div class="card next"><h3>下一步</h3>' + esc(h[0]) + (h[1] ? ' <button class="btn" data-go="' + h[1] + '">前往</button>' : '') + '</div>' +
      '<div class="card"><h3>本週</h3><div class="grid">' +
      '<div class="stat"><div class="k">距週結算</div><div class="v">' + toWeek + ' 日</div></div>' +
      C.RES.map(function (k) { return '<div class="stat"><div class="k">週產 ' + C.resName(st, k) + '</div><div class="v">+' + fmt(inc[k]) + '</div></div>'; }).join('') +
      '</div></div>' +
      siegeCard() +
      '<div class="card"><h3>工地</h3>' + q + '</div>' +
      '<div class="card"><h3>部隊</h3>' + esc(army) + '</div>';
  }
  function siegeCard() {
    if (!SG) return '';
    SG.ensure(st);
    var nx = st.siege.next, left = nx.day - st.day, dv = C.defOf(st), warn = left <= C.data().rules.siege.warnDays;
    var gar = st.garrison.map(function (s) { return C.unitById(st, s.u).name + ' ×' + s.n; }).join('、') || '沒有駐軍';
    var dtxt = (dv.wall ? C.data().rules.defense.wall.names[dv.wall - 1] : '沒有城牆') + '｜箭塔 ' + dv.tower + ' 座｜結界祭壇 Lv' + dv.altar;
    var aid = DP && C.data().rules.diplo ? DP.allyAid(st) : null, aidTxt = aid ? '<div class="sub good">同盟的' + DP.facName(aid.fac) + '會派 ' + C.neutralById(aid.id).name + ' ' + aid.n + ' 名助守</div>' : '';
    if (st.pendingSiege) { var th = SG.threat(st); return '<div class="card bad"><h3>⚔ ' + esc(th.name) + '兵臨城下</h3>' + esc(SG.waveText(th.stacks)) + '<div class="sub">英雄部隊和駐軍一起守城。城防：' + esc(dtxt) + '</div>' + aidTxt + '<button class="btn pri" data-siege="1" style="margin-top:6px">迎戰</button></div>'; }
    var rd = st.siege.raid, raid = '';
    if (rd) { var rl = rd.day - st.day, rw = rl <= C.data().rules.diplo.raid.warnDays; raid = '<div class="card' + (rw ? ' bad' : '') + '"><h3>' + esc((rd.leader ? rd.leader + '率領的' : '') + DP.facName(rd.fac)) + '軍</h3>' + (rw ? '<b>' + rl + ' 天後</b>攻打領地（第' + rd.week + '週最後一天）：' + esc(SG.waveText(rd.stacks)) : '外交敵對的' + esc(DP.facName(rd.fac)) + '打算在第' + rd.week + '週最後一天（' + rl + ' 天後）派軍攻城，接近時會預警') + '<div class="sub">' + (rd.leader ? esc(rd.leader) + '親自帶隊，關係再好也不會撤兵' : DP.locked(st, rd.fac) ? '不共戴天的死敵，談不攏，只能守住（死敵約每 8 週來一次）' : '關係改善到「冷淡」以上，對方就會撤回計畫（到「外交」頁贈禮）') + '</div></div>'; }
    return raid + '<div class="card' + (warn ? ' bad' : '') + '"><h3>裂隙怪潮</h3>' +
      (warn ? '<b>' + left + ' 天後</b>來襲（第' + nx.week + '週最後一天）：' + esc(SG.waveText(nx.stacks)) : '下一波：第' + nx.week + '週最後一天（' + left + ' 天後）' + (left <= 14 ? '，規模約 ' + esc(SG.waveText(nx.stacks)) : '，接近時會預警')) +
      '<div class="sub">城防：' + esc(dtxt) + '</div><div class="sub">駐軍：' + esc(gar) + (C.atHome(st) ? '' : '｜英雄不在領地，怪潮來時由駐軍和城防自動守城') + '</div>' + aidTxt + '</div>';
  }
  function pageTown() {
    var T = st.town, f = C.fac(st);
    var built = '<div class="grid">' +
      '<div class="stat">' + pic(f.buildings.main.img, 'bi') + '<div class="k">' + f.buildings.main.name + '</div><div class="v">Lv' + T.main + '</div></div>' +
      '<div class="stat">' + pic(f.buildings.lumber.img, 'bi') + '<div class="k">' + f.buildings.lumber.name + '</div><div class="v">Lv' + T.lumber + '</div></div>' +
      '<div class="stat">' + pic(f.buildings.mine.img, 'bi') + '<div class="k">' + f.buildings.mine.name + '</div><div class="v">Lv' + T.mine + '</div></div>' +
      '<div class="stat">' + pic(f.buildings.refine.img, 'bi') + '<div class="k">' + f.buildings.refine.name + '</div><div class="v">Lv' + T.refine + '</div></div>' +
      f.buildings.dwell.map(function (b) { var dw = T.dwell[b.tier]; return '<div class="stat' + (dw.built ? '' : ' off') + '">' + pic(b.img, 'bi') + '<div class="k">' + b.tier + '階 ' + b.name + '</div><div class="v ' + (dw.built ? 'good' : 'dim') + '">' + (dw.ext ? '已擴建' : dw.built ? '已建成' : '未建') + '</div></div>'; }).join('') +
      '<div class="stat' + (T.special ? '' : ' off') + '">' + pic(f.buildings.special.img, 'bi') + '<div class="k">' + f.buildings.special.name + '</div><div class="v ' + (T.special ? 'good' : 'dim') + '">' + (T.special ? '已建成' : '未建') + '</div></div>' +
      defStats() + '</div>';
    var list = C.listBuilds(st).map(function (b) {
      return '<div class="row"><div class="main">' + esc(b.name) + ' <span class="tag">' + b.days + ' 日</span><div class="sub">' + costText(b.cost) + '</div>' +
        (b.reason ? '<div class="sub bad">' + esc(b.reason) + '</div>' : '') + '</div>' +
        '<button class="btn pri" data-build="' + b.kind + ':' + b.tier + '"' + (b.ok ? '' : ' disabled') + '>開工</button></div>';
    }).join('');
    var nameCard = '<div class="card"><h3>領地名稱</h3><div style="display:flex;gap:6px"><input id="tName" maxlength="12" value="' + esc(T.name || '') + '" placeholder="還沒取名（可以和薇拉商量後填上）" style="flex:1;font:inherit;color:var(--text);background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:6px"><button class="btn" id="tNameGo">命名</button></div></div>';
    return nameCard + '<div class="card"><h3>現有建築</h3>' + built + '</div><div class="card"><h3>可以蓋的建築</h3><div class="sub dim">工地一次只能蓋一件；開工時就扣資源。</div>' + list + '</div>';
  }
  function defStats() {
    var dv = C.defOf(st), dc = C.data().rules.defense; if (!dc) return '';
    var one = function (k, icon, label, val) { return '<div class="stat' + (dv[k] ? '' : ' off') + '">' + pic('ark_def_' + k, 'bi') + '<div class="k">' + icon + ' ' + label + '</div><div class="v ' + (dv[k] ? 'good' : 'dim') + '">' + val + '</div></div>'; };
    return one('wall', '🧱', '城牆', dv.wall ? dc.wall.names[dv.wall - 1] : '未建') + one('tower', '🏹', '箭塔', dv.tower ? dv.tower + ' 座' : '未建') + one('altar', '🔯', '結界祭壇', dv.altar ? 'Lv' + dv.altar : '未建');
  }
  function pageRecruit() {
    var f = C.fac(st), rows = '';
    var away = C.atHome(st) ? '' : '<div class="card bad">英雄目前在「' + esc(W.node(st.map.at).name) + '」，要回到領地才能招募與升級兵種。</div>';
    for (var t = 1; t <= 7; t++) {
      var dw = st.town.dwell[t], g = C.weeklyGrowth(st, t);
      [false, true].forEach(function (up) {
        var u = C.unitOf(st, t, up), p = C.priceOf(t, up);
        var can = dw.built && (!up || dw.ext), max = can ? C.maxRecruit(st, t, up) : 0;
        var why = !dw.built ? '需要' + f.buildings.dwell[t - 1].name : up && !dw.ext ? '需要' + f.buildings.dwell[t - 1].ext : '';
        rows += '<div class="row">' + pic(u.img) + '<div class="main">' + t + '階 ' + u.name + (up ? ' <span class="tag">升級</span>' : '') +
          '<div class="sub">每隻 ' + costText(p) + '｜攻' + u.atk + ' 防' + u.def + ' 傷' + u.dmg.join('-') + ' 命' + u.hp + ' 速' + u.spd + abilText(u) + '</div>' +
          (why ? '<div class="sub dim">' + why + '</div>' : (up ? '' : '<div class="sub">名額 ' + st.avail[t] + '（每週 +' + g + '）</div>')) + '</div>' +
          (can ? '<input type="number" min="1" max="' + max + '" value="' + max + '" id="rq' + t + up + '"><button class="btn pri" data-rec="' + t + ':' + (up ? 1 : 0) + '"' + (max ? '' : ' disabled') + '>招募</button>' : '') + '</div>';
      });
    }
    return away + '<div class="card"><h3>招募</h3><div class="sub dim">基本與升級兵種共用同一階的名額。名額每週結算時增加，沒用完會累積。</div>' + rows + '</div>';
  }
  function abilText(u) {
    var a = u.abil, o = [];
    if (a.shots) o.push('遠程' + a.shots + '發'); if (a.doubleShot) o.push('連射'); if (a.fly) o.push('飛行');
    if (a.retal === 2) o.push('反擊兩次'); if (a.retal === 'inf') o.push('無限反擊'); if (a.defendX2) o.push('防禦姿態加倍');
    if (a.heal) o.push('治療' + a.heal); if (a.noMeleePenalty) o.push('近戰無懲罰'); if (a.charge) o.push('衝鋒'); if (a.resurrect) o.push('復活');
    if (a.vsTag) { var TN = { undead: '亡靈', demon: '惡魔', celestial: '天界', living: '活物' }; o.push('克制' + Object.keys(a.vsTag).map(function (k) { return TN[k] || k; }).join('與')); }
    if (a.noRetal) o.push('敵人無法反擊'); if (a.drain) o.push('吸血'); if (a.deathBlow) o.push('致命一擊'); if (a.splash) o.push('波及相鄰');
    if (a.terror) o.push('震懾'); if (a.root) o.push(u.tags.indexOf('swamp') >= 0 ? '纏繞' : '樹根纏繞'); if (a.poison) o.push('毒' + Math.round(a.poison * 100) + '%'); if (a.fireShield) o.push('烈焰反噬'); if (a.spellResist) o.push('魔法抗性' + Math.round(a.spellResist * 100) + '%'); if (a.repair) o.push('修理機械' + a.repair); if (u.tags.indexOf('construct') >= 0) o.push('機械');
    return o.length ? '｜' + o.join('、') : '';
  }
  function pageArmy() {
    var rows = st.army.map(function (s, i) {
      var u = C.unitById(st, s.u), ui = C.upgradeInfo(st, i);
      var upBtn = ui && ui.to ? '<button class="btn" data-up="' + i + '"' + (ui.ok ? '' : ' disabled') + '>升級→' + ui.to.name + '（每隻 ' + costText(ui.per) + '）</button>' : ui && ui.reason ? '<span class="sub dim">' + esc(ui.reason) + '</span>' : '';
      return '<div class="row">' + pic(u.img) + '<div class="main">' + u.name + ' ×' + s.n + '<div class="sub">' + u.tier + '階｜攻' + u.atk + ' 防' + u.def + ' 傷' + u.dmg.join('-') + ' 命' + u.hp + ' 速' + u.spd + abilText(u) + '</div><div style="margin-top:4px">' + upBtn + '</div></div>' +
        (C.atHome(st) && SG ? '<button class="btn" data-gar="army:' + i + '">留駐</button>' : '') + '<button class="btn" data-dis="' + i + '">遣散</button></div>';
    }).join('');
    var gar = '';
    if (SG) {
      SG.ensure(st);
      gar = '<div class="card"><h3>駐軍（' + st.garrison.length + '/7 隊）</h3><div class="sub dim">留在領地的部隊。英雄不在時，怪潮來襲由駐軍和城防自動守城；英雄在城裡時，駐軍和英雄部隊一起上場。英雄要在領地才能調動。</div>' +
        (st.garrison.map(function (s, i) { var u = C.unitById(st, s.u); return '<div class="row">' + pic(u.img) + '<div class="main">' + u.name + ' ×' + s.n + '<div class="sub">' + u.tier + '階' + abilText(u) + '</div></div>' + (C.atHome(st) ? '<button class="btn" data-gar="garrison:' + i + '">帶走</button>' : '') + '</div>'; }).join('') || '<div class="dim">沒有駐軍</div>') + '</div>';
    }
    return '<div class="card"><h3>部隊（' + st.army.length + '/7 隊）</h3>' + rows + '</div>' + gar;
  }
  function pageHero() {
    var h = st.hero, sp = C.data().spells;
    return '<div class="card"><h3>' + esc(h.name) + '</h3><div class="grid">' +
      '<div class="stat"><div class="k">等級</div><div class="v">' + h.lv + '</div></div>' +
      '<div class="stat"><div class="k">經驗</div><div class="v">' + h.xp + '/' + C.xpNeed(h.lv) + '</div></div>' +
      '<div class="stat"><div class="k">法力</div><div class="v">' + h.mana + '/' + C.maxManaOf(st) + '</div></div>' +
      '<div class="stat"><div class="k">攻擊</div><div class="v">' + h.atk + bonus('atk') + '</div></div>' +
      '<div class="stat"><div class="k">防禦</div><div class="v">' + h.def + bonus('def') + '</div></div>' +
      '<div class="stat"><div class="k">魔力</div><div class="v">' + h.pow + bonus('pow') + '</div></div>' +
      '<div class="stat"><div class="k">知識</div><div class="v">' + h.know + bonus('know') + '</div></div></div></div>' +
      '<div class="card"><h3>法術書</h3>' + C.fac(st).spells.map(function (id, i) {
        var s = sp[id], have = h.spells.indexOf(id) >= 0, need = C.data().rules.spellUnlock[i];
        return '<div class="row"><div class="main">' + s.name + ' <span class="tag">法力 ' + s.cost + '</span><div class="sub">' + esc(s.desc) + '</div></div><span class="' + (have ? 'good' : 'dim') + '">' + (have ? '已習得' : need + ' 級解鎖') + '</span></div>';
      }).join('') + '<div class="sub dim">法術在戰鬥中施放，每回合一次。</div></div>' +
      heroSkills() + heroEquip();
  }
  function bonus(k) { var e = C.eff(st)[k]; return e ? '<span class="good" style="font-size:13px"> +' + e + '</span>' : ''; }
  function pageDiplo() {
    DP.ensure(st);
    var R = C.data().rules.diplo, home = C.atHome(st), nb = DP.neighbors(st), q = st.diplo.req, cost = DP.giftCost(st);
    var LVC = ['bad', 'bad', 'dim', 'good', 'good'];
    var rows = DP.others(st).map(function (f) {
      var lv = DP.level(st, f), pts = st.diplo.pts[f], lk = DP.locked(st, f), war = DP.warOn(st, f), t = DP.warTerms(st, f), gave = st.diplo.gift[f] === C.dateOf(st.day).week;
      var bar = '<div style="height:6px;background:var(--panel2);border-radius:3px;margin:4px 0"><div style="height:6px;width:' + ((pts + 100) / 2) + '%;background:' + (pts <= -20 ? 'var(--bad)' : pts >= 20 ? 'var(--good)' : '#888') + ';border-radius:3px"></div></div>';
      return '<div class="row"><div class="main">' + esc(DP.facName(f)) + ' <span class="tag ' + LVC[lv] + '">' + R.levels[lv] + '</span>' + (nb.indexOf(f) >= 0 ? '<span class="tag">邊境鄰國</span>' : '') + (war ? '<span class="tag bad">開戰授權到 ' + C.dateOf(st.diplo.war[f]).label + '</span>' : '') + bar +
        '<div class="sub">' + (lk ? '不共戴天的死敵，關係永遠是敵對' : '申請開戰：約 ' + t.days + ' 天回覆、核准機率 ' + Math.round(t.chance * 100) + '%' + (lv >= 3 ? '（攻打友邦會損失聲望）' : '')) + '</div></div>' +
        '<div style="display:flex;flex-direction:column;gap:4px">' + (lk ? '' : '<button class="btn" data-gift="' + f + '"' + (!home || gave || st.res.gold < cost ? ' disabled' : '') + '>' + (gave ? '本週已送' : '贈禮') + '</button>') +
        '<button class="btn" data-war="' + f + '"' + (!home || q || war ? ' disabled' : '') + '>申請開戰</button></div></div>';
    }).join('');
    var head = '<div class="card"><h3>外交</h3><div class="sub">贈禮：金幣 ' + fmt(cost) + '，關係 +' + R.gift.pts + '，每個陣營每週一次。關係每週會慢慢回到原本的立場（好感消退得快，仇恨記得久）。敵對的邊境鄰國會定期派軍攻城；同盟的陣營會在守城時派援軍。' + (home ? '' : '<br><b class="bad">英雄要在領地才能派使者或申請開戰。</b>') + '</div>' +
      (q ? '<p>傳令已出發：申請攻打' + esc(DP.facName(q.fac)) + '，約' + C.dateOf(q.due).label + '回覆。</p>' : '') + rows + '</div>';
    var o = st.other, oc = '';
    if (st.endgame && st.endgame.open && !st.endgame.ending) oc += '<div class="card next"><h3>✦ 歸途裂隙</h3><p>' + esc(st.endgame.bossDown ? EG.pathState(st).text : '座標已經浮現在面板上，歸途之影守在裂隙前。到地圖上的「歸途裂隙」挑戰它。') + '</p></div>';
    if (o && o.stage === 'rumor') oc += '<div class="card"><h3>傳聞</h3><p>' + esc(DP.facName(o.fac)) + '那邊有個崛起得很快的新領主，沒人知道他從哪裡來。</p><div class="sub dim">也許在三界埠或' + esc(DP.facName(o.fac)) + '交界能遇上。</div></div>';
    if (o && o.captive) oc += '<div class="card bad"><h3>俘虜：' + esc(o.name) + '</h3><p>他被押在你面前，等你決定。處決之後，世上就只剩你一個異界者，回家的路也會跟著關上。</p><button class="btn" data-judge="kill">處決</button> <button class="btn pri" data-judge="spare">放他走</button></div>';
    if (o && o.met) oc += '<div class="card"><h3>另一位異界者</h3><div class="row"><div class="main">' + esc(o.name) + '<div class="sub">' + esc(DP.facName(o.fac)) + '的拓荒領主' + (!o.alive ? '（已身亡）' : o.gone ? '（已經回到原本的世界）' : o.vendetta ? '（正帶兵前來算帳）' : '') + '</div></div><span class="tag ' + (o.rel < 0 ? 'bad' : o.rel >= 1 ? 'good' : '') + '">' + DP.relName(st) + '</span></div><div class="sub dim">關係由你們之間的往來決定（劇情裡的行動）。</div></div>';
    return head + oc;
  }
  function pagePeople() {
    PP.ensure(st);
    var F = C.data().factions;
    function av(n, p) {
      if (p.img) return pic(p.img, 'th', 44);
      return '<span class="th" style="width:44px;height:44px;display:inline-flex;align-items:center;justify-content:center;border-radius:8px;background:var(--panel2);color:var(--gold,#e2c275);font-weight:bold;flex:none">' + esc(n.slice(0, 1)) + '</span>';
    }
    var names = Object.keys(st.people).sort(function (a, b) { var A = st.people[a], B = st.people[b]; return ((A.gone ? 1 : 0) - (B.gone ? 1 : 0)) || ((B.upd || 0) - (A.upd || 0)); });
    var ppl = names.map(function (n) {
      var p = st.people[n], fac = p.fac && F[p.fac] ? F[p.fac].name : '';
      return '<div class="row"' + (p.gone ? ' style="opacity:.55"' : '') + '>' + av(n, p) + '<div class="main" style="margin-left:8px">' + esc(n) + (fac ? ' <span class="tag">' + esc(fac) + '</span>' : '') + (p.gone ? ' <span class="tag bad">' + esc(p.gone) + '</span>' : '') +
        '<div class="sub">' + esc([p.who, p.desc].filter(Boolean).join('｜') || '（還不太了解）') + '</div>' +
        '<div class="sub dim">' + (p.where ? '最近在 ' + esc(p.where) + '｜' : '') + '初識於' + C.dateOf(p.met || 1).label + '</div></div>' +
        (p.fixed ? '' : '<button class="btn" data-pdel="p|' + esc(n) + '" title="刪除">✕</button>') + '</div>';
    }).join('') || '<div class="dim">還沒有記下任何人。劇情裡遇到有名字的人物，會自動記在這裡。</div>';
    var keeps = st.keeps.map(function (x) { return '<div class="row"><div class="main">' + esc(x.name) + '<div class="sub">' + esc(x.desc || '') + (x.from ? '｜得自' + esc(x.from) : '') + '</div></div><button class="btn" data-pdel="k|' + esc(x.name) + '">✕</button></div>'; }).join('') || '<div class="dim">空的。劇情裡拿到的信物、鑰匙、密信會放在這裡（沒有數值效果）。</div>';
    var open = st.clues.filter(function (x) { return !x.done; }), done = st.clues.filter(function (x) { return x.done; });
    var clue = function (x) { return '<div class="row"' + (x.done ? ' style="opacity:.55"' : '') + '><div class="main">' + esc(x.name) + (x.stage ? ' <span class="tag">' + esc(x.stage) + '</span>' : '') + (x.done ? ' <span class="tag good">已結案</span>' : '') + '<div class="sub">' + esc(x.text || '') + '</div></div><button class="btn" data-pdel="c|' + esc(x.name) + '">✕</button></div>'; };
    var notes = (st.notes || []).slice(-10).reverse().map(function (x) { return '<div><span class="dim">' + C.dateOf(x.day).label + '</span>　' + esc(x.text) + '</div>'; }).join('');
    return '<div class="card"><h3>人物</h3><div class="sub dim" style="margin-bottom:6px">劇情裡出現的人物由 AI 記下。之後你在訊息裡提到他們，面板會把資料一起附給 AI，讓前後一致。</div>' + ppl + '</div>' +
      '<div class="card"><h3>線索</h3>' + (open.concat(done).map(clue).join('') || '<div class="dim">還沒有線索。</div>') + '</div>' +
      '<div class="card"><h3>行囊</h3>' + keeps + '</div>' +
      (notes ? '<div class="card log"><h3>情報</h3>' + notes + '</div>' : '');
  }
  function pageMarket() {
    var opts = C.RES.map(function (k) { return '<option value="' + k + '">' + C.resName(st, k) + '</option>'; }).join('');
    return '<div class="card"><h3>市場</h3><div class="sub dim">匯率：1 礦石＝2 木材＝5 金幣。' + C.resName(st, 'rare') + '只能賣，1 單位＝20 金幣；買稀有資源要到三界埠。</div>' +
      '<p>拿出 <input type="number" id="mAmt" min="1" value="10"> <select id="mFrom">' + opts + '</select> 換成 <select id="mTo">' + opts + '</select></p>' +
      '<p id="mQuote" class="dim"></p><button class="btn pri" id="mGo">交換</button></div>';
  }
  function pageLog() {
    return '<div class="card log"><h3>紀錄</h3>' + st.log.slice().reverse().slice(0, 120).map(function (e) {
      return '<div><span class="dim">' + C.dateOf(e.day).label + '</span>　' + esc(e.text) + '</div>';
    }).join('') + '</div>';
  }
  function pageSys() {
    return '<div class="card"><h3>存檔</h3><p class="dim">存檔模式：' + KS.mode + '。每次操作自動存檔。換裝置前請先匯出。</p>' +
      '<button class="btn" id="sExp">匯出 JSON</button> <label class="btn">匯入 JSON<input type="file" id="sImp" accept=".json" style="display:none"></label> ' +
      '<button class="btn" id="sNew" style="border-color:var(--bad)">重新開始</button></div>';
  }

  /* ---------- 城外（M2：巡邏城郊；M3 換成大地圖） ---------- */
  var LV_W = [['weak', 30], ['normal', 40], ['strong', 20], ['deadly', 10]];
  function todayPatrol() {
    if (!st.patrol || st.patrol.day !== st.day) {
      var x = (st.seed * 31 + st.day * 7919) % 100, lv = 'normal';
      for (var i = 0, acc = 0; i < LV_W.length; i++) { acc += LV_W[i][1]; if (x < acc) { lv = LV_W[i][0]; break; } }
      st.patrol = { day: st.day, done: false, enc: C.makeEncounter(st, lv, st.seed + st.day * 131) };
      save();
    }
    return st.patrol;
  }
  function vague(n) { return n < 5 ? '幾隻（1～4）' : n < 10 ? '一小群（5～9）' : n < 20 ? '一群（10～19）' : n < 50 ? '很多（20～49）' : n < 100 ? '大群（50～99）' : '成群結隊（100 以上）'; }
  /* ---------- 新手任務（薇拉交代的五件事） ---------- */
  function nodeName(id) { var n = (C.data().map.nodes || []).filter(function (x) { return x.id === id; })[0]; return n ? n.name : id; }
  function tutorialSteps() {
    var has = function (type) { return st.log.some(function (x) { return x.type === type; }); };
    var owned = st.map && ['saw', 'pit'].some(function (k) { return st.map.nodes[k] && st.map.nodes[k].owned; });
    return [
      ['到「城鎮」開工一棟建築（例如' + C.fac(st).buildings.dwell[0].ext + '）', has('build.start')],
      ['到「地圖」的領地，巡邏城郊打一仗', !!st.lastBattle],
      ['出城佔領' + nodeName('saw') + '或' + nodeName('pit'), owned],
      ['按「結束今天」，撐到第一次週結算（第 7 天結束）', st.day > 7],
      ['用新的名額招募士兵', has('recruit')]
    ];
  }
  function tutorialCard() {
    if (st.tutorialOff) return '';
    var steps = tutorialSteps(), done = steps.filter(function (x) { return x[1]; }).length;
    if (done === steps.length) return '<div class="card"><h3>新手任務完成</h3><p>薇拉交代的事都做完了。接下來就看你怎麼經營領地。</p><button class="btn" id="tutOff">收起</button></div>';
    return '<div class="card"><h3>新手任務（' + done + '/' + steps.length + '）</h3>' + steps.map(function (x) { return '<div class="sub" style="padding:3px 0">' + (x[1] ? '✅ ' : '⬜ ') + x[0] + '</div>'; }).join('') + '<button class="btn" id="tutOff" style="margin-top:6px">不需要，收起</button></div>';
  }
  function bindHome() { var b = $('#tutOff'); if (b) b.onclick = function () { st.tutorialOff = true; save(); render(); }; }

  /* ---------- 劇情頁 ---------- */
  function pageStory() {
    var html = '';
    if (!EMB) html += '<div class="card dim">目前是獨立網頁模式（本機試玩）。劇情要從 LunaTalk 卡片右下角的 📟 打開面板才會出現。</div>';
    var pend = st.aiPending || [];
    if (pend.length) html += '<div class="card next"><h3>AI 提出的獎勵（要你同意才入帳）</h3>' + pend.map(function (x) {
      return '<div class="row"><div class="main">' + esc(x.label) + (x.quoteOk === false ? '<div class="sub bad">正文裡找不到對應的描述</div>' : '') + '</div><button class="btn pri" data-acc="' + esc(x.key) + '">收下</button><button class="btn" data-rej="' + esc(x.key) + '">略過</button></div>';
    }).join('') + '</div>';
    var acts = [];
    if (st.lastBattle && !st.lastBattle.reported) acts.push('<button class="btn pri" id="sBattle">把戰報交給 AI 演出</button>');
    if (st.digest && st.digest.length) acts.push('<button class="btn" id="sDigest">把最近發生的事交給 AI（' + st.digest.length + ' 件）</button>');
    if (acts.length) html += '<div class="card">' + acts.join(' ') + '</div>';
    if (busy) html += '<div class="card dim">⏳ AI 回覆中…</div>';
    if (storyBlocks.length) {
      var body = '', btns = [];
      storyBlocks.forEach(function (b) {
        if (b.k === 'st') body += '<div class="sub" style="color:var(--gold);margin-bottom:6px">' + esc(b.t) + '</div>';
        else if (b.k === 'd') body += '<div class="dl">' + (/^薇拉/.test(b.t) ? pic('ark_portrait_vera', 'av') : /^塞拉菲娜/.test(b.t) ? pic('ark_portrait_serafina', 'av') : '') + '<p>' + esc(b.t) + '</p></div>';
        else if (b.k === 'p') body += '<p style="margin:6px 0">' + esc(b.t) + '</p>';
        else if (b.k === 'btn') btns.push(b);
        else if (b.k === 'col') body += '<details><summary class="dim">' + esc(b.h) + '</summary><div class="sub">' + esc(b.t) + '</div></details>';
      });
      html += '<div class="card">' + body + '</div>';
      if (btns.length) html += '<div class="card"><h3>你可以</h3>' + btns.map(function (b, i) {
        var tb = AI.buttonTab(b.s + b.t);
        return '<button class="btn' + (tb ? '' : ' pri') + '" data-sb="' + i + '" style="margin:3px;white-space:normal;text-align:left">' + esc(b.t) + (tb ? '（打開面板）' : '') + '</button>';
      }).join('') + '</div>';
      storyBtns = btns;
    } else if (EMB) html += '<div class="card dim">還沒有讀到 AI 的回覆。</div>';
    html += '<div class="card"><h3>說話或行動</h3><textarea id="sIn" rows="3" style="width:100%;font:inherit;color:var(--text);background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:6px" placeholder="例如：問薇拉最近大陸上有什麼傳聞"></textarea><div class="sub dim">建造、招募、行軍、戰鬥、送禮、派使者、申請開戰請用面板操作；打字只能交談與描寫，不會改變數值。</div><button class="btn pri" id="sSend" style="margin-top:6px">送出</button></div>';
    return html;
  }
  var storyBtns = [];
  function bindStory() {
    app.querySelectorAll('[data-acc]').forEach(function (b) { b.onclick = function () { var r = AI.accept(st, b.dataset.acc, true); act(r, '已收下'); pendingHint(); }; });
    app.querySelectorAll('[data-rej]').forEach(function (b) { b.onclick = function () { var r = AI.accept(st, b.dataset.rej, false); act(r, '已略過'); pendingHint(); }; });
    app.querySelectorAll('[data-sb]').forEach(function (b) {
      b.onclick = function () { var x = storyBtns[+b.dataset.sb], tb = AI.buttonTab(x.s + x.t); if (tb) { tab = tb; render(); } else sendToAI(x.s); };
    });
    var sb = $('#sBattle'); if (sb) sb.onclick = function () { sendToAI(AI.battleReport(st)); };
    var sd = $('#sDigest'); if (sd) sd.onclick = function () { sendToAI('【近況】' + st.digest.slice(-8).join('；')); };
    var ss = $('#sSend'); if (ss) ss.onclick = function () { var t = $('#sIn').value.trim(); if (!t) return toast('請先輸入內容'); if (sendToAI(t)) $('#sIn').value = ''; };
  }

  /* ---------- 英雄：技能與裝備 ---------- */
  function effText(e) {
    var N = { atk: '攻擊', def: '防禦', pow: '魔力', know: '知識', speed: '全軍速度', morale: '士氣' }, o = [];
    for (var k in e) {
      if (N[k]) o.push(N[k] + ' +' + e[k]);
      else if (k === 'manaMult') o.push('法力上限 +' + Math.round(e[k] * 100) + '%');
      else if (k === 'dmgTaken') o.push('受到傷害 −' + Math.round(e[k] * 100) + '%');
      else if (k === 'spellCost') o.push('法力消耗 −' + Math.round(e[k] * 100) + '%');
    }
    return o.join('、');
  }
  function heroSkills() {
    var h = st.hero, list = C.data().skillList, cats = ['戰術', '領導', '魔法親和', '生存'];
    var mine = h.skills.map(function (id) { var x = C.data().skills[id]; return '<span class="tag" style="font-size:13px">' + x.name + '</span>'; }).join(' ') || '<span class="dim">還沒有</span>';
    var learn = h.skillPts > 0 ? cats.map(function (c) {
      return '<div class="sub" style="margin-top:6px">' + c + '</div>' + list.filter(function (x) { return x.cat === c && h.skills.indexOf(x.id) < 0; }).map(function (x) {
        return '<div class="row"><div class="main">' + x.name + '<div class="sub">' + esc(x.desc) + '</div></div><button class="btn pri" data-skill="' + x.id + '">學習</button></div>';
      }).join('');
    }).join('') : '<div class="sub dim">每 5 級得 1 技能點。學了就不能換。</div>';
    return '<div class="card"><h3>技能（剩 ' + (h.skillPts || 0) + ' 點）</h3><div>' + mine + '</div>' + learn + '</div>';
  }
  function heroEquip() {
    var h = st.hero, I = C.data().items, SN = { weapon: '武器', offhand: '副手', head: '頭部', body: '身體', acc1: '飾品', acc2: '飾品' };
    var slots = C.EQ_SLOTS.map(function (k) {
      var it = h.equip[k] && I[h.equip[k]];
      return '<div class="row"><div class="main"><span class="dim">' + SN[k] + '</span>　' + (it ? it.name + ' <span class="tag">' + it.rank + '</span><div class="sub">' + effText(it.eff) + '</div>' : '<span class="dim">（空）</span>') + '</div>' + (it ? '<button class="btn" data-uneq="' + k + '">卸下</button>' : '') + '</div>';
    }).join('');
    var bag = h.bag.map(function (id) { var it = I[id]; return '<div class="row"><div class="main">' + it.name + ' <span class="tag">' + it.rank + '</span><div class="sub">' + effText(it.eff) + '</div></div><button class="btn pri" data-eq="' + id + '">裝備</button></div>'; }).join('') || '<div class="dim">背包是空的</div>';
    var cons = Object.keys(h.cons).map(function (id) { var it = I[id]; return '<div class="row"><div class="main">' + it.name + ' ×' + h.cons[id] + '<div class="sub">' + esc(it.desc) + '</div></div>' + (id === 's_escape' ? '<span class="sub dim">戰鬥中用</span>' : '<button class="btn" data-use="' + id + '">使用</button>') + '</div>'; }).join('') || '<div class="dim">沒有</div>';
    return '<div class="card"><h3>裝備</h3>' + slots + '</div><div class="card"><h3>背包</h3>' + bag + '</div><div class="card"><h3>消耗品</h3>' + cons + '</div>';
  }
  function bindHero() {
    app.querySelectorAll('[data-skill]').forEach(function (b) { b.onclick = function () { var x = C.data().skills[b.dataset.skill]; if (confirm('學習「' + x.name + '」？學了就不能換。')) act(C.learnSkill(st, x.id), '習得「' + x.name + '」'); }; });
    app.querySelectorAll('[data-eq]').forEach(function (b) { b.onclick = function () { act(W.equip(st, b.dataset.eq), '已裝備'); }; });
    app.querySelectorAll('[data-uneq]').forEach(function (b) { b.onclick = function () { act(W.unequip(st, b.dataset.uneq), '已卸下'); }; });
    app.querySelectorAll('[data-use]').forEach(function (b) { b.onclick = function () { useCons(b.dataset.use); }; });
  }
  function useCons(id) {
    if (id === 's_teleport') {
      var opts = st.map.visited.filter(function (v) { return v !== st.map.at; });
      if (!opts.length) return toast('還沒有其他去過的地方');
      modal('<h3>傳送到哪裡？</h3>' + opts.map(function (v) { return '<button class="btn" data-tp="' + v + '" style="margin:3px">' + esc(W.node(v).name) + '</button>'; }).join('') + '<p><button class="btn" id="mOk">取消</button></p>');
      document.querySelectorAll('[data-tp]').forEach(function (x) { x.onclick = function () { $('#modal').style.display = 'none'; act(W.useItem(st, id, x.dataset.tp), '傳送到' + W.node(x.dataset.tp).name); }; });
      return;
    }
    act(W.useItem(st, id), id === 's_return' ? '回到領地，法力已補滿' : '已使用');
  }

  /* ---------- 地圖 ---------- */
  var mapSel = null;
  var ICON = { town: '🏰', road: '✚', mine: '⛏', den: '🐺', ruin: '🏛', capital: '👑', market: '⚖', outpost: '🚩', rift: '✦' };
  var RES_ICON = { gold: '金', wood: '木', ore: '礦', rare: '銀' };
  function nodeStatus(id) {
    var n = W.node(id), s = st.map.nodes[id];
    if (n.type === 'mine') return s.owned ? ['已佔領：每週 ' + C.resName(st, n.res) + ' +' + C.data().map.mineIncome[n.res], 'good'] : ['有守軍', 'bad'];
    if (n.type === 'den') return W.guarded(st, id) ? ['有敵人聚集', 'bad'] : ['已清空，下週重生', 'dim'];
    if (n.type === 'ruin') return W.guarded(st, id) ? ['有守軍', 'bad'] : ['已探索', 'dim'];
    if (n.type === 'rift') { var e = st.endgame || {}; return e.closed ? ['已永久關閉', 'dim'] : e.bossDown ? ['歸途之影已被擊敗', 'good'] : ['歸途之影把守', 'bad']; }
    if (n.type === 'outpost') { var inc = C.data().rules.diplo.outpost.income; return s.owned ? ['已攻下：每週 ' + Object.keys(inc).map(function (k) { return C.resName(st, k) + ' +' + inc[k]; }).join('、'), 'good'] : [DP.facName(n.fac) + '的邊境哨站（' + DP.levelName(st, n.fac) + '）' + (DP.warOn(st, n.fac) ? '｜已取得開戰授權' : '｜攻打前要先申請開戰'), 'bad']; }
    return ['', ''];
  }
  function pageMap() {
    var M = C.data().map, at = st.map.at, sel = mapSel || at, svg = '';
    M.edges.forEach(function (e) {
      if (!W.visible(st, e[0]) || !W.visible(st, e[1])) return;
      var a = W.node(e[0]), b = W.node(e[1]);
      svg += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" class="ed"/>' +
        '<text x="' + ((a.x + b.x) / 2) + '" y="' + ((a.y + b.y) / 2 - 1) + '" class="ed-d">' + W.legDays(st, e[2]) + '日</text>';
    });
    M.nodes.forEach(function (n) {
      if (!W.visible(st, n.id)) return;
      var stt = nodeStatus(n.id)[1], cls = 'nd ' + (stt || 'plain') + (n.id === at ? ' here' : '') + (n.id === sel ? ' sel' : '');
      svg += '<g class="ndg" data-n="' + n.id + '"><circle cx="' + n.x + '" cy="' + n.y + '" r="4.2" class="' + cls + '"/>' +
        '<text x="' + n.x + '" y="' + (n.y + 1.6) + '" class="ic">' + (n.type === 'mine' ? RES_ICON[n.res] : ICON[n.type]) + '</text>' +
        '<text x="' + n.x + '" y="' + (n.y + 7.8) + '" class="nl">' + esc(n.name) + '</text></g>';
    });
    return '<div class="card" style="padding:6px"><svg id="mp" viewBox="0 -2 106 82" style="width:100%;display:block">' + svg + '</svg></div>' + nodeCard(sel);
  }
  function nodeCard(id) {
    var n = W.node(id), s = st.map.nodes[id], here = id === st.map.at, stt = nodeStatus(id), html = '';
    html += '<div class="card next"><h3>' + (n.type === 'mine' ? '⛏ ' : ICON[n.type] + ' ') + esc(n.name) + (here ? ' <span class="tag">你在這裡</span>' : '') + '</h3><div class="sub">' + esc(n.desc || '') + '</div>' +
      (stt[0] ? '<p class="' + stt[1] + '">' + stt[0] + '</p>' : '');
    if (W.guarded(st, id)) html += s.guard.map(function (g) { var u = C.neutralById(g.id); return '<div class="row">' + pic(u.img) + '<div class="main">' + u.name + '<div class="sub">' + (g.id === 'n_shadow' ? '唯一的終局具現體' : vague(g.n) + '（' + u.tier + '階）') + '</div></div></div>'; }).join('');
    if (!here) {
      var p = W.path(st, st.map.at, id);
      html += '<p>' + (p ? '行軍 ' + p.days + ' 日（經過 ' + p.nodes.slice(1, -1).map(function (x) { return W.node(x).name; }).join('、') + (p.nodes.length > 2 ? '' : '直達') + '）' : '到不了') + '</p>' +
        (p ? '<button class="btn pri" id="mGoNode" data-to="' + id + '">前往</button>' : '');
      if (p && p.nodes.slice(1, -1).some(function (x) { return W.guarded(st, x); })) html += '<div class="sub bad">路上有守軍，會在那裡停下。</div>';
    } else if (W.guarded(st, id)) {
      if (n.type === 'rift') { var al = EG.allyStack(st); html += '<p class="bad">決戰：歸途之影是元素位面最強的具現體，戰敗未能脫身就是遊戲結束。</p>' + (al ? '<p class="good">' + esc(al.name) + '會帶 ' + C.neutralById(al.id).name + ' ' + al.n + ' 名與你並肩作戰。</p>' : '') + '<p><button class="btn pri" id="nFight">挑戰歸途之影（親自指揮）</button> <button class="btn" id="nAuto">挑戰（自動戰鬥）</button></p>'; }
      else if (n.type === 'outpost' && !DP.warOn(st, n.fac)) html += '<p class="bad">還沒有攻打' + esc(DP.facName(n.fac)) + '的授權。回到領地，在「外交」頁向首都申請開戰。</p>';
      else html += '<p><button class="btn pri" id="nFight">攻打（親自指揮）</button> <button class="btn" id="nAuto">攻打（自動戰鬥）</button></p>' + (n.type === 'outpost' ? '<div class="sub bad">攻下哨站會讓與' + esc(DP.facName(n.fac)) + '的關係大幅惡化</div>' : '');
    }
    if (here && n.type === 'rift' && st.endgame && st.endgame.bossDown && !st.endgame.closed) {
      var ps = EG.pathState(st);
      html += '<p>' + esc(ps.text) + '</p>';
      if (ps.kind === 'both') html += '<p><button class="btn pri" data-end="go">一起回家</button> <button class="btn" data-end="stay">留在阿爾坎瑟斯</button></p>';
      if (ps.kind === 'solo') html += '<p><button class="btn pri" data-end="go">獨自回家</button> <button class="btn" data-end="stay">一起留下</button></p>';
    }
    html += '</div>';
    if (here && id === 'home') html += patrolCard();
    if (here && W.shopAt(st)) html += shopCard();
    return html;
  }
  function patrolCard() {
    if (!st.army.length) return '<div class="card"><h3>巡邏城郊</h3><p>你目前沒有任何部隊。先到「招募」補充兵力。</p></div>';
    var p = todayPatrol();
    if (p.done) return '<div class="card"><h3>巡邏城郊</h3><p class="dim">今天已經巡邏過了。</p></div>';
    var rows = p.enc.stacks.map(function (x) { var u = C.neutralById(x.id); return '<div class="row">' + pic(u.img) + '<div class="main">' + u.name + '<div class="sub">' + vague(x.n) + '（' + u.tier + '階）</div></div></div>'; }).join('');
    return '<div class="card"><h3>巡邏城郊</h3><p>斥候回報城外有野生的敵人，看起來<b class="' + (p.enc.level === 'deadly' || p.enc.level === 'strong' ? 'bad' : '') + '">' + p.enc.label + '</b>。</p>' + rows +
      '<p class="dim">一天一次，不花時間。</p><button class="btn pri" id="pFight">迎戰（親自指揮）</button> <button class="btn" id="pAuto">迎戰（自動）</button> <button class="btn" id="pSkip">不打</button></div>';
  }
  function shopCard() {
    var sh = W.shopAt(st), I = C.data().items;
    var items = sh.items.map(function (id) { var it = I[id], have = W.allItems(st).indexOf(id) >= 0; return '<div class="row"><div class="main">' + it.name + ' <span class="tag">' + it.rank + '</span><div class="sub">' + effText(it.eff) + '｜金幣 ' + fmt(it.price) + '</div></div><button class="btn pri" data-buy="' + id + '"' + (have || st.res.gold < it.price ? ' disabled' : '') + '>' + (have ? '已有' : '買') + '</button></div>'; }).join('');
    var cons = sh.consumables.map(function (id) { var it = I[id]; return '<div class="row"><div class="main">' + it.name + '<div class="sub">' + esc(it.desc) + '｜金幣 ' + fmt(it.price) + '</div></div><button class="btn pri" data-buy="' + id + '"' + (st.res.gold < it.price ? ' disabled' : '') + '>買</button></div>'; }).join('');
    var rare = sh.buyRare ? '<div class="row"><div class="main">' + C.resName(st, 'rare') + '<div class="sub">每單位金幣 ' + sh.buyRare + '</div></div><input type="number" id="rbN" min="1" value="10"><button class="btn pri" id="rbGo">買</button></div>' : '';
    var sell = st.hero.bag.filter(function (id) { return I[id].rank !== '傳說'; }).map(function (id) { return '<button class="btn" data-sell="' + id + '" style="margin:3px">賣 ' + I[id].name + '（' + W.sellPrice(I[id]) + '）</button>'; }).join('');
    return '<div class="card"><h3>商店</h3>' + items + cons + rare + (sell ? '<div class="sub" style="margin-top:8px">賣出背包裡的裝備（半價）</div>' + sell : '') + '</div>';
  }
  function bindMap() {
    app.querySelectorAll('#mp .ndg').forEach(function (g) { g.onclick = function () { mapSel = g.dataset.n; render(); }; });
    var go = $('#mGoNode');
    if (go) go.onclick = function () {
      var r = W.travel(st, go.dataset.to); if (!r.ok) return toast(r.err);
      save(); mapSel = null;
      var show = r.events.filter(function (e) { return e.lvl !== 'silent'; });
      modal('<h3>行軍 ' + r.days + ' 日，抵達' + esc(W.node(r.at).name) + '</h3>' + (r.blocked ? '<p class="bad">路上被守軍擋住了。</p>' : '') + show.map(function (e) { return '<p>' + esc(e.text) + '</p>'; }).join('') + '<button class="btn pri" id="mOk">好</button>');
      render();
    };
    var f = $('#nFight'), a = $('#nAuto');
    if (f) f.onclick = function () { act(W.fightNode(st)); };
    if (a) a.onclick = function () { var r = W.fightNode(st); if (r.ok) BT.auto(st.battle); act(r); };
    var pf = $('#pFight'), pa = $('#pAuto'), pk = $('#pSkip');
    if (pf) pf.onclick = function () { C.startBattle(st, st.patrol.enc); st.patrol.done = true; save(); render(); };
    if (pa) pa.onclick = function () { C.startBattle(st, st.patrol.enc); st.patrol.done = true; BT.auto(st.battle); save(); render(); };
    if (pk) pk.onclick = function () { st.patrol.done = true; save(); render(); };
    app.querySelectorAll('[data-buy]').forEach(function (b) { b.onclick = function () { var r = W.buy(st, b.dataset.buy); act(r, r.ok ? '買下「' + r.item.name + '」' : null); }; });
    app.querySelectorAll('[data-sell]').forEach(function (b) { b.onclick = function () { var r = W.sell(st, b.dataset.sell); act(r, r.ok ? '賣得金幣 ' + r.gold : null); }; });
    var rb = $('#rbGo'); if (rb) rb.onclick = function () { var r = W.buyRare(st, +$('#rbN').value); act(r, r.ok ? '花費金幣 ' + r.cost : null); };
  }

  /* ---------- 戰鬥畫面 ---------- */
  var bsel = { mode: null, spell: null, info: null };
  var HS = 20, HW = Math.sqrt(3) * HS;
  function hx(c, r) { return { x: HW * (c + 0.5 * (r & 1)) + HW / 2, y: 1.5 * HS * r + HS }; }
  function hexPts(x, y) { var o = []; for (var i = 0; i < 6; i++) { var a = Math.PI / 180 * (60 * i - 30); o.push((x + HS * 0.96 * Math.cos(a)).toFixed(1) + ',' + (y + HS * 0.96 * Math.sin(a)).toFixed(1)); } return o.join(' '); }
  function short(name) { return name.replace(/^(聖堂|聖光|聖殿|治療|白銀|聖翼|神射|皇家|大|聖詠|荒野|荒原|遊蕩|雙足|山丘|元素|半人馬)/, '').slice(0, 2); }
  function renderBattle() {
    var b = st.battle, u = b.active ? BT.unit(b, b.active) : null, mine = u && u.side === 0;
    var op = mine ? BT.options(b, u) : { reach: {}, melee: {}, shoot: [], heal: [], res: [] };
    var W = HW * (BT.COLS + 0.5), H = 1.5 * HS * (BT.ROWS - 1) + 2 * HS, svg = '';
    for (var r = 0; r < BT.ROWS; r++) for (var c = 0; c < BT.COLS; c++) {
      var p = hx(c, r), k = BT.key(c, r), cls = 'hx';
      if (b.obstacles.indexOf(k) >= 0) cls += b.siege && c === b.siege.wallC ? ' ob wl' : ' ob'; else if (op.reach[k] && !bsel.mode) cls += ' rc';
      svg += '<polygon class="' + cls + '" data-c="' + c + '" data-r="' + r + '" points="' + hexPts(p.x, p.y) + '"/>';
    }
    BT.alive(b).forEach(function (x) {
      var p = hx(x.pos.c, x.pos.r), isAct = u && x.id === u.id;
      var tgt = mine && (bsel.mode === 'spell' ? isSpellTarget(x) : x.side === 1 ? (op.melee[x.id] || op.shoot.indexOf(x.id) >= 0) : (op.heal.indexOf(x.id) >= 0 || op.res.indexOf(x.id) >= 0));
      var R0 = HS * 0.82, cid = 'cp' + x.id;
      svg += '<g class="tk" data-id="' + x.id + '"><clipPath id="' + cid + '"><circle cx="' + p.x + '" cy="' + p.y + '" r="' + R0 + '"/></clipPath>' +
        '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + R0 + '" class="bgc ' + (x.side ? 'en' : 'my') + '"/>' +
        (x.img ? '<image href="img/' + x.img + '.webp" x="' + (p.x - R0) + '" y="' + (p.y - R0) + '" width="' + (2 * R0) + '" height="' + (2 * R0) + '" clip-path="url(#' + cid + ')" preserveAspectRatio="xMidYMid slice"' + (x.side ? ' transform="translate(' + (2 * p.x) + ',0) scale(-1,1)"' : '') + '/>' : '<text x="' + p.x + '" y="' + (p.y - 1) + '" class="nm">' + short(x.name) + '</text>') +
        '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + R0 + '" class="rim ' + (x.side ? 'en' : 'my') + (isAct ? ' act' : '') + (tgt ? ' tg' : '') + '"/>' +
        '<rect x="' + (p.x - 9) + '" y="' + (p.y + R0 - 7) + '" width="18" height="9" rx="2" class="cbg ' + (x.side ? 'en' : 'my') + '"/><text x="' + p.x + '" y="' + (p.y + R0) + '" class="ct">' + x.n + '</text></g>';
    });
    // 攻城建築：城門（可攻擊）、箭塔（打不到）
    b.units.forEach(function (x) {
      if (!x.structure || x.n <= 0) return;
      var p = hx(x.pos.c, x.pos.r), R0 = HS * 0.82, isGate = x.structure === 'gate';
      var tgt = mine && isGate && x.side !== u.side && op.melee[x.id];
      svg += '<g class="tk st" data-id="' + x.id + '"><rect x="' + (p.x - R0) + '" y="' + (p.y - R0) + '" width="' + (2 * R0) + '" height="' + (2 * R0) + '" rx="4" class="stb ' + (isGate ? 'gt' : 'tw') + (tgt ? ' tg' : '') + '"/>' +
        '<text x="' + p.x + '" y="' + (p.y + 4) + '" class="nm">' + (isGate ? '城門' : '箭塔') + '</text>' +
        (isGate ? '<text x="' + p.x + '" y="' + (p.y + R0 - 1) + '" class="ct">' + x.top + '</text>' : '') + '</g>';
    });
    var h = b.heroes[0], hint = '';
    if (b.over) hint = '戰鬥結束';
    else if (!mine) hint = '敵方行動中…';
    else if (bsel.mode === 'spell') hint = '選擇「' + D().spells[bsel.spell].name + '」的目標';
    else hint = (b.siege ? '守城｜' : '') + '輪到 ' + u.name + '：點綠色格子移動，點發亮的敵人攻擊' + (u.shots && BT.canShoot(b, u) ? '（可射擊，剩 ' + u.shots + ' 發）' : '') + (op.heal.length ? '；點受傷的友軍治療' : '') + (op.res.length ? '；點有損失的友軍復活' : '');
    var info = bsel.info ? BT.unit(b, bsel.info) : u;
    var infoHtml = info ? '<b>' + info.name + '</b> ×' + info.n + '（' + (info.side ? '敵' : '我') + '）｜攻' + info.atk + ' 防' + info.def + ' 傷' + info.dmg.join('-') + ' 命' + info.top + '/' + info.hp + ' 速' + info.spd + (info.abil.shots ? ' 箭' + info.shots : '') + (info.defending ? '｜防禦中' : '') + (info.psnLeft ? '｜中毒（' + info.psnLeft + '回合，每回合 ' + info.psn + '）' : '') + (info.rooted ? '｜被纏住' : '') : '';
    app.innerHTML =
      '<div class="top"><div class="bar"><span class="date">戰鬥・第 ' + b.round + ' 回合</span><span>' + esc(b.names[0]) + ' vs ' + esc(b.names[1]) + '</span>' +
      (h ? '<span>法力 ' + h.mana + '</span>' : '') + '</div></div><div class="banner" id="banner"></div>' +
      '<div class="card" style="padding:6px"><svg id="bf" viewBox="0 0 ' + W.toFixed(0) + ' ' + H.toFixed(0) + '" style="width:100%;display:block;touch-action:manipulation">' + svg + '</svg></div>' +
      '<div class="card next" style="margin-top:0">' + esc(hint) + '<div class="sub" style="margin-top:4px">' + infoHtml + '</div></div>' +
      '<div class="card" style="display:flex;flex-wrap:wrap;gap:6px">' +
      '<button class="btn" id="bDef"' + (mine ? '' : ' disabled') + '>防禦</button>' +
      '<button class="btn" id="bWait"' + (mine && !u.waited ? '' : ' disabled') + '>等待</button>' +
      '<button class="btn" id="bSpell"' + (mine && h && !b.cast[0] && h.spells.length ? '' : ' disabled') + '>' + (bsel.mode === 'spell' ? '取消施法' : '施法') + '</button>' +
      '<button class="btn" id="bAuto"' + (b.over ? ' disabled' : '') + '>自動打完</button>' +
      (b.siege ? '' : '<button class="btn" id="bFlee" style="border-color:var(--bad)"' + (mine ? '' : ' disabled') + '>撤退（' + Math.round(BT.fleeChance(b) * 100) + '%）</button>') +
      (st.hero.cons.s_escape && !(st.battleCtx && st.battleCtx.charm) ? '<button class="btn" id="bCharm">用逃脫符（×' + st.hero.cons.s_escape + '）</button>' : '') +
      (b.over ? '<button class="btn pri" id="bEnd">結算</button>' : '') + '</div>' +
      '<div class="card log"><h3>戰況</h3>' + b.log.slice(-8).reverse().map(function (l) { return '<div>' + esc(l) + '</div>'; }).join('') + '</div>' +
      '<div class="foot">面板 ' + VERSION + '</div>';
    bindBattle(op, u, mine);
    if (!b.over && !mine) setTimeout(enemyStep, 380);
  }
  function D() { return C.data(); }
  function isSpellTarget(x) {
    var sp = D().spells[bsel.spell]; if (!sp) return false;
    if (sp.target === 'enemy') return x.side === 1;
    if (sp.kind === 'shield') return x.side === 0 && x.n > 0 && !x.shield;
    if (sp.kind === 'ward') return x.side === 0 && x.n > 0 && !x.warded;
    if (sp.kind === 'rally') return x.side === 0 && x.n > 0 && !x.rallied;
    if (sp.target === 'ally') return x.side === 0 && (x.n < x.n0 || x.top < x.hp) && (sp.kind !== 'mend' || x.n > 0) && (!sp.onlyTag || x.tags.indexOf(sp.onlyTag) >= 0);
    return x.side === 0;
  }
  function battleAct(a) {
    var r = BT.act(st.battle, a);
    if (!r.ok) { toast(r.err); return; }
    bsel = { mode: null, spell: null, info: null }; save(); render();
  }
  function enemyStep() {
    var b = st.battle; if (!b || b.over) return;
    var u = b.active ? BT.unit(b, b.active) : null; if (!u || u.side === 0) return;
    var a = BT.ai(b), r = BT.act(b, a); if (!r.ok) BT.act(b, { type: 'defend' });
    save(); render();
  }
  function bindBattle(op, u, mine) {
    var b = st.battle;
    app.querySelectorAll('#bf polygon').forEach(function (pg) {
      pg.onclick = function () {
        if (!mine || bsel.mode) return;
        var c = +pg.dataset.c, r = +pg.dataset.r;
        if (op.reach[BT.key(c, r)]) battleAct({ type: 'move', to: { c: c, r: r } });
      };
    });
    app.querySelectorAll('#bf .tk').forEach(function (g) {
      g.onclick = function () {
        var x = BT.unit(b, g.dataset.id);
        if (mine && bsel.mode === 'spell') {
          if (!isSpellTarget(x)) return toast('這個目標不行');
          return battleAct({ type: 'cast', spell: bsel.spell, target: x.id });
        }
        if (mine && x.side === 1 && op.shoot.indexOf(x.id) >= 0) return battleAct({ type: 'shoot', target: x.id });
        if (mine && x.side === 1 && op.melee[x.id]) return battleAct({ type: 'attack', target: x.id });
        if (mine && x.side === 0 && op.res.indexOf(x.id) >= 0) return battleAct({ type: 'resurrect', target: x.id });
        if (mine && x.side === 0 && op.heal.indexOf(x.id) >= 0) return battleAct({ type: 'heal', target: x.id });
        bsel.info = x.id; render();
      };
    });
    var on = function (id, fn) { var e = $(id); if (e) e.onclick = fn; };
    on('#bDef', function () { battleAct({ type: 'defend' }); });
    on('#bWait', function () { battleAct({ type: 'wait' }); });
    on('#bAuto', function () { BT.auto(b); save(); render(); });
    on('#bFlee', function () { if (confirm('撤退成功的話英雄脫身，但軍隊會全部失散。成功率 ' + Math.round(BT.fleeChance(b) * 100) + '%。確定撤退？')) battleAct({ type: 'flee' }); });
    on('#bSpell', function () {
      if (bsel.mode === 'spell') { bsel = { mode: null }; return render(); }
      var h = b.heroes[0];
      modal('<h3>施法（法力 ' + h.mana + '）</h3>' + h.spells.map(function (sp) {
        return '<div class="row"><div class="main">' + sp.name + ' <span class="tag">法力 ' + sp.cost + '</span><div class="sub">' + esc(sp.desc) + '</div></div><button class="btn pri" data-sp="' + sp.id + '"' + (h.mana >= sp.cost ? '' : ' disabled') + '>施放</button></div>';
      }).join('') + '<button class="btn" id="mOk">取消</button>');
      document.querySelectorAll('[data-sp]').forEach(function (x) {
        x.onclick = function () {
          $('#modal').style.display = 'none';
          var sp = D().spells[x.dataset.sp];
          if (sp.target === 'allAllies') return battleAct({ type: 'cast', spell: sp.id, target: 'all' });
          bsel = { mode: 'spell', spell: sp.id }; render();
        };
      });
    });
    on('#bEnd', endBattle);
    on('#bCharm', function () { act(W.useItem(st, 's_escape'), '撤退成功率 +40%'); });
  }
  function endBattle() {
    var r = C.finishBattle(st); save();
    if (!r.ok) return toast(r.err);
    var lostTxt = r.res.lost.filter(function (l) { return l.lost > 0; }).map(function (l) { return l.name + ' −' + l.lost; }).join('、') || '無';
    var html = '<h3>' + (r.res.win ? '勝利' : r.res.fled ? '撤退' : r.res.gameOver ? '戰敗' : '未分勝負') + '</h3>' +
      r.events.map(function (e) { return '<p>' + esc(e.text) + '</p>'; }).join('') + '<p class="dim">我方損失：' + esc(lostTxt) + '</p>';
    if (st.lastBattle && st.lastBattle.resWindow) {
      html += '<p><b>戰後窗口</b>：可以施放「' + esc(C.postSpell(st).name) + '」救回一隊的陣亡者（法力 ' + st.hero.mana + '）。關掉這個視窗就不能再補。</p>' +
        st.lastBattle.lost.filter(function (l) { var ps = C.postSpell(st), u = C.unitById(st, l.uid); return l.lost > 0 && (!ps.onlyTag || (u.tags || []).indexOf(ps.onlyTag) >= 0); }).map(function (l) { return '<button class="btn" data-res="' + l.src + '">救 ' + l.name + '（陣亡 ' + l.lost + '）</button> '; }).join('');
    }
    html += '<p><button class="btn pri" id="mOk">好</button>' + (EMB ? ' <button class="btn" id="mTell">好，並交給 AI 演出</button>' : '') + '</p>';
    modal(html);
    document.querySelectorAll('[data-res]').forEach(function (x) {
      x.onclick = function () { var q = C.postBattleResurrect(st, +x.dataset.res); save(); toast(q.ok ? q.name + ' 復活 ' + q.back + ' 名' : q.err); $('#modal').style.display = 'none'; render(); };
    });
    $('#mOk').onclick = function () { C.closeResWindow(st); save(); $('#modal').style.display = 'none'; render(); };
    var mt = $('#mTell'); if (mt) mt.onclick = function () { C.closeResWindow(st); save(); $('#modal').style.display = 'none'; sendToAI(AI.battleReport(st)); tab = 'story'; render(); };
    tab = 'home'; render();
  }
  function renderGameOver() {
    if (st.gameOver.reason === 'home') {
      app.innerHTML = '<div class="card" style="margin-top:30px"><h3>終章・歸途</h3><p>' + esc(EG.endingText(st)) + '</p><p class="dim">' + C.dateOf(st.gameOver.day).label + '，歸途裂隙在身後闔上。阿爾坎瑟斯的故事到這裡結束。</p>' +
        (EMB ? '<button class="btn pri" id="goTell">把終章交給故事</button> ' : '') + '<button class="btn" id="goExp">匯出紀錄</button> <button class="btn" id="goNew">重新登記</button></div>';
      var gt = $('#goTell'); if (gt) gt.onclick = function () { sendToAI('【終章】' + EG.endingText(st) + '請為這段旅程寫下最後一幕：裂隙的光、留在大陸上的人與事，以及回到原本世界的那一刻。這是最後一則，不要再給行動按鈕。'); gt.disabled = true; };
      $('#goExp').onclick = function () { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(st, null, 1)], { type: 'application/json' })); a.download = 'arkanseth_ending.json'; a.click(); };
      $('#goNew').onclick = function () { if (confirm('重新登記會清除這一局。')) { st = null; KS.del(KEY); render(); } };
      return;
    }
    app.innerHTML = '<div class="card" style="margin-top:30px"><h3>遊戲結束</h3><p>' + esc(st.hero.name) + ' 在' + C.dateOf(st.gameOver.day).label + '戰敗，未能脫身。</p>' +
      '<p class="dim">阿爾坎瑟斯沒有存檔重來（規則 05）。可以匯出這局的紀錄，或重新登記。</p>' +
      '<button class="btn" id="goExp">匯出紀錄</button> <button class="btn pri" id="goNew">重新登記</button></div>';
    $('#goExp').onclick = function () { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(st, null, 1)], { type: 'application/json' })); a.download = 'arkanseth_gameover.json'; a.click(); };
    $('#goNew').onclick = function () { if (confirm('重新登記會清除這一局。')) { st = null; KS.del(KEY); render(); } };
  }

  /* ---------- 渲染與事件 ---------- */
  function render() {
    if (!st) return renderNew();
    if (st.gameOver) return renderGameOver();
    if (st.battle) return renderBattle();
    var P = { story: pageStory, home: pageHome, map: pageMap, town: pageTown, recruit: pageRecruit, army: pageArmy, hero: pageHero, diplo: pageDiplo, people: pagePeople, market: pageMarket, log: pageLog, sys: pageSys }[tab] || pageHome;
    frame(P());
    app.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { tab = b.dataset.go; render(); }; });
    if (tab === 'story') bindStory();
    if (tab === 'home') bindHome();
    if (tab === 'map') bindMap();
    if (tab === 'hero') bindHero();
    app.querySelectorAll('[data-pdel]').forEach(function (b) { b.onclick = function () { var p = b.dataset.pdel.split('|'); if (!confirm('從見聞裡刪除「' + p[1] + '」？')) return; PP.remove(st, p[0], p[1]); save(); render(); }; });
    var tn = $('#tNameGo'); if (tn) tn.onclick = function () { var v = $('#tName').value.trim().slice(0, 12); if (!v || v === st.town.name) return; st.town.name = v; C.addLog(st, { lvl: 'digest', type: 'town.name', text: '領地命名為「' + v + '」' }); st.rev++; save(); render(); toast('領地命名為「' + v + '」'); };
    app.querySelectorAll('[data-build]').forEach(function (b) {
      b.onclick = function () { var p = b.dataset.build.split(':'); var r = C.startBuild(st, p[0], +p[1] || 0); act(r, r.ok ? '開工：' + r.info.name : null); };
    });
    app.querySelectorAll('[data-rec]').forEach(function (b) {
      b.onclick = function () { var p = b.dataset.rec.split(':'), t = +p[0], up = p[1] === '1'; var n = +$('#rq' + t + up).value; var r = C.recruit(st, t, up, n); act(r, r.ok ? '招募 ' + r.unit.name + '×' + n : null); };
    });
    app.querySelectorAll('[data-up]').forEach(function (b) {
      b.onclick = function () { var i = +b.dataset.up, ui = C.upgradeInfo(st, i); var n = prompt('要升級幾隻？（最多 ' + ui.max + '）', ui.max); if (n === null) return; act(C.upgradeStack(st, i, +n), '升級完成'); };
    });
    app.querySelectorAll('[data-siege]').forEach(function (b) { b.onclick = startSiege; });
    app.querySelectorAll('[data-judge]').forEach(function (b) { b.onclick = function () { var kill = b.dataset.judge === 'kill'; if (kill && !confirm('確定處決？這無法挽回，回家的路也會關上。')) return; var r = EG.judge(st, kill); if (!r.ok) return toast(r.err); save(); modal(r.events.map(function (e) { return '<p>' + esc(e.text) + '</p>'; }).join('') + '<button class="btn pri" id="mOk">好</button>'); render(); }; });
    app.querySelectorAll('[data-end]').forEach(function (b) { b.onclick = function () { var go = b.dataset.end === 'go'; if (!confirm(go ? '走進裂隙之後就回不來了。確定？' : '選擇留下，裂隙就會永遠關上。確定？')) return; var r = EG.choose(st, b.dataset.end); if (!r.ok) return toast(r.err); save(); if (!go) modal(r.events.map(function (e) { return '<p>' + esc(e.text) + '</p>'; }).join('') + '<button class="btn pri" id="mOk">好</button>'); render(); }; });
    app.querySelectorAll('[data-gift]').forEach(function (b) { b.onclick = function () { var r = DP.gift(st, b.dataset.gift); if (r.ok) { save(); render(); var lv = r.events.filter(function (e) { return e.type === 'diplo.level'; })[0]; toast(lv ? lv.text : '使者帶著禮物出發了（金幣 −' + r.cost + '）'); } else toast(r.err); }; });
    app.querySelectorAll('[data-war]').forEach(function (b) { b.onclick = function () { var f = b.dataset.war, t = DP.warTerms(st, f); if (!confirm('向首都申請攻打' + DP.facName(f) + '？約 ' + t.days + ' 天回覆，核准機率 ' + Math.round(t.chance * 100) + '%。' + (DP.level(st, f) >= 3 ? '\n對方是友邦，申請本身就會損失聲望。' : ''))) return; act(DP.requestWar(st, f), '傳令出發了'); }; });
    app.querySelectorAll('[data-gar]').forEach(function (b) {
      b.onclick = function () {
        var p = b.dataset.gar.split(':'), arr = p[0] === 'army' ? st.army : st.garrison, s = arr[+p[1]];
        var n = prompt((p[0] === 'army' ? '留下幾隻駐守領地？' : '帶走幾隻？') + '（最多 ' + s.n + '）', s.n); if (!n) return;
        act(SG.moveTroops(st, p[0], +p[1], +n), p[0] === 'army' ? '已留駐' : '已帶走');
      };
    });
    app.querySelectorAll('[data-dis]').forEach(function (b) {
      b.onclick = function () { var i = +b.dataset.dis, s = st.army[i]; var n = prompt('遣散幾隻？遣散後不會退錢。（最多 ' + s.n + '）', ''); if (!n) return; act(C.dismiss(st, i, +n), '已遣散'); };
    });
    if (tab === 'market') {
      var upd = function () { var q = C.tradeQuote(st, $('#mFrom').value, $('#mTo').value, +$('#mAmt').value); $('#mQuote').textContent = q.ok ? '可換到 ' + fmt(q.get) + ' ' + C.resName(st, $('#mTo').value) : q.err; };
      $('#mTo').value = 'wood'; ['#mAmt', '#mFrom', '#mTo'].forEach(function (s) { $(s).oninput = upd; }); upd();
      $('#mGo').onclick = function () { var r = C.trade(st, $('#mFrom').value, $('#mTo').value, +$('#mAmt').value); act(r, r.ok ? '交換完成' : null); };
    }
    if (tab === 'sys') {
      $('#sExp').onclick = function () {
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(st, null, 1)], { type: 'application/json' }));
        a.download = 'arkanseth_' + (st.hero.name || 'save') + '_d' + st.day + '.json'; a.click();
      };
      $('#sImp').onchange = function (e) {
        var f = e.target.files[0]; if (!f) return; var rd = new FileReader();
        rd.onload = function () {
          try { var o = JSON.parse(rd.result); if (o.schema !== 'ark.save.v1') throw new Error('不是阿爾坎瑟斯 V2 的存檔'); W.ensure(o); var bad = C.check(o); if (bad.length) throw new Error('存檔內容有誤：' + bad[0]); st = o; save(); tab = 'home'; render(); toast('匯入完成'); }
          catch (x) { toast(x.message); }
        }; rd.readAsText(f);
      };
      $('#sNew').onclick = function () { if (confirm('確定重新開始？目前進度會被清除（建議先匯出）。')) { st = null; KS.del(KEY); render(); } };
    }
  }

  KS.ready.then(function () {
    var raw = KS.get(KEY);
    if (raw) { try { st = JSON.parse(raw); W.ensure(st); if (C.check(st).length) throw 0; } catch (e) { KS.set('save.broken.' + Date.now(), raw); st = null; toast('存檔讀取失敗，已另存一份備份，請重新登記'); } }
    render();
    window.__ark = { get st() { return st; }, KS: KS, C: C, W: W, AI: AI };
    post({ t: 'hello' }); if (!st) post({ t: 'want', open: true }); arm(); pendingHint();
  });
})();
