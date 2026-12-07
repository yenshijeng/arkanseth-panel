/* 阿爾坎瑟斯 V2.0 — 外交、開戰授權、邊境哨站、敵對陣營派軍、另一位異界者（M14-3）
 * 掛在 ARK.diplo；core 在開新局、每天（dayHook）、週結算（weekly）時呼叫，world 在打哨站時呼叫，siege 向這裡要派軍資料。
 * 規則（世界書規則 33、34；舊規則 31、48、51）：
 *  - 對其他九個陣營各有一個關係值 -100～100，切成五級（每週往原本立場回：好感掉 3、仇恨退 1）：敵對、冷淡、中立、友好、同盟。天堂對地獄、天堂對亡靈鎖在敵對。
 *  - 面板行動：派使者贈禮（每陣營每週一次）、申請開戰（回領地才能送，依關係決定天數與核准機率）、攻下對方哨站（關係大跌）。
 *  - AI 可以用 diplo 事件提議 ±1 步（每週上限），要附引句。
 *  - 敵對的鄰國（地圖上的邊境哨站陣營，或固定死敵）會定期派軍攻城，由 siege.js 執行。
 *  - 同盟的陣營在守城時派一隊援軍。
 *  - 另一位異界者：開局暗中二選一、指定陣營；聲望到聲名鵲起才有傳聞；相認與關係升降由 AI 提議。
 */
