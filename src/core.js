/* 阿爾坎瑟斯 V2.0 — 核心規則（時鐘、經濟、城鎮、招募、市場）
 * 純函式＋直接修改 state；不碰 DOM，Node 與瀏覽器共用。
 * 數字來源見 data/rules.json（世界書規則 05、33、36、37、43、44、53）。
 */
(function (G) {
  'use strict';
  var D = null; // { rules, factions:{id:faction}, spells:{id:spell} }

  function init(data) {
    var sp = {};
    (data.spells.spells || data.spells).forEach(function (s) { sp[s.id] = s; });
    D = { rules: data.rules, factions: data.factions, spells: sp };
    return D;
  }
  function R() { return D.rules; }
  function fac(st) { return D.factions[st.faction]; }
  function unitById(st, id) {
    var f = fac(st); for (var i = 0; i < f.units.length; i++) if (f.units[i].id === id) return f.units[i];
    return null;
  }
  function unitOf(st, tier, up) {
    var f = fac(st);
    for (var i = 0; i < f.units.length; i++) { var u = f.units[i]; if (u.tier === tier && !!u.up === !!up) return u; }
    return null;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var RES = ['gold', 'wood', 'ore', 'rare'];
  var RES_NAME = { gold: '金幣', wood: '木材', ore: '礦石', rare: '稀有資源' };
  function resName(st, k) { return k === 'rare' ? fac(st).rare.name : RES_NAME[k]; }

  /* ---------- 時間 ---------- */
  var SEASONS = ['春', '夏', '秋', '冬'];
  function dateOf(day) {
    var week = Math.floor((day - 1) / 7) + 1, dow = (day - 1) % 7 + 1;
    var season = SEASONS[Math.floor((week - 1) / 13) % 4];
    return { day: day, week: week, dow: dow, season: season, label: '第' + week + '週 第' + dow + '日' };
  }

  /* ---------- 英雄 ---------- */
  function maxMana(h) { var m = R().mana; return h.know * m.perKnow + h.lv * m.perLevel; }
  function xpNeed(lv) { return lv * R().xpPerLevel; }
  function spellsFor(st) {
    var f = fac(st), lv = st.hero.lv, un = R().spellUnlock, out = [];
    f.spells.forEach(function (id, i) { if (lv >= un[i]) out.push(id); });
    return out;
  }

  /* ---------- 新遊戲 ---------- */
  function newGame(o) {
    var r = R(), f = D.factions[o.faction];
    if (!f) throw new Error('沒有這個陣營：' + o.faction);
    var attrs = o.attrs || r.aptitude[o.aptitude];
    if (!attrs) throw new Error('屬性未設定');
    var tot = attrs.atk + attrs.def + attrs.pow + attrs.know;
    ['atk', 'def', 'pow', 'know'].forEach(function (k) {
      if (attrs[k] < 0 || attrs[k] > r.start.attrMax) throw new Error('單項屬性不得超過 ' + r.start.attrMax);
    });
    if (tot !== r.start.attrTotal) throw new Error('屬性總和必須是 ' + r.start.attrTotal);
    var st = {
      schema: 'ark.save.v1', rev: 0, day: 1, faction: o.faction,
      seed: (o.seed >>> 0) || 1,
      hero: { name: o.heroName || '無名', lv: 1, xp: 0, atk: attrs.atk, def: attrs.def, pow: attrs.pow, know: attrs.know, mana: 0, spells: [], skills: [] },
      town: {
        name: o.townName || '', main: r.start.main, lumber: r.start.lumber, mine: r.start.mine, refine: r.start.refine,
        dwell: {}, special: false, queue: []
      },
      res: clone(r.start.res),
      avail: {},
      army: [],
      reputation: 0,
      log: []
    };
    for (var t = 1; t <= 7; t++) { st.town.dwell[t] = { built: false, ext: false }; st.avail[t] = 0; }
    r.start.dwell.forEach(function (t) { st.town.dwell[t].built = true; });
    r.start.army.forEach(function (a) { st.army.push({ u: unitOf(st, a.tier, false).id, n: a.n }); });
    st.hero.spells = spellsFor(st);
    st.hero.mana = maxMana(st.hero);
    addLog(st, { lvl: 'narrate', type: 'start', text: '拓荒領地成立' });
    return st;
  }

  /* ---------- 成本 ---------- */
  function scaleCost(base, k) {
    var o = {}; RES.forEach(function (r) { if (base[r]) o[r] = Math.round(base[r] * k); }); return o;
  }
  function mainReqForTier(N) { var g = R().cost.dwell.mainReq; return g === 'N' ? N : 2 * N - 1; }
  function buildInfo(st, kind, tier) {
    var r = R(), c = r.cost, T = st.town, f = fac(st), N, cost, days, name, req = [];
    switch (kind) {
      case 'main':
        N = T.main + 1; if (N > c.main.max) return { ok: false, reason: '已達最高等級' };
        cost = scaleCost(c.main, N); days = c.main.days * N; name = f.buildings.main.name + ' Lv' + N; break;
      case 'lumber': case 'mine': case 'refine':
        N = T[kind] + 1; if (N > c[kind].max) return { ok: false, reason: '已達最高等級' };
        cost = scaleCost(c[kind], N); days = c[kind].days * N; name = f.buildings[kind].name + ' Lv' + N;
        if (N > T.main) req.push({ ok: false, text: '主城需達 Lv' + N });
        break;
      case 'dwell':
        N = tier; if (T.dwell[N].built) return { ok: false, reason: '已建成' };
        cost = scaleCost(c.dwell, N * N); days = (c.dwell.daysBase || 0) + c.dwell.daysPerTier * N; name = f.buildings.dwell[N - 1].name;
        if (N > 1 && !T.dwell[N - 1].built) req.push({ ok: false, text: '需先建成第' + (N - 1) + '階兵種建築' });
        if (T.main < mainReqForTier(N)) req.push({ ok: false, text: '主城需達 Lv' + mainReqForTier(N) });
        break;
      case 'ext':
        N = tier; if (T.dwell[N].ext) return { ok: false, reason: '已擴建' };
        cost = scaleCost(c.dwell, N * N * c.ext.ratio); days = Math.ceil(((c.dwell.daysBase || 0) + c.dwell.daysPerTier * N) * c.ext.ratio);
        name = f.buildings.dwell[N - 1].ext;
        if (!T.dwell[N].built) req.push({ ok: false, text: '需先建成' + f.buildings.dwell[N - 1].name });
        break;
      case 'special':
        if (T.special) return { ok: false, reason: '已建成' };
        cost = scaleCost(c.special, 1); days = c.special.days; name = f.buildings.special.name;
        if (T.main < c.special.mainReq) req.push({ ok: false, text: '主城需達 Lv' + c.special.mainReq });
        break;
      default: return { ok: false, reason: '未知建築' };
    }
    var inQueue = T.queue.some(function (q) { return q.kind === kind && (q.tier || 0) === (tier || 0); });
    if (inQueue) return { ok: false, reason: '已在建造中', name: name, cost: cost, days: days };
    var lack = [];
    RES.forEach(function (k) { if ((cost[k] || 0) > st.res[k]) lack.push(resName(st, k) + '差 ' + (cost[k] - st.res[k])); });
    var slotFree = T.queue.length < r.buildSlots;
    var blocked = req.filter(function (x) { return !x.ok; });
    var reason = blocked.length ? blocked.map(function (x) { return x.text; }).join('；')
      : !slotFree ? '工地只能同時蓋 ' + r.buildSlots + ' 件' : lack.length ? lack.join('、') : '';
    return { ok: !reason, reason: reason, name: name, cost: cost, days: days, kind: kind, tier: tier || 0, lack: lack, reqOk: !blocked.length };
  }
  function listBuilds(st) {
    var out = [buildInfo(st, 'main')];
    var nextShown = false;
    for (var t = 1; t <= 7; t++) {
      if (!st.town.dwell[t].built) { if (!nextShown) { out.push(buildInfo(st, 'dwell', t)); nextShown = true; } }
      else if (!st.town.dwell[t].ext) out.push(buildInfo(st, 'ext', t));
    }
    ['lumber', 'mine', 'refine', 'special'].forEach(function (k) { out.push(buildInfo(st, k)); });
    return out.filter(function (b) { return b.name; });
  }
  function startBuild(st, kind, tier) {
    var b = buildInfo(st, kind, tier);
    if (!b.ok) return { ok: false, err: b.reason || '無法建造' };
    RES.forEach(function (k) { st.res[k] -= (b.cost[k] || 0); });
    st.town.queue.push({ kind: kind, tier: tier || 0, name: b.name, days: b.days, left: b.days });
    st.rev++;
    addLog(st, { lvl: 'silent', type: 'build.start', text: '開工：' + b.name + '（' + b.days + ' 日）' });
    return { ok: true, info: b };
  }
  function finishBuild(st, q) {
    var T = st.town;
    if (q.kind === 'main' || q.kind === 'lumber' || q.kind === 'mine' || q.kind === 'refine') T[q.kind]++;
    else if (q.kind === 'dwell') T.dwell[q.tier].built = true;
    else if (q.kind === 'ext') T.dwell[q.tier].ext = true;
    else if (q.kind === 'special') T.special = true;
  }

  /* ---------- 週產出與名額 ---------- */
  function weeklyIncome(st) {
    var i = R().income, T = st.town;
    return { gold: (i.goldBase || 0) + T.main * i.goldPerMain, wood: T.lumber * i.woodPerLumber, ore: T.mine * i.orePerMine, rare: i.rareBase + T.refine * i.rarePerRefine };
  }
  function weeklyGrowth(st, tier) {
    var rc = R().recruit, d = st.town.dwell[tier];
    if (!d.built) return 0;
    var g = rc.weekly[tier - 1];
    return d.ext ? Math.floor(g * rc.extMult) : g;
  }

  /* ---------- 結束今天 ---------- */
  function endDay(st) {
    var ev = [], T = st.town, done = [];
    T.queue.forEach(function (q) { q.left--; if (q.left <= 0) done.push(q); });
    done.forEach(function (q) {
      finishBuild(st, q);
      ev.push({ lvl: 'digest', type: 'build.done', text: '完工：' + q.name });
    });
    T.queue = T.queue.filter(function (q) { return q.left > 0; });
    // 法力：英雄在主城（M3 之前一律在城內）→ 補滿；否則每日回復 20%
    var mm = maxMana(st.hero);
    if (st.hero.atHome !== false) st.hero.mana = mm;
    else st.hero.mana = Math.min(mm, st.hero.mana + Math.floor(mm * R().mana.dailyRegen));
    var wasDay = st.day;
    st.day++;
    if (wasDay % 7 === 0) ev = ev.concat(weekly(st));
    st.rev++;
    ev.forEach(function (e) { addLog(st, e); });
    return ev;
  }
  function weekly(st) {
    var inc = weeklyIncome(st), parts = [];
    RES.forEach(function (k) { st.res[k] += inc[k]; if (inc[k]) parts.push(resName(st, k) + '+' + inc[k]); });
    var grow = [];
    for (var t = 1; t <= 7; t++) {
      var g = weeklyGrowth(st, t);
      if (g) { st.avail[t] += g; grow.push(unitOf(st, t, false).name + '+' + g); }
    }
    var wk = dateOf(st.day).week - 1;
    return [{ lvl: 'narrate', type: 'week', text: '第' + wk + '週結算：' + parts.join('、') + (grow.length ? '；新兵名額 ' + grow.join('、') : ''), data: { income: inc } }];
  }

  /* ---------- 招募 ---------- */
  function priceOf(tier, up) {
    var rc = R().recruit, g = rc.gold[tier - 1], r = rc.rare[tier - 1];
    if (up) { g = Math.round(g * rc.upMult / 5) * 5; r = Math.ceil(r * rc.upMult); }
    return { gold: g, rare: r };
  }
  function stackIndex(st, uid) { for (var i = 0; i < st.army.length; i++) if (st.army[i].u === uid) return i; return -1; }
  function maxRecruit(st, tier, up) {
    if (up && !st.town.dwell[tier].ext) return 0;
    var p = priceOf(tier, up), n = st.avail[tier];
    if (p.gold) n = Math.min(n, Math.floor(st.res.gold / p.gold));
    if (p.rare) n = Math.min(n, Math.floor(st.res.rare / p.rare));
    var uid = unitOf(st, tier, up).id;
    if (stackIndex(st, uid) < 0 && st.army.length >= R().maxStacks) return 0;
    return Math.max(0, n);
  }
  function recruit(st, tier, up, n) {
    n = Math.floor(n);
    if (!(n > 0)) return { ok: false, err: '數量不正確' };
    if (!st.town.dwell[tier].built) return { ok: false, err: '尚未建成兵種建築' };
    if (up && !st.town.dwell[tier].ext) return { ok: false, err: '需要先擴建才能招募升級兵種' };
    if (n > st.avail[tier]) return { ok: false, err: '本週名額只剩 ' + st.avail[tier] };
    var p = priceOf(tier, up), cg = p.gold * n, cr = p.rare * n;
    if (cg > st.res.gold) return { ok: false, err: '金幣不足（需要 ' + cg + '）' };
    if (cr > st.res.rare) return { ok: false, err: resName(st, 'rare') + '不足（需要 ' + cr + '）' };
    var u = unitOf(st, tier, up), i = stackIndex(st, u.id);
    if (i < 0 && st.army.length >= R().maxStacks) return { ok: false, err: '部隊最多 ' + R().maxStacks + ' 隊' };
    st.res.gold -= cg; st.res.rare -= cr; st.avail[tier] -= n;
    if (i < 0) st.army.push({ u: u.id, n: n }); else st.army[i].n += n;
    st.rev++;
    addLog(st, { lvl: 'silent', type: 'recruit', text: '招募 ' + u.name + '×' + n + '（金幣 ' + cg + (cr ? '、' + resName(st, 'rare') + ' ' + cr : '') + '）' });
    return { ok: true, cost: { gold: cg, rare: cr }, unit: u };
  }
  function upgradeInfo(st, idx) {
    var s = st.army[idx]; if (!s) return null;
    var u = unitById(st, s.u); if (!u || u.up) return null;
    if (!st.town.dwell[u.tier].ext) return { ok: false, reason: '需要' + fac(st).buildings.dwell[u.tier - 1].ext };
    var a = priceOf(u.tier, false), b = priceOf(u.tier, true);
    var per = { gold: b.gold - a.gold, rare: b.rare - a.rare };
    var n = s.n;
    if (per.gold) n = Math.min(n, Math.floor(st.res.gold / per.gold));
    if (per.rare) n = Math.min(n, Math.floor(st.res.rare / per.rare));
    return { ok: n > 0, per: per, max: n, to: unitOf(st, u.tier, true), reason: n > 0 ? '' : '資源不足' };
  }
  function upgradeStack(st, idx, n) {
    var info = upgradeInfo(st, idx); if (!info || !info.ok) return { ok: false, err: (info && info.reason) || '無法升級' };
    n = Math.min(Math.floor(n), info.max); if (!(n > 0)) return { ok: false, err: '數量不正確' };
    var s = st.army[idx], to = info.to, j = stackIndex(st, to.id);
    if (j < 0 && n < s.n && st.army.length >= R().maxStacks) return { ok: false, err: '部隊已滿 7 隊，請整隊升級' };
    st.res.gold -= info.per.gold * n; st.res.rare -= info.per.rare * n;
    s.n -= n;
    if (j >= 0) st.army[j].n += n;
    else if (s.n === 0) { s.u = to.id; s.n = n; }
    else st.army.push({ u: to.id, n: n });
    st.army = st.army.filter(function (x) { return x.n > 0; });
    st.rev++;
    addLog(st, { lvl: 'silent', type: 'upgrade', text: '升級 ' + to.name + '×' + n });
    return { ok: true };
  }
  function dismiss(st, idx, n) {
    var s = st.army[idx]; if (!s) return { ok: false, err: '沒有這隊' };
    n = Math.min(Math.floor(n), s.n); if (!(n > 0)) return { ok: false, err: '數量不正確' };
    if (st.army.length === 1 && n === s.n) return { ok: false, err: '至少要留一隊' };
    s.n -= n; st.army = st.army.filter(function (x) { return x.n > 0; }); st.rev++;
    addLog(st, { lvl: 'silent', type: 'dismiss', text: '遣散 ' + unitById(st, s.u).name + '×' + n });
    return { ok: true };
  }

  /* ---------- 市場（規則 33） ---------- */
  function goldValue(k) { var m = R().market; return k === 'gold' ? 1 : k === 'ore' ? m.orePerUnit : k === 'wood' ? m.woodPerUnit : 0; }
  function tradeQuote(st, from, to, amt) {
    amt = Math.floor(amt);
    if (!(amt > 0) || from === to) return { ok: false, err: '數量不正確' };
    var m = R().market, got;
    if (from === 'rare') { if (to !== 'gold') return { ok: false, err: '稀有資源只能賣成金幣' }; got = amt * m.rareSell; }
    else if (to === 'rare') return { ok: false, err: '稀有資源只能在三界埠買' };
    else got = Math.floor(amt * goldValue(from) / goldValue(to));
    if (amt > st.res[from]) return { ok: false, err: resName(st, from) + '不足' };
    if (got <= 0) return { ok: false, err: '數量太少，換不到' };
    return { ok: true, give: amt, get: got };
  }
  function trade(st, from, to, amt) {
    var q = tradeQuote(st, from, to, amt); if (!q.ok) return q;
    st.res[from] -= q.give; st.res[to] += q.get; st.rev++;
    addLog(st, { lvl: 'silent', type: 'trade', text: resName(st, from) + ' ' + q.give + ' → ' + resName(st, to) + ' ' + q.get });
    return q;
  }

  /* ---------- 紀錄 ---------- */
  function addLog(st, e) {
    st.log.push({ day: st.day, lvl: e.lvl, type: e.type, text: e.text });
    if (st.log.length > 300) st.log.splice(0, st.log.length - 300);
  }

  /* ---------- 存檔檢查 ---------- */
  function check(st) {
    var bad = [];
    RES.forEach(function (k) { if (!(st.res[k] >= 0) || st.res[k] % 1) bad.push('資源 ' + k + '=' + st.res[k]); });
    st.army.forEach(function (s) { if (!unitById(st, s.u)) bad.push('未知兵種 ' + s.u); if (!(s.n > 0) || s.n % 1) bad.push('兵數 ' + s.u + '=' + s.n); });
    if (st.army.length > R().maxStacks) bad.push('部隊超過上限');
    for (var t = 1; t <= 7; t++) { if (st.avail[t] < 0) bad.push('名額<0'); if (st.town.dwell[t].ext && !st.town.dwell[t].built) bad.push('擴建但未建成'); }
    if (st.town.queue.length > R().buildSlots) bad.push('工地超過上限');
    return bad;
  }

  G.ARK = G.ARK || {};
  G.ARK.core = {
    init: init, data: function () { return D; }, newGame: newGame, dateOf: dateOf,
    fac: fac, unitById: unitById, unitOf: unitOf, resName: resName, RES: RES,
    maxMana: maxMana, xpNeed: xpNeed, spellsFor: spellsFor,
    buildInfo: buildInfo, listBuilds: listBuilds, startBuild: startBuild,
    weeklyIncome: weeklyIncome, weeklyGrowth: weeklyGrowth, endDay: endDay,
    priceOf: priceOf, maxRecruit: maxRecruit, recruit: recruit,
    upgradeInfo: upgradeInfo, upgradeStack: upgradeStack, dismiss: dismiss,
    tradeQuote: tradeQuote, trade: trade, check: check, clone: clone
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = G.ARK.core;
})(typeof window !== 'undefined' ? window : globalThis);
