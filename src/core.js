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
    var it = {}; ((data.items && data.items.items) || []).concat((data.items && data.items.consumables) || []).forEach(function (x) { it[x.id] = x; });
    var sk = {}; ((data.skills && data.skills.skills) || []).forEach(function (x) { sk[x.id] = x; });
    D = { rules: data.rules, factions: data.factions, spells: sp, neutrals: data.neutrals, items: it, itemData: data.items, skills: sk, skillList: (data.skills && data.skills.skills) || [], maps: data.maps || { central: data.map }, map: data.map || (data.maps && data.maps.central) };
    return D;
  }
  function R() { return D.rules; }
  /* 依陣營切換地圖（一次只玩一局，直接換 D.map） */
  function useMap(st) { var f = st && D.factions[st.faction], m = f && f.map && D.maps[f.map]; D.map = m || D.maps.central || D.map; return D.map; }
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
  var EQ_SLOTS = ['weapon', 'offhand', 'head', 'body', 'acc1', 'acc2'];
  /* 技能＋裝備的效果加總 */
  function eff(st) {
    var o = { atk: 0, def: 0, pow: 0, know: 0, speed: 0, morale: 0, manaMult: 0, regen: 0, flee: 0, dmgTaken: 0, spellPowMult: 0, spellCost: 0, growthMult: 0, recruitDiscount: 0, travelMinus: 0, firstAid: 0, raise: 0 };
    if (!st || !st.hero) return o;
    function add(e) { if (!e) return; for (var k in e) { if (k === 'regen') o.regen = Math.max(o.regen, e[k]); else o[k] = (o[k] || 0) + e[k]; } }
    (st.hero.skills || []).forEach(function (id) { var s = D.skills && D.skills[id]; if (s) add(s.eff); });
    var eq = st.hero.equip || {};
    EQ_SLOTS.forEach(function (k) { var it = eq[k] && D.items && D.items[eq[k]]; if (it) add(it.eff); });
    var fs = D.factions && D.factions[st.faction], spc = fs && fs.buildings && fs.buildings.special;
    if (st.town && st.town.special && spc && spc.effect && spc.effect.hero) add(spc.effect.hero);
    o.dmgTaken = Math.min(0.5, o.dmgTaken); o.spellCost = Math.min(0.6, o.spellCost); o.recruitDiscount = Math.min(0.4, o.recruitDiscount);
    return o;
  }
  function attr(st, k) { return st.hero[k] + eff(st)[k]; }
  function maxMana(h) { var m = R().mana; return h.know * m.perKnow + h.lv * m.perLevel; }
  function maxManaOf(st) { var m = R().mana, e = eff(st), h = st.hero; return Math.floor(((h.know + e.know) * m.perKnow + h.lv * m.perLevel) * (1 + e.manaMult)); }
  function atHome(st) { return !st.map || st.map.at === (D.map && D.map.start || 'home'); }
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
      hero: { name: o.heroName || '無名', lv: 1, xp: 0, atk: attrs.atk, def: attrs.def, pow: attrs.pow, know: attrs.know, base: { atk: attrs.atk, def: attrs.def, pow: attrs.pow, know: attrs.know }, mana: 0, spells: [], skills: [], skillPts: 0 },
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
    st.hero.equip = {}; st.hero.bag = []; st.hero.cons = {};
    st.hero.spells = spellsFor(st);
    useMap(st);
    if (G.ARK.world && D.map) G.ARK.world.initMap(st);
    st.hero.mana = maxManaOf(st);
    if (G.ARK.siege && R().siege) G.ARK.siege.ensure(st);
    if (G.ARK.diplo && R().diplo) G.ARK.diplo.ensure(st);
    if (G.ARK.people) G.ARK.people.ensure(st);
    if (G.ARK.endgame && R().endgame) G.ARK.endgame.ensure(st);
    addLog(st, { lvl: 'narrate', type: 'start', text: '拓荒領地成立' });
    return st;
  }

  /* ---------- 成本 ---------- */
  function scaleCost(base, k) {
    var o = {}; RES.forEach(function (r) { if (base[r]) o[r] = Math.round(base[r] * k); }); return o;
  }
  function defOf(st) { if (!st.town.def) st.town.def = { wall: 0, tower: 0, altar: 0 }; return st.town.def; }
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
      case 'wall': case 'tower': case 'altar':
        var dc = r.defense, dv = defOf(st), lvNow = dv[kind]; N = lvNow + 1;
        if (N > dc.max) return { ok: false, reason: '已達最高等級' };
        var k2 = dv.wall + dv.tower + dv.altar + 1; // 規則 37：三種防禦建築共用強化次數
        cost = { gold: dc.gold * k2, ore: dc.ore * k2 }; days = dc.days * k2; name = dc[kind].names[N - 1];
        if (dc[kind].mainReq && T.main < dc[kind].mainReq[N - 1]) req.push({ ok: false, text: '主城需達 Lv' + dc[kind].mainReq[N - 1] });
        if (dc[kind].wallReq && dv.wall < dc[kind].wallReq[N - 1]) req.push({ ok: false, text: '城牆需達 Lv' + dc[kind].wallReq[N - 1] });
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
    if (R().defense) ['wall', 'tower', 'altar'].forEach(function (k) { out.push(buildInfo(st, k)); });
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
    else if (q.kind === 'wall' || q.kind === 'tower' || q.kind === 'altar') defOf(st)[q.kind]++;
  }

  /* ---------- 週產出與名額 ---------- */
  function weeklyIncome(st) {
    var i = R().income, T = st.town;
    var rare = i.rareBase + T.refine * i.rarePerRefine, sp = fac(st).buildings.special;
    if (T.special && sp.effect && sp.effect.rareMult) rare = Math.round(rare * (1 + sp.effect.rareMult));
    var oreAdd = (T.special && sp.effect && sp.effect.oreAdd) || 0;
    return { gold: (i.goldBase || 0) + T.main * i.goldPerMain, wood: T.lumber * i.woodPerLumber, ore: T.mine * i.orePerMine + oreAdd, rare: rare };
  }
  function weeklyGrowth(st, tier) {
    var rc = R().recruit, d = st.town.dwell[tier];
    if (!d.built) return 0;
    var g = rc.weekly[tier - 1];
    if (d.ext) g *= rc.extMult;
    var sp = fac(st).buildings.special, sg = (st.town.special && sp && sp.effect && sp.effect.growthMult) || 0;
    return Math.floor(g * (1 + eff(st).growthMult + sg));
  }
  function mineIncome(st) {
    var o = { gold: 0, wood: 0, ore: 0, rare: 0 };
    if (!st.map || !D.map) return o;
    D.map.nodes.forEach(function (n) { if (n.type === 'mine' && st.map.nodes[n.id] && st.map.nodes[n.id].owned) o[n.res] += D.map.mineIncome[n.res]; });
    if (G.ARK.diplo) { var op = G.ARK.diplo.outpostIncome(st); RES.forEach(function (k) { o[k] += op[k]; }); }
    return o;
  }

  /* ---------- 結束今天 ---------- */
  function endDay(st) {
    if (st.pendingSiege) return [];   // 怪潮兵臨城下：要先守城才能過下一天
    var ev = [], T = st.town, done = [];
    T.queue.forEach(function (q) { q.left--; if (q.left <= 0) done.push(q); });
    done.forEach(function (q) {
      finishBuild(st, q);
      ev.push({ lvl: 'digest', type: 'build.done', text: '完工：' + q.name });
    });
    T.queue = T.queue.filter(function (q) { return q.left > 0; });
    // 法力：英雄在主城（M3 之前一律在城內）→ 補滿；否則每日回復 20%
    var mm = maxManaOf(st), e = eff(st);
    if (atHome(st)) st.hero.mana = mm;
    else st.hero.mana = Math.min(mm, st.hero.mana + Math.floor(mm * (e.regen || R().mana.dailyRegen)));
    var wasDay = st.day;
    st.day++;
    if (wasDay % 7 === 0) ev = ev.concat(weekly(st));
    if (G.ARK.diplo) ev = ev.concat(G.ARK.diplo.dayHook(st));
    if (G.ARK.endgame) ev = ev.concat(G.ARK.endgame.dayHook(st));
    if (G.ARK.siege) ev = ev.concat(G.ARK.siege.dayHook(st));
    st.rev++;
    ev.forEach(function (e) { addLog(st, e); });
    return ev;
  }
  function weekly(st) {
    var inc = weeklyIncome(st), parts = [];
    var mines = mineIncome(st); RES.forEach(function (k) { inc[k] += mines[k]; });
    RES.forEach(function (k) { st.res[k] += inc[k]; if (inc[k]) parts.push(resName(st, k) + '+' + inc[k]); });
    var grow = [];
    for (var t = 1; t <= 7; t++) {
      var g = weeklyGrowth(st, t);
      if (g) { st.avail[t] += g; grow.push(unitOf(st, t, false).name + '+' + g); }
    }
    var wk = dateOf(st.day).week - 1;
    var extra = (G.ARK.world && G.ARK.world.weekly) ? G.ARK.world.weekly(st) : [];
    if (G.ARK.diplo) extra = extra.concat(G.ARK.diplo.weekly(st));
    return [{ lvl: 'narrate', type: 'week', text: '第' + wk + '週結算：' + parts.join('、') + (grow.length ? '；新兵名額 ' + grow.join('、') : ''), data: { income: inc } }].concat(extra);
  }

  /* ---------- 招募 ---------- */
  function priceFor(st, tier, up) {
    var p = priceOf(tier, up), d = eff(st).recruitDiscount, spc = fac(st).buildings && fac(st).buildings.special;
    if (st.town && st.town.special && spc && spc.effect && spc.effect.constructDiscount) { var uu = unitOf(st, tier, up); if (uu && uu.tags.indexOf('construct') >= 0) d += spc.effect.constructDiscount; }
    return { gold: Math.round(p.gold * (1 - d)), rare: p.rare };
  }
  function priceOf(tier, up) {
    var rc = R().recruit, g = rc.gold[tier - 1], r = rc.rare[tier - 1];
    if (up) { g = Math.round(g * rc.upMult / 5) * 5; r = Math.ceil(r * rc.upMult); }
    return { gold: g, rare: r };
  }
  function stackIndex(st, uid) { for (var i = 0; i < st.army.length; i++) if (st.army[i].u === uid) return i; return -1; }
  function maxRecruit(st, tier, up) {
    if (up && !st.town.dwell[tier].ext) return 0;
    if (!atHome(st)) return 0;
    var p = priceFor(st, tier, up), n = st.avail[tier];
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
    if (!atHome(st)) return { ok: false, err: '英雄要回到領地才能招募' };
    var p = priceFor(st, tier, up), cg = p.gold * n, cr = p.rare * n;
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
    if (!atHome(st)) return { ok: false, reason: '英雄要回到領地才能升級兵種' };
    var a = priceFor(st, u.tier, false), b = priceFor(st, u.tier, true);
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

  /* ---------- 戰力評估（Lanchester：一隊強度 ∝ (數量×單兵值)²，所以單兵值取平方根） ---------- */
  function abilMult(a) {
    var m = 1;
    if (a.shots) m *= a.doubleShot ? 1.75 : 1.4;
    if (a.fly) m *= 1.15;
    if (a.retal === 2) m *= 1.08; else if (a.retal === 'inf') m *= 1.15;
    if (a.defendX2) m *= 1.04;
    if (a.heal) m *= 1 + a.heal * 0.04;
    if (a.noMeleePenalty) m *= 1.05;
    if (a.charge) m *= 1.08;
    if (a.resurrect) m *= 1.2;
    if (a.vsTag) m *= 1.03;
    return m;
  }
  function unitValue(u) {
    var avg = (u.dmg[0] + u.dmg[1]) / 2;
    return Math.sqrt(u.hp * avg * (1 + 0.05 * u.atk) * (1 + 0.05 * u.def) * abilMult(u.abil || {}));
  }
  function armyValue(st) {
    return st.army.reduce(function (a, s) { return a + unitValue(unitById(st, s.u)) * s.n; }, 0);
  }
  /* 部隊戰力：各隊 (數量×單兵值) 的平方和開根號。拆散的部隊比集中的弱（大隊會逐一擊破小隊）。 */
  function armyStrength(st) {
    return Math.sqrt(st.army.reduce(function (a, s) { var x = unitValue(unitById(st, s.u)) * s.n; return a + x * x; }, 0));
  }

  /* ---------- 遭遇（M2 先用「巡邏城郊」，M3 改由地圖節點產生） ---------- */
  var LEVELS = { weak: { k: 0.45, name: '零星' }, normal: { k: 0.75, name: '一般' }, strong: { k: 1.0, name: '棘手' }, deadly: { k: 1.3, name: '危險' } };
  function neutralList() { return (D.neutrals && D.neutrals.units) || []; }
  /* 中立生物；找不到時找各陣營兵種（敵對陣營的哨站守軍、派來攻城的軍隊、同盟援軍） */
  function neutralById(id) {
    var l = neutralList(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    for (var k in D.factions) { var us = D.factions[k].units; for (var j = 0; j < us.length; j++) if (us[j].id === id) return us[j]; }
    return null;
  }
  function makeEncounter(st, level, seed) {
    var L = LEVELS[level] || LEVELS.normal, rng = seed >>> 0 || 1;
    function r() { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; }
    var week = dateOf(st.day).week, myTop = st.army.reduce(function (m, s) { return Math.max(m, unitById(st, s.u).tier); }, 1);
    var maxTier = Math.min(7, myTop + 1, 1 + Math.floor((week + 1) / 2));
    var pool = neutralList().filter(function (u) { return u.tier <= maxTier; });
    var nStacks = 1 + Math.floor(r() * 3), picks = [];
    for (var i = 0; i < nStacks; i++) {
      var hi = pool.filter(function (u) { return u.tier >= maxTier - 2; }); var src = hi.length ? hi : pool;
      picks.push(src[Math.floor(r() * src.length)]);
    }
    var target = Math.max(5, armyStrength(st) * L.k), share = target / Math.sqrt(nStacks);
    var stacks = picks.map(function (u) { return { id: u.id, n: Math.max(1, Math.round(share / unitValue(u))) }; });
    return { level: level, label: L.name, stacks: stacks, value: Math.round(target) };
  }

  /* ---------- 開戰與結算 ---------- */
  function heroForBattle(st) {
    var h = st.hero, e = eff(st);
    var spells = h.spells.map(function (id) {
      var s = JSON.parse(JSON.stringify(D.spells[id]));
      s.cost = Math.max(1, Math.round(s.cost * (1 - e.spellCost)));
      var spB = fac(st).buildings && fac(st).buildings.special;
      var pm = e.spellPowMult + ((fac(st).trait && fac(st).trait.spellPow) || 0) + ((st.town && st.town.special && spB && spB.effect && spB.effect.spellPow) || 0);
      if (s.kind !== 'shield') { s.base = Math.round(s.base * (1 + pm) * 10) / 10; s.perPow = Math.round(s.perPow * (1 + pm) * 10) / 10; }
      return s;
    });
    return { name: h.name, atk: h.atk + e.atk, def: h.def + e.def, pow: h.pow + e.pow, know: h.know + e.know, mana: h.mana, spells: spells, dmgTaken: e.dmgTaken };
  }
  function poisonMult(st) { var sp = fac(st).buildings && fac(st).buildings.special; return (st.town && st.town.special && sp && sp.effect && sp.effect.poisonMult) || 0; }
  function startBattle(st, enc, opt) {
    opt = opt || {};
    var B = G.ARK.battle, f = fac(st), E = eff(st);
    var mine = st.army.map(function (s, i) { return { def: unitById(st, s.u), n: s.n, traitVs: f.trait && f.trait.vsTag, src: i, poisonMult: poisonMult(st), morale: E.morale, spdBonus: E.speed + ((f.trait && f.trait.speed) || 0) }; });
    // 盟友（另一位異界者帶來的部隊）：src = -2，戰後損失不算進自己的部隊
    (opt.allies || []).forEach(function (a) { mine.push({ def: neutralById(a.id), n: a.n, src: -2, morale: 0 }); });
    st.battle = B.create({
      seed: opt.seed || (st.seed + st.day * 131 + st.rev),
      attacker: { name: st.hero.name, hero: heroForBattle(st), stacks: mine },
      defender: { name: opt.enemyName || ('野外的' + enc.label + '敵人'), stacks: enc.stacks.map(function (x) { return { def: neutralById(x.id), n: x.n }; }) },
      fleeBase: (opt.fleeBase == null ? 0.5 : opt.fleeBase) + E.flee
    });
    st.battleCtx = { kind: opt.kind || 'patrol', enc: enc, day: st.day, node: opt.node || null, charm: false };
    st.rev++;
    return st.battle;
  }
  function attrUp(st) {
    var h = st.hero, w = h.base || { atk: 1, def: 1, pow: 1, know: 1 }, keys = ['atk', 'def', 'pow', 'know'];
    var tot = keys.reduce(function (a, k) { return a + w[k] + 1; }, 0), x = ((st.seed + h.lv * 7919) % 1000) / 1000 * tot;
    for (var i = 0; i < 4; i++) { x -= w[keys[i]] + 1; if (x < 0) return keys[i]; }
    return 'know';
  }
  var ATTR_NAME = { atk: '攻擊', def: '防禦', pow: '魔力', know: '知識' };
  function xpMult(st) { var f = fac(st), sp = f.buildings && f.buildings.special; return 1 + ((st.town && st.town.special && sp && sp.effect && sp.effect.xpMult) || 0); }
  function gainXP(st, xp, ev) {
    var h = st.hero; xp = Math.round(xp * xpMult(st)); h.xp += xp;
    while (h.xp >= xpNeed(h.lv) && h.lv < 30) {
      h.xp -= xpNeed(h.lv); h.lv++;
      var k = attrUp(st); h[k]++;
      var spells = spellsFor(st), newSp = spells.filter(function (s) { return h.spells.indexOf(s) < 0; });
      h.spells = spells;
      ev.push({ lvl: 'narrate', type: 'levelup', text: h.name + ' 升到 ' + h.lv + ' 級，' + ATTR_NAME[k] + ' +1' + (newSp.length ? '；學會「' + newSp.map(function (s) { return D.spells[s].name; }).join('、') + '」' : '') + (h.lv % 5 === 0 ? '；獲得 1 技能點（M3 開放）' : '') });
      if (h.lv % 5 === 0) h.skillPts = (h.skillPts || 0) + 1;
    }
    return xp;
  }
  function finishBattle(st) {
    var B = G.ARK.battle, b = st.battle; if (!b || !b.over) return { ok: false, err: '戰鬥尚未結束' };
    var ev = [], res = { win: b.over.winner === 0, fled: !!b.over.fled, gameOver: false, lost: [], xp: 0, gold: 0 };
    if (b.over.winner === 1 && b.over.reason === 'wipe') {
      var lc = b.over.last || B.lastChance(b);
      if (!lc.escaped) res.gameOver = true; else res.fled = true;
      // 守城戰敗：英雄由親衛掩護撤出城外（rules.siege.heroSafe）
      if (res.gameOver && st.battleCtx && st.battleCtx.kind === 'siege' && R().siege && R().siege.heroSafe) { res.gameOver = false; res.fled = true; ev.push({ lvl: 'narrate', type: 'siege.escape', text: '城門失守，親衛拚死護著英雄從密道撤出城外' }); }
    }
    var sum = B.summary(b);
    sum.sides[0].forEach(function (x) { res.lost.push({ src: x.src, uid: x.uid, name: x.name, lost: x.lost, left: x.n }); });
    // 英雄法力照戰鬥內扣
    st.hero.mana = b.heroes[0] ? b.heroes[0].mana : st.hero.mana;
    if (res.fled || res.gameOver || b.over.reason === 'timeout') {
      if (res.fled) { st.army = []; ev.push({ lvl: 'narrate', type: 'battle.fled', text: '撤退：英雄脫身，軍隊全部失散' }); }
      if (b.over.reason === 'timeout') ev.push({ lvl: 'narrate', type: 'battle.draw', text: '戰鬥僵持，雙方撤離' });
    }
    var sgx = st.battleCtx && st.battleCtx.kind === 'siege';
    if (sgx) G.ARK.siege.applyLosses(st, st.battleCtx, res);
    else if (!res.fled && !res.gameOver) {
      var keep = [];
      st.army.forEach(function (s, i) {
        var x = res.lost.filter(function (l) { return l.src === i; })[0];
        if (x) s.n = x.left;
        if (s.n > 0) keep.push(s);
      });
      st.army = keep;
    }
    if (res.win && eff(st).firstAid > 0) {
      var fa = eff(st).firstAid, saved = [];
      res.lost.forEach(function (l) {
        var k = Math.floor(l.lost * fa); if (k <= 0 || !unitById(st, l.uid)) return;
        var i = stackIndex(st, l.uid); if (i < 0) { if (st.army.length >= R().maxStacks) return; st.army.push({ u: l.uid, n: k }); } else st.army[i].n += k;
        l.lost -= k; saved.push(l.name + ' ' + k);
      });
      if (saved.length) ev.push({ lvl: 'digest', type: 'firstaid', text: '戰地急救救回：' + saved.join('、') });
    }
    if (res.win) raiseDead(st, b, ev);
    if (res.win) {
      // 經驗＝√擊殺總生命 ×5（一般戰鬥約 50～150，對應規則 05）；戰利品＝√擊殺總生命 ×6（取整到 10）
      res.xp = Math.max(30, Math.round(Math.sqrt(sum.killedHP[0]) * 5));
      res.gold = Math.round(Math.sqrt(sum.killedHP[0]) * 6 / 10) * 10;
      st.res.gold += res.gold;
      res.xp = gainXP(st, res.xp, ev);
      ev.unshift({ lvl: 'narrate', type: 'battle.win', text: '戰鬥勝利：經驗 +' + res.xp + '、戰利品金幣 +' + res.gold });
    }
    if (res.gameOver) { st.gameOver = { day: st.day, reason: 'battle' }; ev.push({ lvl: 'narrate', type: 'gameover', text: '英雄戰敗未能脫身' }); }
    if (sgx) G.ARK.siege.afterSiege(st, b, res, ev);
    if (G.ARK.world && G.ARK.world.afterBattle) G.ARK.world.afterBattle(st, st.battleCtx, res, ev);
    // 戰後窗口（規則 28）：本場有損失、英雄會生命回歸且法力夠
    var ps = postSpell(st), canRes = res.win && !!ps && st.hero.mana >= ps.cost && res.lost.some(function (l) { return l.lost > 0 && (!ps.onlyTag || (unitById(st, l.uid).tags || []).indexOf(ps.onlyTag) >= 0); });
    st.lastBattle = { day: st.day, win: res.win, fled: res.fled, lost: res.lost, resWindow: canRes, resUsed: false, log: b.log.slice(-40), enc: st.battleCtx && st.battleCtx.enc };
    if (sgx) { var hr = st.siege.history[st.siege.history.length - 1]; st.lastBattle.siege = { held: hr.held, fall: hr.fall || null, kind: hr.kind || 'wave', fac: hr.fac || null }; }
    st.battle = null; st.battleCtx = null;
    if (st.army.length === 0 && !res.gameOver) { st.army = []; }
    st.rev++;
    ev.forEach(function (e) { addLog(st, e); });
    return { ok: true, res: res, events: ev };
  }
  /* 亡者號令：打贏後，被擊殺的敵方活物生命 × 轉化率 → 1 階基本兵 */
  function raiseRate(st) { var f = fac(st), r = (f.trait && f.trait.raise) || 0; if (!r) return 0; if (st.town.special && f.buildings.special.effect) r += f.buildings.special.effect.raise || 0; return r + eff(st).raise; }
  function raiseDead(st, b, ev) {
    var rate = raiseRate(st); if (!rate) return 0;
    var hp = 0; b.units.forEach(function (u) { if (u.side === 1 && u.tags.indexOf('living') >= 0) hp += (u.n0 - u.n) * u.hp; });
    var sk = unitOf(st, 1, false), n = Math.floor(hp * rate / sk.hp); if (n <= 0) return 0;
    var i = stackIndex(st, sk.id);
    if (i < 0) { if (st.army.length >= R().maxStacks) { ev.push({ lvl: 'digest', type: 'raise', text: '亡者號令：部隊已滿 7 隊，' + n + ' 名' + sk.name + '無處編入' }); return 0; } st.army.push({ u: sk.id, n: n }); }
    else st.army[i].n += n;
    ev.push({ lvl: 'digest', type: 'raise', text: '亡者號令：' + n + ' 名' + sk.name + '從戰場上站起來' });
    return n;
  }
  function postSpell(st) { var ids = fac(st).spells.filter(function (id) { return D.spells[id].postBattle && st.hero.spells.indexOf(id) >= 0; }); return ids.length ? D.spells[ids[0]] : null; }
  /* 戰後窗口：對一隊有損失的部隊施放生命回歸（只限本場剛結束、只限一次） */
  function postBattleResurrect(st, src) {
    var lb = st.lastBattle; if (!lb || !lb.resWindow || lb.resUsed) return { ok: false, err: '戰後窗口已關閉' };
    var sp = postSpell(st); if (!sp) return { ok: false, err: '不會戰後復活的法術' }; if (st.hero.mana < sp.cost) return { ok: false, err: '法力不足' };
    var l = lb.lost.filter(function (x) { return x.src === src && x.lost > 0; })[0]; if (!l) return { ok: false, err: '這隊沒有損失' };
    var u = unitById(st, l.uid);
    if (sp.onlyTag && (u.tags || []).indexOf(sp.onlyTag) < 0) return { ok: false, err: sp.name + '只能用在' + (sp.onlyTag === 'undead' ? '不死' : '活著的') + '部隊' };
    var back = Math.min(l.lost, Math.floor((sp.base + sp.perPow * st.hero.pow) / u.hp));
    if (back <= 0) return { ok: false, err: '法力威力不足以復活任何一名' };
    var i = stackIndex(st, l.uid);
    if (i < 0) { if (st.army.length >= R().maxStacks) return { ok: false, err: '部隊已滿' }; st.army.push({ u: l.uid, n: back }); }
    else st.army[i].n += back;
    st.hero.mana -= sp.cost; lb.resUsed = true; lb.resWindow = false; st.rev++;
    addLog(st, { lvl: 'digest', type: 'resurrect', text: sp.name + '：' + u.name + ' 復活 ' + back + ' 名' });
    return { ok: true, back: back, name: u.name };
  }
  function closeResWindow(st) { if (st.lastBattle) st.lastBattle.resWindow = false; }

  /* ---------- 技能（規則 30） ---------- */
  function learnSkill(st, id) {
    var h = st.hero, s = D.skills[id];
    if (!s) return { ok: false, err: '沒有這個技能' };
    if (!(h.skillPts > 0)) return { ok: false, err: '沒有技能點' };
    if (h.skills.indexOf(id) >= 0) return { ok: false, err: '已經學過' };
    h.skills.push(id); h.skillPts--; st.rev++;
    addLog(st, { lvl: 'digest', type: 'skill', text: '習得技能「' + s.name + '」' });
    return { ok: true, skill: s };
  }

  /* ---------- 紀錄 ---------- */
  function addLog(st, e) {
    st.log.push({ day: st.day, lvl: e.lvl, type: e.type, text: e.text });
    if (e.lvl !== 'silent' && G.ARK.ai && st.hero) G.ARK.ai.digest(st, e.text);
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
    init: init, data: function () { return D; }, useMap: useMap, raiseRate: raiseRate, postSpell: postSpell, newGame: newGame, dateOf: dateOf,
    fac: fac, unitById: unitById, unitOf: unitOf, resName: resName, RES: RES,
    maxMana: maxMana, xpNeed: xpNeed, spellsFor: spellsFor,
    buildInfo: buildInfo, listBuilds: listBuilds, startBuild: startBuild,
    weeklyIncome: weeklyIncome, weeklyGrowth: weeklyGrowth, endDay: endDay,
    priceOf: priceOf, maxRecruit: maxRecruit, recruit: recruit,
    upgradeInfo: upgradeInfo, upgradeStack: upgradeStack, dismiss: dismiss,
    tradeQuote: tradeQuote, trade: trade, check: check, clone: clone,
    eff: eff, attr: attr, maxManaOf: maxManaOf, atHome: atHome, EQ_SLOTS: EQ_SLOTS, priceFor: priceFor, mineIncome: mineIncome, learnSkill: learnSkill, poisonMult: poisonMult, defOf: defOf, addLog: addLog, stackIndex: stackIndex, gainXP: gainXP,
    unitValue: unitValue, armyValue: armyValue, armyStrength: armyStrength, neutralById: neutralById, makeEncounter: makeEncounter, LEVELS: LEVELS,
    startBattle: startBattle, finishBattle: finishBattle, postBattleResurrect: postBattleResurrect, closeResWindow: closeResWindow, heroForBattle: heroForBattle
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = G.ARK.core;
})(typeof window !== 'undefined' ? window : globalThis);
