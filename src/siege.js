/* 阿爾坎瑟斯 V2.0 — 裂隙怪潮、守城、留駐軍、城破（M14-2）
 * 掛在 ARK.siege；core 在結束一天（dayHook）、戰鬥結算（applyLosses、afterSiege）時呼叫這裡。
 * 規則：
 *  - 第 6 週起每 4 週一次，怪潮在該週最後一天抵達領地，7 天前預警（data/rules.json 的 siege）。
 *  - 英雄在領地：怪潮抵達當天停下來，由玩家親自指揮守城（英雄部隊＋駐軍一起上場）。
 *  - 英雄不在：駐軍＋防禦建築自動守城（電腦對電腦），結果寫進近況。
 *  - 守方全滅而且城門被破（沒有城牆就直接算）→ 城破，照世界書規則 29：主城降 1～3 級、資源被奪 50～70%。
 *  - 怪潮只掠奪破壞，不佔領；打完就退回裂隙。陣營軍佔領留到 M14-3。
 */
(function (G) {
  'use strict';
  function C() { return G.ARK.core; }
  function B() { return G.ARK.battle; }
  function D() { return C().data(); }
  function R() { return D().rules; }
  var MAX_FIELD = 9; // 戰場守方第 0 欄最多擺 9 隊

  function ensure(st) {
    C().defOf(st);
    if (!st.garrison) st.garrison = [];
    if (!st.siege) st.siege = { n: 0, history: [] };
    if (!st.siege.next) st.siege.next = schedule(st, 0);
    return st.siege;
  }
  function week(st) { return C().dateOf(st.day).week; }
  /* 第 k 次怪潮（從 0 起算）的抵達日：第 firstWeek+every×k 週的最後一天 */
  function schedule(st, k) {
    var s = R().siege, w = s.firstWeek + s.every * k;
    return { k: k, week: w, day: w * 7, stacks: waveOf(w) };
  }
  /* 怪潮編成：隨週數成長。碎靈前期主力，元素殘響第 6 週起，元素君主第 18 週起 */
  var WAVE = { s0: 14, s1: 6, e: 0.17, l0: 12, l1: 2 }; // M14-2 用 siege_sim 調出來的：英雄帶全軍守城損失約 20～40%
  function waveOf(w) {
    var shard = Math.round(WAVE.s0 + WAVE.s1 * w), echo = Math.max(0, Math.round(WAVE.e * (w - 2) * (w - 2))), lord = w >= 14 ? Math.max(0, Math.round((w - WAVE.l0) / WAVE.l1)) : 0;
    var st = [];
    // 碎靈拆成兩隊，看起來像一波一波湧出來
    st.push({ id: 'n_shard', n: Math.ceil(shard / 2) }, { id: 'n_shard', n: Math.floor(shard / 2) });
    if (echo) st.push({ id: 'n_echo', n: echo });
    if (lord) st.push({ id: 'n_elemlord', n: lord });
    return st;
  }
  function waveText(stacks) {
    var agg = {}; stacks.forEach(function (s) { agg[s.id] = (agg[s.id] || 0) + s.n; });
    return Object.keys(agg).map(function (id) { return C().neutralById(id).name + ' ' + agg[id]; }).join('、');
  }
  function daysLeft(st) { ensure(st); return st.siege.next.day - st.day; }

  /* ---------- 每天 ---------- */
  function dayHook(st) {
    ensure(st);
    var ev = [], nx = st.siege.next, warn = R().siege.warnDays;
    if (st.day === nx.day - warn) ev.push({ lvl: 'narrate', type: 'siege.warn', text: '裂隙騷動：' + warn + ' 天後（第' + nx.week + '週最後一天）會有一波裂隙怪潮來襲領地，規模約 ' + waveText(nx.stacks) });
    if (st.day >= nx.day && !st.pendingSiege) {
      if (C().atHome(st)) {
        st.pendingSiege = true;
        ev.push({ lvl: 'narrate', type: 'siege.arrive', text: '裂隙怪潮兵臨城下：' + waveText(nx.stacks) + '。英雄在城裡，親自指揮守城' });
      } else ev = ev.concat(autoDefend(st));
    }
    return ev;
  }

  /* ---------- 組守方部隊：英雄部隊（英雄在城裡時）＋駐軍，同兵種合併，最多 9 隊 ---------- */
  function defenders(st, withHero) {
    var list = [];
    function add(arr, from) { arr.forEach(function (s, i) { if (s.n > 0) list.push({ u: s.u, n: s.n, parts: [{ from: from, i: i, n: s.n }] }); }); }
    if (withHero) add(st.army, 'army');
    add(st.garrison, 'garrison');
    var merged = [];
    list.forEach(function (x) {
      var m = merged.filter(function (y) { return y.u === x.u; })[0];
      if (m) { m.n += x.n; m.parts = m.parts.concat(x.parts); } else merged.push(x);
    });
    merged.sort(function (a, b) { return C().unitValue(C().unitById(st, b.u)) * b.n - C().unitValue(C().unitById(st, a.u)) * a.n; });
    return merged.slice(0, MAX_FIELD);
  }
  function siegeOpts(st) { var d = C().defOf(st); return { side: 0, wall: d.wall, tower: d.tower, altar: d.altar, townLv: st.town.main }; }
  function createBattle(st, withHero, seed) {
    var f = C().fac(st), E = C().eff(st), list = defenders(st, withHero), nx = st.siege.next;
    var b = B().create({
      seed: seed || (st.seed + st.day * 173 + st.rev),
      siege: siegeOpts(st),
      attacker: { name: withHero ? st.hero.name : (st.town.name || '領地') + '守軍', hero: withHero ? C().heroForBattle(st) : null,
        stacks: list.map(function (x, i) { return { def: C().unitById(st, x.u), n: x.n, traitVs: f.trait && f.trait.vsTag, src: i, poisonMult: C().poisonMult(st), morale: withHero ? E.morale : 0, spdBonus: (withHero ? E.speed : 0) + ((f.trait && f.trait.speed) || 0) }; }) },
      defender: { name: '裂隙怪潮', stacks: nx.stacks.map(function (s) { return { def: C().neutralById(s.id), n: s.n }; }) },
      fleeBase: 0.5 + (withHero ? E.flee : 0)
    });
    return { b: b, map: list };
  }

  /* ---------- 英雄在城裡：玩家親自守城 ---------- */
  function startSiege(st) {
    ensure(st);
    if (!st.pendingSiege) return { ok: false, err: '現在沒有怪潮來襲' };
    if (st.battle) return { ok: false, err: '已經在戰鬥中' };
    var cb = createBattle(st, true);
    if (!cb.map.length) {
      // 城裡一兵一卒都沒有：只有箭塔與城門，交給電腦打完
      st.pendingSiege = false; return { ok: true, auto: true, events: resolveAuto(st, cb, true) };
    }
    st.battle = cb.b;
    st.battleCtx = { kind: 'siege', day: st.day, map: cb.map, enc: { label: '裂隙怪潮', stacks: st.siege.next.stacks } };
    st.rev++;
    return { ok: true };
  }
  /* 戰鬥結算時，依 map 把損失分回英雄部隊與駐軍（先扣駐軍，再扣英雄部隊） */
  function applyLosses(st, ctx, res) {
    var lossOf = {}; res.lost.forEach(function (l) { lossOf[l.src] = l.lost; });
    ctx.map.forEach(function (x, i) {
      var lost = lossOf[i] || 0;
      var parts = x.parts.slice().sort(function (a, b) { return a.from === b.from ? 0 : a.from === 'garrison' ? -1 : 1; });
      parts.forEach(function (p) { var arr = p.from === 'army' ? st.army : st.garrison; if (!arr[p.i]) return; var k = Math.min(lost, arr[p.i].n); arr[p.i].n -= k; lost -= k; });
    });
    st.army = st.army.filter(function (s) { return s.n > 0; });
    st.garrison = st.garrison.filter(function (s) { return s.n > 0; });
  }
  /* 城有沒有守住：守方贏、或拖到時間到（怪潮退走）都算守住 */
  function held(b) { return b.over && (b.over.winner === 0 || b.over.reason === 'timeout'); }
  function afterSiege(st, b, res, ev) {
    st.pendingSiege = false;
    var ok = held(b);
    if (res.fled) ok = false;
    finishWave(st, ok, b, ev);
  }
  /* ---------- 英雄不在：駐軍自動守城 ---------- */
  function autoDefend(st) {
    var cb = createBattle(st, false);
    return resolveAuto(st, cb, false);
  }
  function resolveAuto(st, cb, heroHome) {
    var ev = [], b = cb.b;
    B().auto(b, 8000);
    var sum = B().summary(b);
    applyLosses(st, { map: cb.map }, { lost: sum.sides[0].map(function (x) { return { src: x.src, lost: x.lost }; }) });
    var ok = held(b), lost = sum.sides[0].filter(function (x) { return x.lost > 0; }).map(function (x) { return x.name + ' ' + x.lost; });
    var head = heroHome ? '城裡沒有部隊，只靠城防迎戰怪潮' : '英雄不在，' + (cb.map.length ? '駐軍' : '沒有駐軍，只靠城防') + '迎戰裂隙怪潮';
    ev.push({ lvl: 'narrate', type: 'siege.auto', text: head + '：' + (ok ? '守住了' : '城被攻破') + (lost.length ? '；駐軍損失 ' + lost.join('、') : '') });
    if (ok) {
      var gold = Math.round(Math.sqrt(sum.killedHP[0]) * 6 / 10) * 10; st.res.gold += gold;
      if (gold) ev.push({ lvl: 'digest', type: 'siege.loot', text: '清掃戰場：金幣 +' + gold });
    }
    st.lastSiege = { day: st.day, auto: true, held: ok, log: b.log.slice(-40) };
    finishWave(st, ok, b, ev);
    ev.forEach(function (e) { C().addLog(st, e); });
    return ev;
  }
  function rint(st, salt, lo, hi) { var x = (st.seed * 2654435761 + st.day * 7919 + salt * 104729) >>> 0; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; return lo + ((x >>> 0) % (hi - lo + 1)); }
  /* 城破：世界書規則 29 原文——主城降 1～3 級、資源被奪 50～70%（駐軍此時已全滅） */
  function fall(st, ev) {
    var down = rint(st, 1, 1, 3), before = st.town.main;
    st.town.main = Math.max(1, st.town.main - down);
    var pct = rint(st, 2, 50, 70), took = [];
    C().RES.forEach(function (k) { var t = Math.floor(st.res[k] * pct / 100); st.res[k] -= t; if (t) took.push(C().resName(st, k) + ' ' + t); });
    st.garrison = [];
    ev.push({ lvl: 'narrate', type: 'siege.fall', text: '城破：怪潮衝進城裡肆虐後退回裂隙。主城從 Lv' + before + ' 降到 Lv' + st.town.main + '，資源被奪走 ' + pct + '%（' + took.join('、') + '）' });
    return { down: before - st.town.main, pct: pct };
  }
  function finishWave(st, ok, b, ev) {
    var nx = st.siege.next, rec = { k: nx.k, week: nx.week, held: ok };
    if (!ok) rec.fall = fall(st, ev);
    else ev.push({ lvl: 'narrate', type: 'siege.held', text: '第' + nx.week + '週的裂隙怪潮被擊退' });
    st.siege.history.push(rec); st.siege.n++;
    st.siege.next = schedule(st, nx.k + 1);
    st.rev++;
  }

  /* ---------- 留駐軍：英雄在城裡才能調動 ---------- */
  function moveTroops(st, from, idx, n) {
    ensure(st);
    if (!C().atHome(st)) return { ok: false, err: '英雄要在領地才能調動駐軍' };
    if (st.battle) return { ok: false, err: '戰鬥中不能調動' };
    var src = from === 'army' ? st.army : st.garrison, dst = from === 'army' ? st.garrison : st.army, s = src[idx];
    if (!s) return { ok: false, err: '沒有這隊' };
    n = Math.floor(n == null ? s.n : n); if (!(n > 0) || n > s.n) return { ok: false, err: '數量不正確' };
    var j = -1; for (var i = 0; i < dst.length; i++) if (dst[i].u === s.u) j = i;
    if (j < 0 && dst.length >= R().maxStacks) return { ok: false, err: (from === 'army' ? '駐軍' : '英雄部隊') + '已滿 7 隊' };
    if (j < 0) dst.push({ u: s.u, n: n }); else dst[j].n += n;
    s.n -= n; if (s.n <= 0) src.splice(idx, 1);
    st.rev++;
    return { ok: true };
  }

  G.ARK = G.ARK || {};
  G.ARK.siege = {
    ensure: ensure, schedule: schedule, waveOf: waveOf, WAVE: WAVE, waveText: waveText, daysLeft: daysLeft, dayHook: dayHook,
    defenders: defenders, createBattle: createBattle, startSiege: startSiege, applyLosses: applyLosses, afterSiege: afterSiege,
    autoDefend: autoDefend, fall: fall, moveTroops: moveTroops, MAX_FIELD: MAX_FIELD
  };
  if (typeof module !== 'undefined') module.exports = G.ARK.siege;
})(typeof window !== 'undefined' ? window : global);