(function (G) {
  'use strict';
  function C() { return G.ARK.core; }
  function D() { return C().data(); }
  function R() { return D().rules.diplo; }
  function O() { return D().rules.other; }
  function W() { return G.ARK.world; }
  function week(st) { return C().dateOf(st.day).week; }
  function rng(st, salt) { var x = (st.seed * 2246822519 + st.day * 3266489917 + (salt || 0) * 668265263 + (st.rev || 0)) >>> 0; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }
  function facName(id) { var f = D().factions[id]; return f ? f.name : id; }
  function others(st) { return Object.keys(D().factions).filter(function (k) { return k !== st.faction; }).sort(function (a, b) { return D().factions[a].order - D().factions[b].order; }); }
  function pairKey(a, b) { return a + '|' + b; }
  function locked(st, f) { return R().fixed.some(function (p) { return (p[0] === st.faction && p[1] === f) || (p[1] === st.faction && p[0] === f); }); }
  function base(st, f) {
    if (locked(st, f)) return -100;
    var s = R().start; return s[pairKey(st.faction, f)] != null ? s[pairKey(st.faction, f)] : s[pairKey(f, st.faction)] != null ? s[pairKey(f, st.faction)] : 0;
  }

  /* ---------- 初始化 ---------- */
  function ensure(st) {
    if (!R()) return null;
    if (!st.diplo) {
      var pts = {}; others(st).forEach(function (f) { pts[f] = base(st, f); });
      st.diplo = { pts: pts, gift: {}, war: {}, req: null, ai: { w: 0, n: 0 } };
    }
    if (!st.other && O()) initOther(st);
    refreshOutposts(st);
    return st.diplo;
  }
  function initOther(st) {
    var keys = Object.keys(O().who), who = keys[Math.floor(rng(st, 31) * keys.length)], c = O().who[who];
    var fac = c.prefer.filter(function (f) { return f !== st.faction && D().factions[f]; })[0];
    st.other = { who: who, name: c.name, fac: fac, stage: 'hidden', met: false, rel: 0, alive: true, lastBond: -99 };
  }

  /* ---------- 關係 ---------- */
  function lv(p) { var c = R().cut; return p <= c[0] ? 0 : p <= c[1] ? 1 : p < c[2] ? 2 : p < c[3] ? 3 : 4; }
  function level(st, f) { ensure(st); return lv(st.diplo.pts[f]); }
  function levelName(st, f) { return R().levels[level(st, f)]; }
  function isHostile(st, f) { return level(st, f) === 0; }
  function change(st, f, delta, why, ev) {
    ensure(st); if (!(f in st.diplo.pts) || !delta) return 0;
    if (locked(st, f)) return 0;
    var before = level(st, f), p = Math.max(-100, Math.min(100, st.diplo.pts[f] + delta));
    st.diplo.pts[f] = p;
    var after = level(st, f);
    if (after !== before && ev) ev.push({ lvl: 'narrate', type: 'diplo.level', text: '與' + facName(f) + '的關係' + (after > before ? '好轉' : '惡化') + '為「' + R().levels[after] + '」' + (why ? '（' + why + '）' : '') });
    st.rev++;
    return after - before;
  }
  /* 邊境鄰國：地圖哨站的陣營＋固定死敵 */
  function neighbors(st) {
    var m = D().map, o = (m && m.neighbors) ? m.neighbors.slice() : [];
    R().fixed.forEach(function (p) { var x = p[0] === st.faction ? p[1] : p[1] === st.faction ? p[0] : null; if (x && o.indexOf(x) < 0) o.push(x); });
    return o.filter(function (f) { return f !== st.faction && D().factions[f]; });
  }

  /* ---------- 面板行動：贈禮 ---------- */
  function giftCost(st) { var g = R().gift; return g.gold + g.perWeek * week(st); }
  function gift(st, f) {
    ensure(st);
    if (!C().atHome(st)) return { ok: false, err: '英雄要在領地才能派使者' };
    if (!(f in st.diplo.pts)) return { ok: false, err: '沒有這個陣營' };
    if (locked(st, f)) return { ok: false, err: facName(f) + '是不共戴天的死敵，不收禮' };
    if (st.diplo.gift[f] === week(st)) return { ok: false, err: '這週已經送過禮了' };
    var cost = giftCost(st); if (st.res.gold < cost) return { ok: false, err: '金幣不足（需要 ' + cost + '）' };
    st.res.gold -= cost; st.diplo.gift[f] = week(st);
    var ev = []; change(st, f, R().gift.pts, '收到禮物', ev);
    ev.unshift({ lvl: 'digest', type: 'diplo.gift', text: '派使者帶金幣 ' + cost + ' 的禮物前往' + facName(f) });
    ev.forEach(function (e) { C().addLog(st, e); });
    return { ok: true, cost: cost, events: ev };
  }

  /* ---------- 面板行動：開戰申請（規則 48） ---------- */
  function warOn(st, f) { ensure(st); var w = st.diplo.war[f]; return !!w && w >= st.day; }
  function warTerms(st, f) { var r = R().war.req[level(st, f)]; return { days: r[0], chance: r[1] }; }
  function requestWar(st, f) {
    ensure(st);
    if (!C().atHome(st)) return { ok: false, err: '要回到領地，從主城派傳令向首都申請' };
    if (!(f in st.diplo.pts)) return { ok: false, err: '沒有這個陣營' };
    if (st.diplo.req) return { ok: false, err: '已經有一份申請在等回覆' };
    if (warOn(st, f)) return { ok: false, err: '已經取得對' + facName(f) + '的開戰授權' };
    var t = warTerms(st, f), ev = [];
    st.diplo.req = { fac: f, day: st.day, due: st.day + t.days, chance: t.chance };
    if (level(st, f) >= 3) { st.rep = Math.max(0, (st.rep || 0) - R().war.repCostFriendly); ev.push({ lvl: 'digest', type: 'diplo.rep', text: '申請攻打友邦，名聲受損（聲望 −' + R().war.repCostFriendly + '）' }); }
    ev.unshift({ lvl: 'digest', type: 'diplo.req', text: '派傳令向首都申請攻打' + facName(f) + '，約 ' + t.days + ' 天後回覆' });
    ev.forEach(function (e) { C().addLog(st, e); }); st.rev++;
    return { ok: true, days: t.days, chance: t.chance, events: ev };
  }

  /* ---------- 邊境哨站 ---------- */
  function typArmy(w) {
    var T = R().typ, ks = Object.keys(T).map(Number).sort(function (a, b) { return a - b; });
    var row = function (k) { var o = {}; T[k].forEach(function (x) { o[x[0]] = x[1]; }); return o; };
    if (w <= ks[0]) return row(ks[0]);
    var last = ks[ks.length - 1];
    if (w >= last) { var r = row(last), m = 1 + 0.08 * (w - last), o = {}; for (var t in r) o[t] = r[t] * m; return o; }
    var lo = ks.filter(function (k) { return k <= w; }).pop(), hi = ks.filter(function (k) { return k > w; })[0], a = row(lo), b = row(hi), u = (w - lo) / (hi - lo), out = {};
    for (var tier = 1; tier <= 7; tier++) { var v = (a[tier] || 0) * (1 - u) + (b[tier] || 0) * u; if (v > 0.5) out[tier] = v; }
    return out;
  }
  function facArmy(f, w, k, maxStacks) {
    var fa = D().factions[f], ty = typArmy(w), out = [];
    Object.keys(ty).map(Number).sort(function (a, b) { return b - a; }).forEach(function (t) {
      var u = fa.units.filter(function (x) { return x.tier === t && !x.up; })[0], n = Math.round(ty[t] * k);
      if (u && n > 0) out.push({ id: u.id, n: n });
    });
    return out.slice(0, maxStacks || 7);
  }
  function refreshOutposts(st) {
    if (!st.map || !D().map) return;
    var w = Math.max(week(st), R().outpost.week);
    D().map.nodes.forEach(function (n) {
      if (n.type !== 'outpost') return;
      var s = st.map.nodes[n.id]; if (!s) s = st.map.nodes[n.id] = { owned: false, cleared: false, guard: null, respawnWeek: 0, firstClear: false };
      if (!s.owned) s.guard = facArmy(n.fac, w, R().outpost.k, 5);
    });
  }
  function outpostIncome(st) {
    var o = { gold: 0, wood: 0, ore: 0, rare: 0 }; if (!st.map || !D().map || !R()) return o;
    var inc = R().outpost.income;
    D().map.nodes.forEach(function (n) { if (n.type === 'outpost' && st.map.nodes[n.id] && st.map.nodes[n.id].owned) for (var k in inc) o[k] += inc[k]; });
    return o;
  }
  /* world.fightNode 前檢查 */
  function canAttack(st, n) {
    if (n.type !== 'outpost') return { ok: true };
    if (!warOn(st, n.fac)) return { ok: false, err: '要先回領地向首都申請對' + facName(n.fac) + '開戰，核准後才能攻打' };
    return { ok: true };
  }
  function afterOutpost(st, n, res, ev) {
    var s = st.map.nodes[n.id];
    if (!res.win) { change(st, n.fac, -10, '進攻哨站', ev); return; }
    s.owned = true; s.guard = null; s.firstClear = true;
    st.rep = (st.rep || 0) + R().outpost.rep;
    var inc = R().outpost.income;
    ev.push({ lvl: 'narrate', type: 'outpost.take', text: '攻下' + facName(n.fac) + '的「' + n.name + '」：每週 ' + Object.keys(inc).map(function (k) { return C().resName(st, k) + ' +' + inc[k]; }).join('、') });
    change(st, n.fac, R().outpost.pts, '哨站被奪', ev);
    var o = st.other;
    if (o && o.who === 'hayate' && o.met && o.alive && !o.gone && o.fac === n.fac) vendetta(st, ev);
  }
  /* 宇宮颯要親自領軍來討回公道：他的陣營至少敵對，下一次派軍由他帶隊 */
  function vendetta(st, ev) {
    var o = st.other; if (o.vendetta) return;
    o.vendetta = true;
    if (st.diplo.pts[o.fac] > -60) st.diplo.pts[o.fac] = -60;
    if (st.siege && st.siege.raid && st.siege.raid.fac !== o.fac && !st.pendingSiege) st.siege.raid = null;
    ev.push({ lvl: 'narrate', type: 'other.vendetta', text: o.name + '放話：他會親自帶兵來找你算這筆帳' });
  }

  /* ---------- 敵對陣營派軍（siege.js 呼叫） ---------- */
  function raidSource(st) {
    ensure(st);
    var o = st.other; if (o && o.vendetta && o.alive && !o.gone) return o.fac;
    var hs = neighbors(st).filter(function (f) { return isHostile(st, f); });
    if (!hs.length) return null;
    hs.sort(function (a, b) { return st.diplo.pts[a] - st.diplo.pts[b]; });
    return hs[0];
  }
  function raidArmy(f, w) { return facArmy(f, w, R().raid.k, 7); }
  /* 派軍週：第 firstWeek 週起每 every 週；只有固定死敵（沒被玩家惹毛的鄰國）時隔一次才來，免得天堂一開局就被兩面夾攻 */
  function nextRaidWeek(st, src) {
    var o = st.other, r = R().raid, lk = src && locked(st, src) && !(o && o.vendetta && o.fac === src);
    var w = lk ? (r.lockedFirstWeek || r.firstWeek) : r.firstWeek, step = lk ? r.every * 2 : r.every;
    while (w * 7 - st.day < r.warnDays) w += step;
    return w;
  }
  /* 同盟援軍：最友好的同盟陣營派一隊 4 階兵 */
  function allyAid(st) {
    ensure(st);
    var al = others(st).filter(function (f) { return level(st, f) === 4; }).sort(function (a, b) { return st.diplo.pts[b] - st.diplo.pts[a]; })[0];
    if (!al) return null;
    var ty = typArmy(week(st)), fa = D().factions[al], u = fa.units.filter(function (x) { return x.tier === 4 && !x.up; })[0];
    var n = Math.max(1, Math.round((ty[4] || 2) * R().ally.k));
    return { fac: al, id: u.id, n: n };
  }

  /* ---------- 另一位異界者 ---------- */
  function relName(st) { return O().rel[st.other.rel + 1]; }
  function setRel(st, v, ev, why) {
    var o = st.other, before = o.rel; v = Math.max(-1, Math.min(2, v)); if (v === before) return;
    o.rel = v; o.lastBond = st.day;
    ev.push({ lvl: 'narrate', type: 'other.rel', text: '與' + o.name + '的關係變成「' + relName(st) + '」' + (why ? '（' + why + '）' : '') });
    if (v === -1 && o.who === 'hayate') { change(st, o.fac, -60, o.name + '宣戰', ev); vendetta(st, ev); }
    if (v === -1 && o.who === 'kaoru') neighbors(st).forEach(function (f) { if (f !== o.fac) change(st, f, -15, o.name + '在背後遊說', ev); });
    if (v === 2 && before < 2) change(st, o.fac, 20, '與' + o.name + '結盟', ev);
    st.rev++;
  }
  function meet(st, ev) {
    var o = st.other; if (!o || o.met || o.stage !== 'rumor' || !o.alive) return false;
    o.met = true; o.stage = 'met'; o.rel = 0; o.lastBond = st.day;
    ev.push({ lvl: 'narrate', type: 'other.meet', text: '你看見' + o.name + '胸前浮著一圈淡淡的面板亮光——對方也看見了你的。另一位異界者，相認了' });
    st.rev++; return true;
  }

  /* ---------- 每天、每週 ---------- */
  function dayHook(st) {
    if (!ensure(st)) return [];
    var ev = [], q = st.diplo.req;
    if (q && st.day >= q.due) {
      st.diplo.req = null;
      if (rng(st, 41) < q.chance) {
        st.diplo.war[q.fac] = st.day + R().war.days;
        ev.push({ lvl: 'narrate', type: 'diplo.war', text: '首都核准了攻打' + facName(q.fac) + '的申請，授權 ' + R().war.days + ' 天內有效（可以攻打對方的邊境哨站）' });
      } else ev.push({ lvl: 'narrate', type: 'diplo.deny', text: '首都駁回了攻打' + facName(q.fac) + '的申請' });
    }
    var o = st.other;
    if (o && o.stage === 'hidden' && (st.rep || 0) >= O().repRumor) {
      o.stage = 'rumor';
      ev.push({ lvl: 'narrate', type: 'other.rumor', text: '酒館開始流傳：' + facName(o.fac) + '那邊有個崛起得很快的新領主，沒人知道他從哪裡來' });
    }
    return ev;
  }
  function weekly(st) {
    if (!ensure(st)) return [];
    var ev = [], dr = R().drift;
    Object.keys(st.diplo.pts).forEach(function (f) {
      if (locked(st, f)) return;
      var b = base(st, f), p = st.diplo.pts[f];
      if (p > b) st.diplo.pts[f] = Math.max(b, p - dr.fromAbove); else if (p < b) st.diplo.pts[f] = Math.min(b, p + dr.fromBelow);
    });
    refreshOutposts(st);
    return ev;
  }

  /* ---------- AI 提議（ai.js 呼叫） ---------- */
  function facByName(name) { var F = D().factions; for (var k in F) if (F[k].name === name || k === name) return k; return null; }
  function aiDiplo(st, ev, quoteOk) {
    ensure(st);
    var f = facByName(ev.faction || ev.fac), dir = ev.dir > 0 ? 1 : ev.dir < 0 ? -1 : 0;
    if (!f || f === st.faction) return { err: '沒有這個陣營' };
    if (!dir) return { err: 'dir 要是 1 或 -1' };
    if (locked(st, f)) return { err: '固定死敵的關係不會變' };
    var a = st.diplo.ai, w = week(st); if (a.w !== w) { a.w = w; a.n = 0; }
    if (a.n >= R().ai.perWeek) return { err: '這週外交變動已達上限（' + R().ai.perWeek + '）' };
    if (!quoteOk) return { err: '引句對不上劇情' };
    a.n++;
    var out = []; change(st, f, dir * R().ai.pts, String(ev.reason || '').slice(0, 20), out);
    return { ok: true, events: out, label: facName(f) + ' 關係' + (dir > 0 ? '＋' : '－') };
  }
  function aiMeet(st, quoteOk) {
    var o = st.other; if (!o) return { err: '沒有另一位異界者' };
    if (o.met) return { err: '已經相認過了' };
    if (o.stage !== 'rumor') return { err: '還沒有任何傳聞，不能相遇' };
    if (!quoteOk) return { err: '引句對不上劇情' };
    var out = []; meet(st, out); return { ok: true, events: out, label: '與' + o.name + '相認' };
  }
  function aiBond(st, ev, quoteOk) {
    var o = st.other; if (!o || !o.met) return { err: '還沒相認' };
    if (!o.alive) return { err: '對方已經不在了' };
    var dir = ev.dir > 0 ? 1 : ev.dir < 0 ? -1 : 0; if (!dir) return { err: 'dir 要是 1 或 -1' };
    if (st.day - o.lastBond < O().bondGap) return { err: '關係變動太頻繁（' + O().bondGap + ' 天一次）' };
    if (!quoteOk) return { err: '引句對不上劇情' };
    var out = []; setRel(st, o.rel + dir, out, String(ev.reason || '').slice(0, 20)); o.lastBond = st.day;
    return { ok: true, events: out, label: o.name + ' 關係' + (dir > 0 ? '＋' : '－') };
  }

  /* ---------- 給 AI 的快照 ---------- */
  function snapshotLines(st) {
    if (!ensure(st)) return [];
    var nb = neighbors(st);
    var rel = others(st).map(function (f) { return facName(f) + levelName(st, f) + (warOn(st, f) ? '（開戰授權中）' : ''); });
    var L = ['外交：' + rel.join('、') + '｜邊境鄰國：' + nb.map(facName).join('、') + (st.diplo.req ? '｜向首都申請攻打' + facName(st.diplo.req.fac) + '，等待回覆' : '')];
    var o = st.other;
    if (o && o.stage === 'rumor') L.push('傳聞：' + facName(o.fac) + '有個崛起得很快的新領主（還沒見過面）');
    if (o && o.met) L.push('另一位異界者：' + o.name + '（' + facName(o.fac) + '的拓荒領主）｜關係：' + relName(st) + (o.alive ? '' : '｜已身亡'));
    return L;
  }
  function aiRules(st) {
    if (!ensure(st)) return [];
    var o = st.other, r = ['外交關係與開戰授權以本資料為準；NPC 不能替玩家宣戰、簽約或改變外交結果。玩家打字說要送禮、派使者、申請開戰時，描寫他的打算，用括號旁白提醒他到面板「外交」頁操作，不要寫成已完成。'];
    if (!o || o.stage === 'hidden') r.push('另一位異界者還沒有任何傳聞：NPC 不提起、不暗示。');
    else if (!o.met) r.push('另一位異界者還沒露面：只有傳聞，NPC 不知道他的名字。（只給 AI 的資料：他是' + o.name + '，外貌與個性照世界書的' + o.name + '條目，相遇時照著寫；名字要等他自我介紹才出現。）玩家前往三界埠或' + facName(o.fac) + '交界時才可能相遇，相遇時兩人同時看見對方胸前的面板亮光，用 meet 事件記下。');
    else r.push(o.name + '是有自己目標與底線的人，出場要少，不搶玩家的決定；關係有明確轉折時才用 bond 事件。');
    return r;
  }

  G.ARK = G.ARK || {};
  G.ARK.diplo = {
    ensure: ensure, level: level, levelName: levelName, isHostile: isHostile, locked: locked, change: change, neighbors: neighbors, others: others, facName: facName,
    giftCost: giftCost, gift: gift, warOn: warOn, warTerms: warTerms, requestWar: requestWar,
    typArmy: typArmy, facArmy: facArmy, refreshOutposts: refreshOutposts, outpostIncome: outpostIncome, canAttack: canAttack, afterOutpost: afterOutpost,
    raidSource: raidSource, raidArmy: raidArmy, nextRaidWeek: nextRaidWeek, allyAid: allyAid,
    relName: relName, setRel: setRel, meet: meet, dayHook: dayHook, weekly: weekly,
    aiDiplo: aiDiplo, aiMeet: aiMeet, aiBond: aiBond, snapshotLines: snapshotLines, aiRules: aiRules, facByName: facByName
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = G.ARK.diplo;
})(typeof window !== 'undefined' ? window : globalThis);
