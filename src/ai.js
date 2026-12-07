/* 阿爾坎瑟斯 V2.0 — AI ↔ 面板協定 arkanseth/v1（M4）
 * 面板算數字、AI 寫故事。面板把【系統面板資料】附在玩家訊息後（[[AKS]]…[[/AKS]]，版面規則藏起來）；
 * AI 只能用 ```arkanseth 區塊提出白名單內的少量變動，面板驗證後由玩家按「收下」才入帳。
 */
(function (G) {
  'use strict';
  function C() { return G.ARK.core; }
  function W() { return G.ARK.world; }
  var PROTOCOL = 'arkanseth/v1', MAX_EVENTS = 3;
  var REP = [[0, '無名'], [10, '嶄露頭角'], [30, '聲名鵲起'], [60, '威震一方'], [100, '傳奇英雄']];

  function repLevel(pts) { var n = REP[0][1]; for (var i = 0; i < REP.length; i++) if (pts >= REP[i][0]) n = REP[i][1]; return n; }
  function townWord(lv) { return lv <= 4 ? '拓荒聚落' : lv <= 8 ? '新興城鎮' : lv <= 12 ? '繁盛城邑' : lv <= 16 ? '雄偉都城' : '傳奇都城'; }
  function fmt(n) { return Number(n).toLocaleString('en-US'); }

  /* ---------- 最近發生（digest 佇列） ---------- */
  function digest(st, text) { st.digest = st.digest || []; st.digest.push(C().dateOf(st.day).label + '｜' + text); if (st.digest.length > 12) st.digest.shift(); }

  /* ---------- 本輪約定（依狀態加句子） ---------- */
  function rules(st) {
    var o = ['數字照抄本資料；任何人（含 NPC）都不能替玩家建造、招募、買賣、移動或開戰；不要自己推進日期。',
      '英雄不在領地時，不要描寫城裡的建造與招募畫面。'];
    var at = W().node(st.map.at);
    if (at.type === 'market') o.push('三界埠城內不准動武；可以交易、打聽消息。');
    if (at.type === 'capital') o.push(at.name + '是' + C().fac(st).name + '的首都，玩家只是新登記的拓荒領主，不會被當成貴賓。');
    if (st.lastBattle && st.lastBattle.day === st.day) o.push('戰鬥已在面板打完，照【戰鬥結果】描寫，不要重演、不要改結果、不要再發戰利品。');
    var today = C().dateOf(st.day).label + '｜';
    if (G.ARK.diplo) o = o.concat(G.ARK.diplo.aiRules(st));
    if (G.ARK.endgame) o = o.concat(G.ARK.endgame.aiRules(st));
    if (G.ARK.people) o = o.concat(G.ARK.people.aiRules(st));
    if (st.digest && st.digest.some(function (d) { return d.indexOf(today) === 0 && /佔領|清空|探索|攻下/.test(d); })) o.push('據點的佔領、戰利品面板都已處理，這則回覆不要再發 gold、item、xp 事件（只描寫）。');
    return o;
  }

  /* ---------- 【系統面板資料】 ---------- */
  function snapshot(st) {
    var c = C(), h = st.hero, f = c.fac(st), d = c.dateOf(st.day), at = W().node(st.map.at), e = c.eff(st);
    var home = c.atHome(st);
    var q = st.town.queue.map(function (x) { return x.name + '（剩 ' + x.left + ' 日）'; }).join('、') || '無';
    var owned = c.data().map.nodes.filter(function (n) { return st.map.nodes[n.id].owned; }).map(function (n) { return n.name; }).join('、') || '無';
    var eq = c.EQ_SLOTS.map(function (k) { return h.equip[k] && c.data().items[h.equip[k]].name; }).filter(Boolean).join('、') || '無';
    var cons = Object.keys(h.cons).map(function (k) { return c.data().items[k].name + '×' + h.cons[k]; }).join('、') || '無';
    var army = st.army.map(function (s) { return c.unitById(st, s.u).name + '×' + s.n; }).join('、') || '沒有部隊';
    var lines = [
      '【系統面板資料】以下由面板計算，是唯一數值來源。照抄，不要自己算、不要補發。',
      '時間：' + d.label + '・' + d.season,
      '位置：' + (at.type === 'market' ? '' : c.data().map.name + '・') + at.name + (home || at.type === 'market' || at.type === 'capital' ? '（城內）' : '（野外）'),
      '英雄：' + h.name + '｜' + f.name + '｜Lv' + h.lv + '｜攻' + c.attr(st, 'atk') + ' 防' + c.attr(st, 'def') + ' 魔' + c.attr(st, 'pow') + ' 知' + c.attr(st, 'know') + '｜法力 ' + h.mana + '/' + c.maxManaOf(st) + '｜聲望 ' + repLevel(st.rep || 0),
      '領地：' + (st.town.name || '（未命名）') + ' Lv' + st.town.main + '（' + townWord(st.town.main) + '）｜工地：' + q,
      '資源：金幣 ' + fmt(st.res.gold) + '｜木材 ' + fmt(st.res.wood) + '｜礦石 ' + fmt(st.res.ore) + '｜' + f.rare.name + ' ' + fmt(st.res.rare),
      '部隊：' + army,
      siegeLine(st)].concat(G.ARK.diplo ? G.ARK.diplo.snapshotLines(st) : []).concat(G.ARK.endgame ? G.ARK.endgame.snapshotLines(st) : []).concat(G.ARK.people ? G.ARK.people.snapshotLines(st) : []).concat([
      '已佔領：' + owned,
      '技能：' + (h.skills.map(function (k) { return c.data().skills[k].name; }).join('、') || '無') + '｜裝備：' + eq + '｜消耗品：' + cons
    ]);
    if (st.digest && st.digest.length) { lines.push('最近發生：'); st.digest.forEach(function (x) { lines.push('・' + x); }); }
    lines.push('本輪約定：'); rules(st).forEach(function (x) { lines.push('・' + x); });
    return lines.join('\n');
  }

  function siegeLine(st) {
    var S = G.ARK.siege, c = C(); if (!S || !st.siege) return '駐軍：無';
    var gar = (st.garrison || []).map(function (s) { return c.unitById(st, s.u).name + '×' + s.n; }).join('、') || '無';
    var dv = c.defOf(st), dc = c.data().rules.defense, nx = st.siege.next, left = nx.day - st.day;
    var t = '駐軍：' + gar + '｜城防：' + (dv.wall ? dc.wall.names[dv.wall - 1] : '無城牆') + '、箭塔 ' + dv.tower + ' 座、結界祭壇 Lv' + dv.altar;
    if (st.pendingSiege) { var th = S.threat(st); t += '｜' + th.name + '正在攻城：' + S.waveText(th.stacks); }
    else if (left <= c.data().rules.siege.warnDays) t += '｜裂隙怪潮 ' + left + ' 天後來襲：' + S.waveText(nx.stacks);
    var rd = st.siege.raid;
    if (rd && !st.pendingSiege && rd.day - st.day <= c.data().rules.diplo.raid.warnDays) t += '｜' + c.data().factions[rd.fac].name + '軍 ' + (rd.day - st.day) + ' 天後來襲：' + S.waveText(rd.stacks);
    return t;
  }

  /* ---------- 面板送出的行動句 ---------- */
  function battleReport(st) {
    var lb = st.lastBattle; if (!lb) return '';
    var lost = lb.lost.filter(function (l) { return l.lost > 0 && l.src !== -2; }).map(function (l) { return l.name + '−' + l.lost; }).join('、') || '無';
    var al = lb.lost.filter(function (l) { return l.src === -2; })[0], o = st.other;
    var ally = al ? '｜盟軍：' + (o && o.name ? o.name + '帶來的' : '') + al.name + '並肩作戰' + (al.lost > 0 ? '（折損 ' + al.lost + '）' : '') : '';
    var foes = (lb.enc && lb.enc.stacks || []).map(function (x) { var u = C().neutralById(x.id); return (u ? u.name : x.id) + '×' + x.n; }).join('、');
    var where = lb.enc && lb.enc.level === 'node' ? lb.enc.label : lb.siege ? '守城（領地遭' + (lb.siege.kind === 'raid' ? C().data().factions[lb.siege.fac].name + '軍' : '裂隙怪潮') + '攻擊）' : '領地城郊';
    return '【戰鬥結果】' + where + '｜對手：' + foes + '｜' + (lb.win ? '勝利' : lb.fled ? '撤退' : '未獲勝') + '｜我方損失：' + lost + ally + (lb.siege && lb.siege.fall ? '｜城破：主城降到 Lv' + st.town.main + '、資源被奪走 ' + lb.siege.fall.pct + '%' + (lb.fled ? '｜英雄被親衛護著從密道撤出城外，隨身部隊全數失散（英雄沒死，請照這個寫）' : '') : lb.siege ? '｜城守住了' : '') + (lb.summary ? '｜' + lb.summary : '');
  }

  /* ---------- AI 回傳區塊 ---------- */
  function cleanJSON(t) {
    t = String(t || '').replace(/^\s*`{3}\s*arkanseth\s*/i, '').replace(/`{3}\s*$/, '');
    t = t.replace(/[“”]/g, '"').replace(/：/g, ':').replace(/，(?=\s*["{\[])/g, ',').replace(/,\s*([}\]])/g, '$1');
    var a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b < a) return null;
    try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
  }
  function norm(s) { return String(s || '').replace(/[\s　，。、「」『』！？：；…—\-,.!?:;'"（）()]/g, ''); }
  function quoteOk(q, reply) {
    q = norm(q); var r = norm(reply); if (q.length < 4) return false; if (r.indexOf(q) >= 0) return true;
    var hit = 0, tot = 0; for (var i = 0; i < q.length - 1; i++) { tot++; if (r.indexOf(q.substr(i, 2)) >= 0) hit++; }
    return tot > 0 && hit / tot >= 0.6;
  }
  /* 載入器送來的 reply 是整則訊息的文字，裡面也有藏起來的區塊本身；quote 與名字檢查要扣掉它，不然一定對得上 */
  function stripBlock(t) {
    t = String(t || '').replace(/`{3}\s*arkanseth[\s\S]*?`{3}/gi, '');
    for (var g = 0; g < 5; g++) {
      var i = t.search(/\{\s*"protocol"\s*:\s*"arkanseth/); if (i < 0) break;
      var e = t.indexOf(']}', i); t = t.slice(0, i) + (e >= 0 ? t.slice(e + 2) : '');
    }
    return t;
  }
  function caps(st) { var w = C().dateOf(st.day).week; return { gold: 200 + 100 * w, xp: 50 + 20 * w, rep: 3 }; }
  function itemByName(name) {
    var I = C().data().items; for (var k in I) { var it = I[k]; if ((it.name === name || it.id === name) && it.slot && (it.rank === '普通' || it.rank === '稀有')) return it; } return null;
  }
  /* 回傳 {auto:[], confirm:[], rejected:[{ev,why}]}；auto 已直接套用，confirm 要玩家按收下 */
  function process(st, blockText, replyText, id) {
    var out = { auto: [], confirm: [], rejected: [] };
    st.aiSeen = st.aiSeen || [];
    if (id && st.aiSeen.indexOf(id) >= 0) return out;
    var j = cleanJSON(blockText);
    if (!j) { out.rejected.push({ ev: null, why: '區塊無法解析' }); remember(st, id); return out; }
    if (j.protocol !== PROTOCOL) { out.rejected.push({ ev: null, why: '協定不符' }); remember(st, id); return out; }
    var evs = Array.isArray(j.events) ? j.events : [];
    var cap = caps(st); st.aiDay = st.aiDay && st.aiDay.day === st.day ? st.aiDay : { day: st.day, gold: 0, xp: 0, rep: 0 };
    var PP = G.ARK.people, nRew = 0, nRec = 0;
    replyText = stripBlock(replyText);
    evs.forEach(function (ev) {
      if (!ev || typeof ev !== 'object') return;
      if (PP && PP.isRecord(ev.type)) {
        if (++nRec > PP.MAX_REC) return out.rejected.push({ ev: ev, why: '一則回覆最多 ' + PP.MAX_REC + ' 個紀錄事件' });
        var pr = PP.handle(st, ev, replyText);
        if (!pr.ok) return out.rejected.push({ ev: ev, why: pr.err });
        out.auto.push({ type: ev.type, label: pr.label, record: true });
        C().addLog(st, { lvl: 'silent', type: 'people.' + ev.type, text: pr.label });
        return;
      }
      if (++nRew > MAX_EVENTS) return out.rejected.push({ ev: ev, why: '一則回覆最多 ' + MAX_EVENTS + ' 個獎勵事件' });
      var q = quoteOk(ev.quote, replyText);
      switch (ev.type) {
        case 'note':
          var t = String(ev.text || '').slice(0, 40); if (!t) return out.rejected.push({ ev: ev, why: '沒有內容' });
          if (q) { st.notes = (st.notes || []).concat([{ day: st.day, text: t }]).slice(-30); out.auto.push({ type: 'note', text: t, label: '情報：' + t }); }
          else out.confirm.push({ type: 'note', text: t, label: '情報：' + t });
          return;
        case 'gold': case 'xp': case 'rep':
          var n = Math.floor(+ev.amount);
          if (!(n > 0)) return out.rejected.push({ ev: ev, why: '數量不正確' });
          if (st.aiDay[ev.type] + n > cap[ev.type]) return out.rejected.push({ ev: ev, why: '超過今天的上限（' + cap[ev.type] + '）' });
          st.aiDay[ev.type] += n;
          var x1 = { type: ev.type, amount: n, reason: String(ev.reason || '').slice(0, 30), label: ({ gold: '金幣 +', xp: '經驗 +', rep: '聲望 +' })[ev.type] + n + (ev.reason ? '（' + String(ev.reason).slice(0, 30) + '）' : ''), quoteOk: q };
          if (q) { apply(st, x1); out.auto.push(x1); } else out.confirm.push(x1);
          return;
        case 'item':
          var it = itemByName(ev.name || ev.item);
          if (!it) return out.rejected.push({ ev: ev, why: '只能給普通或稀有裝備，且要是面板裡有的' });
          if (W().allItems(st).indexOf(it.id) >= 0) return out.rejected.push({ ev: ev, why: '已經有這件' });
          var x2 = { type: 'item', id: it.id, label: '裝備「' + it.name + '」（' + it.rank + '）', quoteOk: q };
          if (q) { apply(st, x2); out.auto.push(x2); } else out.confirm.push(x2);
          return;
        case 'diplo': case 'meet': case 'bond': case 'homeward':
          var DP = G.ARK.diplo; if (!DP) return out.rejected.push({ ev: ev, why: '這版沒有外交' });
          var rr = ev.type === 'diplo' ? DP.aiDiplo(st, ev, q) : ev.type === 'meet' ? DP.aiMeet(st, q) : ev.type === 'bond' ? DP.aiBond(st, ev, q) : G.ARK.endgame.aiHomeward(st, q);
          if (!rr.ok) return out.rejected.push({ ev: ev, why: rr.err });
          rr.events.forEach(function (e) { C().addLog(st, e); });
          out.auto.push({ type: ev.type, label: rr.label });
          return;
        default:
          out.rejected.push({ ev: ev, why: '不在白名單（' + (ev.type || '無類型') + '）' });
      }
    });
    remember(st, id);
    st.aiPending = (st.aiPending || []).concat(out.confirm.map(function (x, k) { x.key = (id || 'x') + ':' + k; return x; })).slice(-20);
    out.rejected.forEach(function (r) { C().addLog(st, { lvl: 'silent', type: 'ai.reject', text: 'AI 提出但未採用：' + r.why }); });
    st.rev++;
    return out;
  }
  /* 獎勵入帳（自動收下與手動收下共用） */
  function apply(st, x) {
    if (x.type === 'gold') st.res.gold += x.amount;
    else if (x.type === 'rep') st.rep = (st.rep || 0) + x.amount;
    else if (x.type === 'note') st.notes = (st.notes || []).concat([{ day: st.day, text: x.text }]).slice(-30);
    else if (x.type === 'item') st.hero.bag.push(x.id);
    else if (x.type === 'xp') { var ev = []; C().gainXP(st, x.amount, ev); ev.forEach(function (e) { C().addLog(st, e); }); }
    C().addLog(st, { lvl: 'digest', type: 'ai.accept', text: '收下：' + x.label });
  }
  function remember(st, id) { if (!id) return; st.aiSeen.push(id); if (st.aiSeen.length > 200) st.aiSeen.shift(); }
  function accept(st, key, take) {
    var i = (st.aiPending || []).findIndex(function (x) { return x.key === key; }); if (i < 0) return { ok: false, err: '找不到這筆' };
    var x = st.aiPending.splice(i, 1)[0];
    if (take) apply(st, x);
    st.rev++;
    return { ok: true, item: x };
  }

  /* ---------- 劇情頁按鈕：會動到數字的按鈕改成打開面板分頁 ---------- */
  var TAB_KEYS = [[/招募|徵兵|升級兵種/, 'recruit'], [/建造|蓋|升級主城|開工|擴建/, 'town'], [/前往|行軍|出發|出城|攻打|探索|巡邏/, 'map'], [/市場|交易|兌換/, 'market'], [/裝備|技能|學習/, 'hero'], [/外交|贈禮|送禮|使者|申請開戰|宣戰/, 'diplo']];
  function buttonTab(text) { for (var i = 0; i < TAB_KEYS.length; i++) if (TAB_KEYS[i][0].test(text)) return TAB_KEYS[i][1]; return null; }

  G.ARK = G.ARK || {};
  G.ARK.ai = {
    PROTOCOL: PROTOCOL, snapshot: snapshot, digest: digest, rules: rules, battleReport: battleReport, process: process, accept: accept,
    cleanJSON: cleanJSON, quoteOk: quoteOk, repLevel: repLevel, townWord: townWord, buttonTab: buttonTab, REP: REP
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = G.ARK.ai;
})(typeof window !== 'undefined' ? window : globalThis);
