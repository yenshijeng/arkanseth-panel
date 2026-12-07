/* 阿爾坎瑟斯 V2.0 — M15 見聞：人物建檔、行囊（劇情物品）、線索
 * 參考修仙大世界面板：AI 臨時編出的人物與東西由面板記下，下次提到時把資料補給 AI。
 * - npc：有名字的人物（身分、陣營、所在地、下一步打算、一句描述）；打算只給 AI
 * - keep / lose：劇情物品，只是紀錄，沒有任何數值效果（裝備仍走 item 白名單）
 * - clue：線索與進度（取代只有一行字的 note）
 * 這些「紀錄事件」不算在 3 個獎勵事件裡，另有每則 4 個的上限；不必附 quote，但名字要出現在正文裡。
 */
(function (G) {
  'use strict';
  function C() { return G.ARK.core; }
  function D() { return C().data(); }
  function DP() { return G.ARK.diplo; }
  var MAX_PEOPLE = 60, MAX_KEEPS = 20, MAX_CLUES = 12, MAX_REC = 4, FEED = 4;
  var BANNED = /神崎|宇宮|歸途之影/;

  function cut(s, n) { return String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim().slice(0, n); }
  function norm(s) { return String(s || '').replace(/[\s　，。、「」『』！？：；…—\-,.!?:;'"（）()・·]/g, ''); }

  /* 世界書的固定人物：十陣營代表英雄＋薇拉。AI 記到他們時沿用這裡的身分與立繪 */
  function fixed() {
    var o = { '薇拉': { who: '三界埠英雄名冊記錄者', fac: '', img: 'ark_portrait_vera' } };
    var F = D().factions;
    Object.keys(F).forEach(function (k) { var h = F[k].hero; if (h && h.name) o[h.name] = { who: F[k].name + '代表英雄・' + (h.title || ''), fac: k, img: h.img }; });
    return o;
  }
  function fixedOf(name) {
    var fx = fixed(); if (fx[name]) return { name: name, f: fx[name] };
    var short = Object.keys(fx).filter(function (k) { return k.split('・')[0] === name || (name.length >= 2 && k.indexOf(name) === 0); })[0];
    return short ? { name: short, f: fx[short] } : null;
  }
  function facId(v) {
    if (!v) return '';
    var F = D().factions; if (F[v]) return v;
    for (var k in F) if (F[k].name === v || String(v).indexOf(F[k].name) >= 0) return k;
    return '';
  }

  function ensure(st) {
    if (!st.people) st.people = {};
    if (!st.keeps) st.keeps = [];
    if (!st.clues) st.clues = [];
    if (!st.recall) st.recall = { turn: 0, sent: {} };
    if (!st.people['薇拉']) st.people['薇拉'] = { who: '三界埠英雄名冊記錄者', fac: '', where: '三界埠', plan: '', desc: '裹著縫滿各陣營徽記的灰斗篷', met: 1, upd: 0, img: 'ark_portrait_vera', fixed: true };
    return st;
  }
  function seq(st) { st.peopleSeq = (st.peopleSeq || 0) + 1; return st.peopleSeq; }
  function trim(st) {
    var names = Object.keys(st.people); if (names.length <= MAX_PEOPLE) return;
    names.sort(function (a, b) { var A = st.people[a], B = st.people[b]; return ((A.gone ? 0 : 1) - (B.gone ? 0 : 1)) || ((A.upd || 0) - (B.upd || 0)); });
    names.slice(0, names.length - MAX_PEOPLE).forEach(function (n) { if (!st.people[n].fixed) delete st.people[n]; });
  }

  /* ---------- AI 紀錄事件 ---------- */
  function inReply(name, reply) { var n = norm(name); return n.length >= 1 && norm(reply).indexOf(n) >= 0; }
  function npc(st, ev, reply) {
    ensure(st);
    var name = cut(ev.name, 12); if (!name) return { ok: false, err: '人物沒有名字' };
    if (BANNED.test(name)) return { ok: false, err: '這位人物由面板的外交頁記錄' };
    if (st.hero && name === st.hero.name) return { ok: false, err: '不用記玩家自己' };
    if (/^[?？]+$|^(某人|陌生人|不知名)/.test(name)) return { ok: false, err: '還不知道名字的人不用記' };
    var fx = fixedOf(name); if (fx) name = fx.name;
    if (!inReply(name, reply) && !(fx && inReply(String(ev.name), reply))) return { ok: false, err: '正文裡沒有出現「' + name + '」' };
    var p = st.people[name], isNew = !p;
    if (!p) p = st.people[name] = { who: '', fac: '', where: '', plan: '', desc: '', met: st.day };
    if (fx) { p.fixed = true; p.img = fx.f.img; if (!p.who) p.who = fx.f.who; if (!p.fac) p.fac = fx.f.fac; }
    if (ev.who && !fx) p.who = cut(ev.who, 20);
    var fc = facId(ev.faction || ev.fac); if (fc) p.fac = fc;
    if (ev.where) p.where = cut(ev.where, 20);
    if (ev.plan) p.plan = cut(ev.plan, 40);
    if (ev.desc) p.desc = cut(ev.desc, 40);
    if (ev.gone) p.gone = cut(ev.gone, 12); else if (ev.where) delete p.gone;
    p.upd = seq(st);
    trim(st);
    return { ok: true, label: (isNew ? '結識' : '更新') + name + (p.who ? '（' + p.who + '）' : ''), isNew: isNew, name: name };
  }
  function keep(st, ev, reply) {
    ensure(st);
    var name = cut(ev.name, 16); if (!name) return { ok: false, err: '物品沒有名字' };
    var I = D().items; for (var k in I) if (I[k].name === name) return { ok: false, err: '「' + name + '」是裝備，要用 item 事件' };
    /* 物品名 AI 常換句話說（「銅製提燈」正文寫「提燈——銅的」）：全名或最後兩個字（主體名詞）出現就算 */
    if (!inReply(name, reply) && !(norm(name).length >= 3 && inReply(norm(name).slice(-2), reply))) return { ok: false, err: '正文裡沒有出現「' + name + '」' };
    var it = st.keeps.filter(function (x) { return x.name === name; })[0];
    if (it) { if (ev.desc) it.desc = cut(ev.desc, 40); return { ok: true, label: '行囊：' + name + '（更新說明）' }; }
    st.keeps.push({ name: name, desc: cut(ev.desc, 40), from: cut(ev.from, 16), day: st.day });
    if (st.keeps.length > MAX_KEEPS) st.keeps.shift();
    return { ok: true, label: '行囊：得到' + name };
  }
  function lose(st, ev) {
    ensure(st);
    var name = cut(ev.name, 16), i = st.keeps.findIndex(function (x) { return x.name === name; });
    if (i < 0) return { ok: false, err: '行囊裡沒有「' + name + '」' };
    st.keeps.splice(i, 1);
    return { ok: true, label: '行囊：交出或失去' + name };
  }
  function clue(st, ev) {
    ensure(st);
    var name = cut(ev.name, 16); if (!name) return { ok: false, err: '線索沒有名稱' };
    var c = st.clues.filter(function (x) { return x.name === name; })[0], isNew = !c;
    if (!c) {
      if (ev.done) return { ok: false, err: '沒有這條線索可以結案' };
      if (st.clues.filter(function (x) { return !x.done; }).length >= MAX_CLUES) return { ok: false, err: '進行中的線索太多了（最多 ' + MAX_CLUES + ' 條）' };
      c = { name: name, stage: '', text: '', done: false, day: st.day }; st.clues.push(c);
    }
    if (ev.stage) c.stage = cut(ev.stage, 12);
    if (ev.text) c.text = cut(ev.text, 60);
    if (ev.done && !c.done) { c.done = true; c.doneDay = st.day; }
    c.upd = st.day;
    var done = st.clues.filter(function (x) { return x.done; });
    if (done.length > 10) st.clues.splice(st.clues.indexOf(done[0]), 1);
    return { ok: true, label: (isNew ? '新線索：' : c.done ? '結案：' : '線索進展：') + name + (c.stage && !c.done ? '（' + c.stage + '）' : '') };
  }
  function handle(st, ev, reply) {
    if (ev.type === 'npc') return npc(st, ev, reply);
    if (ev.type === 'keep') return keep(st, ev, reply);
    if (ev.type === 'lose') return lose(st, ev);
    if (ev.type === 'clue') return clue(st, ev);
    return { ok: false, err: '不是紀錄事件' };
  }
  function isRecord(type) { return type === 'npc' || type === 'keep' || type === 'lose' || type === 'clue'; }

  /* ---------- 給 AI 的資料 ---------- */
  function facName(f) { return f && D().factions[f] ? D().factions[f].name : ''; }
  function personLine(n, p, withPlan) {
    return n + '：' + [p.who, facName(p.fac), p.desc, p.where ? '在' + p.where : '', p.gone ? '（' + p.gone + '）' : '', withPlan && p.plan ? '打算：' + p.plan : ''].filter(Boolean).join('，');
  }
  /* 人物動向：最近更新的幾位＋目前所在地的人物（玩家看不到打算，只給 AI） */
  function snapshotLines(st) {
    ensure(st);
    var out = [], here = G.ARK.world ? G.ARK.world.node(st.map.at).name : '';
    var live = Object.keys(st.people).filter(function (n) { return !st.people[n].gone && st.people[n].upd; });
    var pick = live.filter(function (n) { var w = st.people[n].where || ''; return here && w && (w.indexOf(here) >= 0 || here.indexOf(w) >= 0); });
    pick = pick.slice(0, FEED + 2);
    live.sort(function (a, b) { return (st.people[b].upd || 0) - (st.people[a].upd || 0); }).forEach(function (n) { if (pick.length < FEED && pick.indexOf(n) < 0) pick.push(n); });
    if (pick.length) out.push('人物動向（玩家看不到，劇情要一致）：' + pick.map(function (n) { var p = st.people[n]; return n + '＠' + (p.where || '不明') + (p.plan ? '；' + p.plan : ''); }).join('｜'));
    if (st.keeps.length) out.push('行囊（劇情物品，沒有數值效果）：' + st.keeps.map(function (x) { return x.name; }).join('、'));
    var open = st.clues.filter(function (x) { return !x.done; });
    if (open.length) out.push('線索：' + open.map(function (x) { return x.name + (x.stage ? '（' + x.stage + '）' : ''); }).join('、'));
    return out;
  }
  /* 被提到才補的詳細資料；3 回合內送過的不重送 */
  /* 線索與物品名常寫成「灰岩礦坑的青白光」，玩家多半只說「灰岩礦坑」：多給幾個別名 */
  function alias(n, item) { var a = [n], b = n.replace(/的/g, ''), i = n.indexOf('的'); if (b !== n) a.push(b); if (i >= 3) a.push(n.slice(0, i)); if (item && b.length >= 3) a.push(b.slice(-2)); return a; }
  function pool(st) {
    ensure(st);
    var out = [], r = st.recall;
    Object.keys(st.people).forEach(function (n) {
      var p = st.people[n], a = [n]; if (n.indexOf('・') > 0) a.push(n.split('・')[0]);
      out.push({ a: a, c: '相關人物', k: 'p:' + n, l: personLine(n, p, false) });
    });
    st.keeps.forEach(function (x) { out.push({ a: alias(x.name, true), c: '相關物品', k: 'k:' + x.name, l: x.name + (x.desc ? '：' + x.desc : '') + (x.from ? '（得自' + x.from + '）' : '') }); });
    st.clues.forEach(function (x) { out.push({ a: alias(x.name), c: '相關線索', k: 'c:' + x.name, l: x.name + (x.done ? '（已結案）' : x.stage ? '（' + x.stage + '）' : '') + (x.text ? '：' + x.text : '') }); });
    return out.filter(function (e) { return !(r.sent[e.k] && r.turn - r.sent[e.k] < 3); });
  }
  /* 依玩家這則訊息找出提到的條目（面板直接送出時用；載入器那邊用同一套規則） */
  function recallFor(st, text, mx) {
    var x = norm(text), hit = pool(st).filter(function (e) { return e.a.some(function (k) { return k && k.length >= 2 && x.indexOf(norm(k)) >= 0; }); }).slice(0, mx || 6);
    return hit;
  }
  function consumed(st, keys) {
    ensure(st); st.recall.turn++;
    (keys || []).forEach(function (k) { st.recall.sent[k] = st.recall.turn; });
    Object.keys(st.recall.sent).forEach(function (k) { if (st.recall.turn - st.recall.sent[k] >= 3) delete st.recall.sent[k]; });
  }
  function aiRules(st) {
    return ['回覆裡第一次出現有名字的人物、人物換了地方或有了新打算、得到或交出劇情物品、線索有進展時，用 npc／keep／lose／clue 事件記下（這些不算在 3 個獎勵事件裡）；還不知道名字的人不記。'];
  }

  /* 玩家手動整理 */
  function remove(st, kind, name) {
    ensure(st);
    if (kind === 'p') { if (st.people[name] && !st.people[name].fixed) delete st.people[name]; else if (st.people[name]) st.people[name].upd = 0; }
    else if (kind === 'k') st.keeps = st.keeps.filter(function (x) { return x.name !== name; });
    else if (kind === 'c') st.clues = st.clues.filter(function (x) { return x.name !== name; });
    st.rev++;
  }

  G.ARK = G.ARK || {};
  G.ARK.people = {
    MAX_REC: MAX_REC, ensure: ensure, handle: handle, isRecord: isRecord, snapshotLines: snapshotLines, pool: pool, recallFor: recallFor,
    consumed: consumed, aiRules: aiRules, remove: remove, fixed: fixed, facName: facName, personLine: personLine
  };
})(typeof window !== 'undefined' ? window : global);
