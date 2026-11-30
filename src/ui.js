/* 阿爾坎瑟斯 V2.0 — 面板介面（M1：總覽、城鎮、招募、部隊、英雄、市場、紀錄、存檔） */
(function () {
  'use strict';
  var C = ARK.core, VERSION = 'M1 0.1.0';
  C.init(window.ARK_DATA);
  var KS = LTStore.create('arkanseth', {});
  var KEY = 'save.cur';
  var st = null, tab = 'home', app = document.getElementById('app');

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
  function save() { KS.set(KEY, JSON.stringify(st)); }
  function act(r, okMsg) { if (r && r.ok === false) { toast(r.err || r.reason || '無法執行'); return false; } save(); if (okMsg) toast(okMsg); render(); return true; }

  KS.onError = function (e) { var b = $('#banner'); if (b) { b.style.display = 'block'; b.textContent = '存檔失敗（' + e.msg + '），請到「存檔」頁匯出 JSON 備份。'; } };

  /* ---------- 新遊戲 ---------- */
  function renderNew() {
    var apt = Object.keys(C.data().rules.aptitude);
    app.innerHTML =
      '<div class="card" style="margin-top:16px"><h3>英雄名冊登記</h3>' +
      '<p class="dim">三界埠・鐘樓下。薇拉把名冊攤開在你面前。（陣營目前只開放天堂，其他陣營製作中。）</p>' +
      '<p>你的名字<br><input id="nName" maxlength="12" placeholder="輸入名字"></p>' +
      '<p>效忠的陣營<br><select id="nFac"><option value="heaven">天堂</option></select></p>' +
      '<p>你比較擅長什麼？<br>' + apt.map(function (a, i) { return '<label class="opt"><input type="radio" name="apt" value="' + a + '"' + (i === 4 ? ' checked' : '') + '>' + a + '</label>'; }).join('') +
      '<label class="opt"><input type="radio" name="apt" value="custom">我想自己分配</label></p>' +
      '<p id="custom" style="display:none">攻擊 <input type="number" id="aAtk" min="0" max="4" value="3"> 防禦 <input type="number" id="aDef" min="0" max="4" value="3"> 魔力 <input type="number" id="aPow" min="0" max="4" value="2"> 知識 <input type="number" id="aKnow" min="0" max="4" value="2"><br><span class="dim">總和 10，單項不超過 4</span></p>' +
      '<p>領地名稱（可以之後在劇情裡取）<br><input id="nTown" maxlength="10" placeholder="例：晨光鎮"></p>' +
      '<button class="btn pri" id="nGo">宣誓登記</button></div>' +
      '<div class="foot">阿爾坎瑟斯：異界領主 V2.0｜面板 ' + VERSION + '｜存檔：' + KS.mode + '</div>';
    app.querySelectorAll('input[name=apt]').forEach(function (r) { r.onchange = function () { $('#custom').style.display = $('input[name=apt]:checked').value === 'custom' ? 'block' : 'none'; }; });
    $('#nGo').onclick = function () {
      var a = $('input[name=apt]:checked').value, o = { faction: $('#nFac').value, heroName: $('#nName').value.trim() || '無名', townName: $('#nTown').value.trim(), seed: Date.now() };
      if (a === 'custom') o.attrs = { atk: +$('#aAtk').value, def: +$('#aDef').value, pow: +$('#aPow').value, know: +$('#aKnow').value };
      else o.aptitude = a;
      try { st = C.newGame(o); } catch (e) { toast(e.message); return; }
      save(); tab = 'home'; render();
    };
  }

  /* ---------- 共用框架 ---------- */
  var TABS = [['home', '總覽'], ['town', '城鎮'], ['recruit', '招募'], ['army', '部隊'], ['hero', '英雄'], ['market', '市場'], ['log', '紀錄'], ['sys', '存檔']];
  function frame(body) {
    var d = C.dateOf(st.day), f = C.fac(st);
    var resHtml = C.RES.map(function (k) { return '<span>' + C.resName(st, k) + ' <b>' + fmt(st.res[k]) + '</b></span>'; }).join('');
    app.innerHTML =
      '<div class="top"><div class="bar"><span class="date">' + d.label + '・' + d.season + '</span>' +
      '<span>' + esc(st.town.name || '（未命名的領地）') + ' Lv' + st.town.main + '</span><span class="dim">' + f.name + '</span>' +
      '<div class="res">' + resHtml + '</div></div>' +
      '<div class="tabs">' + TABS.map(function (t) { return '<button data-t="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="banner" id="banner"></div>' + body +
      '<div class="foot">面板 ' + VERSION + '｜存檔 ' + KS.mode + '｜修訂 ' + st.rev + '</div>' +
      '<div class="endday"><button class="btn pri" id="endDay">結束今天 ▶</button></div>';
    app.querySelectorAll('.tabs button').forEach(function (b) { b.onclick = function () { tab = b.dataset.t; render(); window.scrollTo(0, 0); }; });
    $('#endDay').onclick = endDay;
    if (KS.lastError) KS.onError(KS.lastError);
  }

  function endDay() {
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
    return '<div class="card next"><h3>下一步</h3>' + esc(h[0]) + (h[1] ? ' <button class="btn" data-go="' + h[1] + '">前往</button>' : '') + '</div>' +
      '<div class="card"><h3>本週</h3><div class="grid">' +
      '<div class="stat"><div class="k">距週結算</div><div class="v">' + toWeek + ' 日</div></div>' +
      C.RES.map(function (k) { return '<div class="stat"><div class="k">週產 ' + C.resName(st, k) + '</div><div class="v">+' + fmt(inc[k]) + '</div></div>'; }).join('') +
      '</div></div>' +
      '<div class="card"><h3>工地</h3>' + q + '</div>' +
      '<div class="card"><h3>部隊</h3>' + esc(army) + '</div>';
  }
  function pageTown() {
    var T = st.town, f = C.fac(st);
    var built = '<div class="grid">' +
      '<div class="stat"><div class="k">' + f.buildings.main.name + '</div><div class="v">Lv' + T.main + '</div></div>' +
      '<div class="stat"><div class="k">伐木場</div><div class="v">Lv' + T.lumber + '</div></div>' +
      '<div class="stat"><div class="k">礦場</div><div class="v">Lv' + T.mine + '</div></div>' +
      '<div class="stat"><div class="k">' + f.buildings.refine.name + '</div><div class="v">Lv' + T.refine + '</div></div>' +
      f.buildings.dwell.map(function (b) { var dw = T.dwell[b.tier]; return '<div class="stat"><div class="k">' + b.tier + '階 ' + b.name + '</div><div class="v ' + (dw.built ? 'good' : 'dim') + '">' + (dw.ext ? '已擴建' : dw.built ? '已建成' : '未建') + '</div></div>'; }).join('') +
      '<div class="stat"><div class="k">' + f.buildings.special.name + '</div><div class="v ' + (T.special ? 'good' : 'dim') + '">' + (T.special ? '已建成' : '未建') + '</div></div>' +
      '</div>';
    var list = C.listBuilds(st).map(function (b) {
      return '<div class="row"><div class="main">' + esc(b.name) + ' <span class="tag">' + b.days + ' 日</span><div class="sub">' + costText(b.cost) + '</div>' +
        (b.reason ? '<div class="sub bad">' + esc(b.reason) + '</div>' : '') + '</div>' +
        '<button class="btn pri" data-build="' + b.kind + ':' + b.tier + '"' + (b.ok ? '' : ' disabled') + '>開工</button></div>';
    }).join('');
    return '<div class="card"><h3>現有建築</h3>' + built + '</div><div class="card"><h3>可以蓋的建築</h3><div class="sub dim">工地一次只能蓋一件；開工時就扣資源。</div>' + list + '</div>';
  }
  function pageRecruit() {
    var f = C.fac(st), rows = '';
    for (var t = 1; t <= 7; t++) {
      var dw = st.town.dwell[t], g = C.weeklyGrowth(st, t);
      [false, true].forEach(function (up) {
        var u = C.unitOf(st, t, up), p = C.priceOf(t, up);
        var can = dw.built && (!up || dw.ext), max = can ? C.maxRecruit(st, t, up) : 0;
        var why = !dw.built ? '需要' + f.buildings.dwell[t - 1].name : up && !dw.ext ? '需要' + f.buildings.dwell[t - 1].ext : '';
        rows += '<div class="row"><div class="main">' + t + '階 ' + u.name + (up ? ' <span class="tag">升級</span>' : '') +
          '<div class="sub">每隻 ' + costText(p) + '｜攻' + u.atk + ' 防' + u.def + ' 傷' + u.dmg.join('-') + ' 命' + u.hp + ' 速' + u.spd + abilText(u) + '</div>' +
          (why ? '<div class="sub dim">' + why + '</div>' : (up ? '' : '<div class="sub">名額 ' + st.avail[t] + '（每週 +' + g + '）</div>')) + '</div>' +
          (can ? '<input type="number" min="1" max="' + max + '" value="' + max + '" id="rq' + t + up + '"><button class="btn pri" data-rec="' + t + ':' + (up ? 1 : 0) + '"' + (max ? '' : ' disabled') + '>招募</button>' : '') + '</div>';
      });
    }
    return '<div class="card"><h3>招募</h3><div class="sub dim">基本與升級兵種共用同一階的名額。名額每週結算時增加，沒用完會累積。</div>' + rows + '</div>';
  }
  function abilText(u) {
    var a = u.abil, o = [];
    if (a.shots) o.push('遠程' + a.shots + '發'); if (a.doubleShot) o.push('連射'); if (a.fly) o.push('飛行');
    if (a.retal === 2) o.push('反擊兩次'); if (a.retal === 'inf') o.push('無限反擊'); if (a.defendX2) o.push('防禦姿態加倍');
    if (a.heal) o.push('治療' + a.heal); if (a.noMeleePenalty) o.push('近戰無懲罰'); if (a.charge) o.push('衝鋒'); if (a.resurrect) o.push('復活');
    if (a.vsTag) o.push('克制亡靈與惡魔');
    return o.length ? '｜' + o.join('、') : '';
  }
  function pageArmy() {
    var rows = st.army.map(function (s, i) {
      var u = C.unitById(st, s.u), ui = C.upgradeInfo(st, i);
      var upBtn = ui && ui.to ? '<button class="btn" data-up="' + i + '"' + (ui.ok ? '' : ' disabled') + '>升級→' + ui.to.name + '（每隻 ' + costText(ui.per) + '）</button>' : ui && ui.reason ? '<span class="sub dim">' + esc(ui.reason) + '</span>' : '';
      return '<div class="row"><div class="main">' + u.name + ' ×' + s.n + '<div class="sub">' + u.tier + '階｜攻' + u.atk + ' 防' + u.def + ' 傷' + u.dmg.join('-') + ' 命' + u.hp + ' 速' + u.spd + abilText(u) + '</div><div style="margin-top:4px">' + upBtn + '</div></div>' +
        '<button class="btn" data-dis="' + i + '">遣散</button></div>';
    }).join('');
    return '<div class="card"><h3>部隊（' + st.army.length + '/7 隊）</h3>' + rows + '</div>';
  }
  function pageHero() {
    var h = st.hero, sp = C.data().spells;
    return '<div class="card"><h3>' + esc(h.name) + '</h3><div class="grid">' +
      '<div class="stat"><div class="k">等級</div><div class="v">' + h.lv + '</div></div>' +
      '<div class="stat"><div class="k">經驗</div><div class="v">' + h.xp + '/' + C.xpNeed(h.lv) + '</div></div>' +
      '<div class="stat"><div class="k">法力</div><div class="v">' + h.mana + '/' + C.maxMana(h) + '</div></div>' +
      '<div class="stat"><div class="k">攻擊</div><div class="v">' + h.atk + '</div></div>' +
      '<div class="stat"><div class="k">防禦</div><div class="v">' + h.def + '</div></div>' +
      '<div class="stat"><div class="k">魔力</div><div class="v">' + h.pow + '</div></div>' +
      '<div class="stat"><div class="k">知識</div><div class="v">' + h.know + '</div></div></div></div>' +
      '<div class="card"><h3>法術書</h3>' + C.fac(st).spells.map(function (id, i) {
        var s = sp[id], have = h.spells.indexOf(id) >= 0, need = C.data().rules.spellUnlock[i];
        return '<div class="row"><div class="main">' + s.name + ' <span class="tag">法力 ' + s.cost + '</span><div class="sub">' + esc(s.desc) + '</div></div><span class="' + (have ? 'good' : 'dim') + '">' + (have ? '已習得' : need + ' 級解鎖') + '</span></div>';
      }).join('') + '<div class="sub dim">法術在戰鬥中施放（戰棋於 M2 加入）。</div></div>' +
      '<div class="card"><h3>技能、裝備</h3><div class="dim">M3 加入。</div></div>';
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

  /* ---------- 渲染與事件 ---------- */
  function render() {
    if (!st) return renderNew();
    var P = { home: pageHome, town: pageTown, recruit: pageRecruit, army: pageArmy, hero: pageHero, market: pageMarket, log: pageLog, sys: pageSys }[tab] || pageHome;
    frame(P());
    app.querySelectorAll('[data-go]').forEach(function (b) { b.onclick = function () { tab = b.dataset.go; render(); }; });
    app.querySelectorAll('[data-build]').forEach(function (b) {
      b.onclick = function () { var p = b.dataset.build.split(':'); var r = C.startBuild(st, p[0], +p[1] || 0); act(r, r.ok ? '開工：' + r.info.name : null); };
    });
    app.querySelectorAll('[data-rec]').forEach(function (b) {
      b.onclick = function () { var p = b.dataset.rec.split(':'), t = +p[0], up = p[1] === '1'; var n = +$('#rq' + t + up).value; var r = C.recruit(st, t, up, n); act(r, r.ok ? '招募 ' + r.unit.name + '×' + n : null); };
    });
    app.querySelectorAll('[data-up]').forEach(function (b) {
      b.onclick = function () { var i = +b.dataset.up, ui = C.upgradeInfo(st, i); var n = prompt('要升級幾隻？（最多 ' + ui.max + '）', ui.max); if (n === null) return; act(C.upgradeStack(st, i, +n), '升級完成'); };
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
          try { var o = JSON.parse(rd.result); if (o.schema !== 'ark.save.v1') throw new Error('不是阿爾坎瑟斯 V2 的存檔'); var bad = C.check(o); if (bad.length) throw new Error('存檔內容有誤：' + bad[0]); st = o; save(); tab = 'home'; render(); toast('匯入完成'); }
          catch (x) { toast(x.message); }
        }; rd.readAsText(f);
      };
      $('#sNew').onclick = function () { if (confirm('確定重新開始？目前進度會被清除（建議先匯出）。')) { st = null; KS.del(KEY); render(); } };
    }
  }

  KS.ready.then(function () {
    var raw = KS.get(KEY);
    if (raw) { try { st = JSON.parse(raw); if (C.check(st).length) throw 0; } catch (e) { KS.set('save.broken.' + Date.now(), raw); st = null; toast('存檔讀取失敗，已另存一份備份，請重新登記'); } }
    render();
    window.__ark = { get st() { return st; }, KS: KS, C: C };
  });
})();
