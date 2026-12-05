/* 阿爾坎瑟斯 V2.0 — 大地圖、據點、商店、裝備、消耗品（M3）
 * 掛在 ARK.world；core 在週結算、戰鬥結算、開新局時呼叫這裡的 weekly / afterBattle / initMap。
 */
(function (G) {
  'use strict';
  function C() { return G.ARK.core; }
  function D() { return C().data(); }
  function M() { return D().map; }
  function node(id) { var l = M().nodes; for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function ns(st, id) { return st.map.nodes[id]; }
  function week(st) { return C().dateOf(st.day).week; }
  function rng(st, salt) { var x = (st.seed * 2654435761 + st.day * 40503 + (salt || 0) * 97 + st.rev) >>> 0; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }

  /* ---------- 初始化 ---------- */
  function initMap(st) {
    var m = { at: M().start, visited: [M().start], nodes: {}, epicDrops: 0, shop: {} };
    M().nodes.forEach(function (n) {
      m.nodes[n.id] = { owned: false, cleared: false, guard: n.guard ? JSON.parse(JSON.stringify(n.guard)) : null, respawnWeek: 0, firstClear: false };
      if (n.type === 'outpost') m.nodes[n.id].guard = null;
    });
    st.map = m;
    rotateShops(st);
    return m;
  }
  function ensure(st) { C().useMap(st); if (!st.map && M()) initMap(st); if (st.map && M()) M().nodes.forEach(function (n) { if (!st.map.nodes[n.id]) st.map.nodes[n.id] = { owned: false, cleared: false, guard: n.guard && n.type !== 'outpost' ? JSON.parse(JSON.stringify(n.guard)) : null, respawnWeek: 0, firstClear: false }; }); if (G.ARK.diplo && st.hero) G.ARK.diplo.ensure(st); if (!st.hero.equip) { st.hero.equip = {}; st.hero.bag = []; st.hero.cons = {}; } }

  /* ---------- 路徑 ---------- */
  function legDays(st, d) { return Math.max(1, d - C().eff(st).travelMinus); }
  function visible(st, id) { var n = node(id); return !n || !n.hidden || !st || !!(st.endgame && st.endgame.open); }
  function adj(id, st) {
    var o = [];
    M().edges.forEach(function (e) { if (e[0] === id) o.push({ to: e[1], d: e[2] }); else if (e[1] === id) o.push({ to: e[0], d: e[2] }); });
    return st ? o.filter(function (x) { return visible(st, x.to); }) : o;
  }
  function path(st, from, to) {
    var dist = {}, prev = {}, q = [from]; dist[from] = 0;
    M().nodes.forEach(function (n) { if (n.id !== from) dist[n.id] = Infinity; });
    var done = {};
    while (true) {
      var u = null; for (var k in dist) if (!done[k] && dist[k] < Infinity && (u === null || dist[k] < dist[u])) u = k;
      if (u === null) break; done[u] = true; if (u === to) break;
      adj(u, st).forEach(function (e) { var nd = dist[u] + legDays(st, e.d); if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; } });
    }
    if (dist[to] === Infinity) return null;
    var p = [to]; while (p[0] !== from) p.unshift(prev[p[0]]);
    return { nodes: p, days: dist[to] };
  }
  function guarded(st, id) { var s = ns(st, id), n = node(id); return !!(n.guard && s && s.guard && s.guard.length && !s.owned && !s.cleared); }

  /* ---------- 行軍：一天一天走，遇到有守軍的據點就停下 ---------- */
  function travel(st, to) {
    ensure(st);
    if (st.battle) return { ok: false, err: '戰鬥中不能移動' };
    if (st.map.at === to) return { ok: false, err: '已經在這裡' };
    if (!st.army.length) return { ok: false, err: '沒有部隊不能出城（先招募）' };
    var p = path(st, st.map.at, to); if (!p) return { ok: false, err: '到不了' };
    var ev = [], days = 0, stop = to;
    for (var i = 1; i < p.nodes.length; i++) {
      var from = p.nodes[i - 1], nx = p.nodes[i], e = adj(from, st).filter(function (x) { return x.to === nx; })[0], d = legDays(st, e.d);
      for (var k = 0; k < d; k++) { ev = ev.concat(C().endDay(st)); days++; if (st.gameOver) break; }
      st.map.at = nx; if (st.map.visited.indexOf(nx) < 0) st.map.visited.push(nx);
      if (guarded(st, nx) && nx !== to) { stop = nx; break; }
    }
    st.rev++;
    C().addLog(st, { lvl: 'digest', type: 'travel', text: '行軍 ' + days + ' 日，抵達' + node(stop).name });
    return { ok: true, days: days, at: stop, blocked: stop !== to, events: ev };
  }

  /* ---------- 據點戰鬥 ---------- */
  function encounterOf(st, id) {
    var s = ns(st, id); return { level: 'node', label: node(id).name, stacks: s.guard.map(function (g) { return { id: g.id, n: g.n }; }) };
  }
  function fightNode(st) {
    var id = st.map.at;
    if (node(id).type === 'rift' && G.ARK.endgame) return G.ARK.endgame.fightBoss(st);
    if (!guarded(st, id)) return { ok: false, err: '這裡沒有敵人' };
    if (G.ARK.diplo) { var ca = G.ARK.diplo.canAttack(st, node(id)); if (!ca.ok) return ca; }
    C().startBattle(st, encounterOf(st, id), { kind: 'node', node: id, enemyName: node(id).name + '的守軍' });
    return { ok: true };
  }
  function lootItem(st, rank) {
    var owned = allItems(st);
    var pool = Object.keys(D().items).map(function (k) { return D().items[k]; }).filter(function (it) { return it.rank === rank && it.slot && owned.indexOf(it.id) < 0; });
    if (!pool.length) return null;
    var it = pool[Math.floor(rng(st, 7) * pool.length)];
    st.hero.bag.push(it.id); return it;
  }
  function allItems(st) {
    var o = st.hero.bag.slice(); C().EQ_SLOTS.forEach(function (k) { if (st.hero.equip[k]) o.push(st.hero.equip[k]); }); return o;
  }
  function afterBattle(st, ctx, res, ev) {
    if (!st.map) return;
    if (res.fled || res.gameOver) { st.map.at = M().start; return; }
    if (ctx && ctx.kind === 'node' && node(ctx.node).type === 'rift') { if (G.ARK.endgame) G.ARK.endgame.afterBoss(st, res, ev); return; }
    if (ctx && ctx.kind === 'node' && node(ctx.node).type === 'outpost') { if (G.ARK.diplo) G.ARK.diplo.afterOutpost(st, node(ctx.node), res, ev); return; }
    if (!ctx || ctx.kind !== 'node' || !res.win) return;
    var n = node(ctx.node), s = ns(st, ctx.node), first = !s.firstClear;
    s.firstClear = true;
    var gain = n.type === 'ruin' ? 5 : first ? 2 : 1; st.rep = (st.rep || 0) + gain;
    if (n.type === 'mine') {
      s.owned = true;
      var inc = D().map.mineIncome[n.res];
      ev.push({ lvl: 'narrate', type: 'mine.take', text: '佔領「' + n.name + '」：每週 ' + C().resName(st, n.res) + ' +' + inc });
    } else if (n.type === 'den') {
      s.cleared = true; s.respawnWeek = week(st) + 1;
      var it = null, r = rng(st, 3);
      if (first && st.map.epicDrops < 6 && r < 0.3) { it = lootItem(st, '史詩'); if (it) st.map.epicDrops++; }
      else if (r < 0.55) it = lootItem(st, '稀有');
      if (!it && first && rng(st, 9) < 0.35) { st.hero.cons.s_escape = (st.hero.cons.s_escape || 0) + 1; ev.push({ lvl: 'digest', type: 'loot', text: '在巢穴裡找到「戰場逃脫符」' }); }
      ev.push({ lvl: 'narrate', type: 'den.clear', text: '清空「' + n.name + '」' + (it ? '，找到' + it.rank + '裝備「' + it.name + '」' : '') + '。下週會有新的敵人聚集' });
    } else if (n.type === 'ruin') {
      s.cleared = true;
      var got = [];
      (n.reward.items || []).forEach(function (id) { st.hero.bag.push(id); got.push(D().items[id].name); });
      for (var i = 0; i < (n.reward.epicRoll || 0); i++) { var e = lootItem(st, '史詩'); if (e) { st.map.epicDrops++; got.push(e.name); } }
      if (n.reward.gold) { st.res.gold += n.reward.gold; got.push('金幣 ' + n.reward.gold); }
      ev.push({ lvl: 'narrate', type: 'ruin.clear', text: '探索「' + n.name + '」：取得 ' + got.join('、') });
    }
  }

  /* ---------- 週結算：巢穴重生、商店換貨 ---------- */
  function weekly(st) {
    if (!st.map) return [];
    var ev = [], w = week(st), g = M().denGrowth;
    M().nodes.forEach(function (n) {
      var s = ns(st, n.id);
      if (n.type === 'den' && s.cleared && w >= s.respawnWeek) {
        var k = 1 + g * Math.max(0, w - n.week);
        s.guard = n.guard.map(function (x) { return { id: x.id, n: Math.max(1, Math.round(x.n * k)) }; });
        s.cleared = false;
        ev.push({ lvl: 'digest', type: 'den.respawn', text: '「' + n.name + '」又聚集了敵人' });
      }
    });
    rotateShops(st);
    return ev;
  }
  function rotateShops(st) {
    var sh = D().itemData.shops, rares = Object.keys(D().items).map(function (k) { return D().items[k]; }).filter(function (i) { return i.rank === '稀有' && i.slot; });
    ['port', 'capital'].forEach(function (id, j) {
      var n = (sh[id] && sh[id].rareRotate) || 0, pick = [], pool = rares.slice();
      for (var i = 0; i < n && pool.length; i++) { var x = Math.floor(rng(st, 11 + j * 5 + i) * pool.length); pick.push(pool.splice(x, 1)[0].id); }
      st.map.shop[id] = pick;
    });
  }

  /* ---------- 商店 ---------- */
  function shopAt(st) {
    var id = st.map.at, sh = D().itemData.shops[id]; if (!sh) return null;
    return { id: id, items: (sh.items || []).concat(st.map.shop[id] || []), consumables: sh.consumables || [], buyRare: sh.buyRare || 0 };
  }
  function buy(st, id) {
    var sh = shopAt(st); if (!sh) return { ok: false, err: '這裡沒有商店' };
    var it = D().items[id]; if (!it) return { ok: false, err: '沒有這個商品' };
    var isCons = !it.slot;
    if ((isCons ? sh.consumables : sh.items).indexOf(id) < 0) return { ok: false, err: '這裡不賣' };
    if (st.res.gold < it.price) return { ok: false, err: '金幣不足' };
    if (!isCons && allItems(st).indexOf(id) >= 0) return { ok: false, err: '已經有一件了' };
    st.res.gold -= it.price;
    if (isCons) st.hero.cons[id] = (st.hero.cons[id] || 0) + 1; else st.hero.bag.push(id);
    st.rev++; C().addLog(st, { lvl: 'silent', type: 'buy', text: '買下「' + it.name + '」（金幣 ' + it.price + '）' });
    return { ok: true, item: it };
  }
  function sellPrice(it) { return Math.floor((it.price || ({ '史詩': 6000, '傳說': 15000 }[it.rank] || 1000)) / 2); }
  function sell(st, id) {
    if (!shopAt(st)) return { ok: false, err: '這裡沒有商店' };
    var i = st.hero.bag.indexOf(id); if (i < 0) return { ok: false, err: '背包裡沒有' };
    var it = D().items[id]; if (it.rank === '傳說') return { ok: false, err: '傳說裝備不能賣' };
    st.hero.bag.splice(i, 1); var p = sellPrice(it); st.res.gold += p; st.rev++;
    C().addLog(st, { lvl: 'silent', type: 'sell', text: '賣出「' + it.name + '」（金幣 ' + p + '）' });
    return { ok: true, gold: p };
  }
  function buyRare(st, n) {
    var sh = shopAt(st); if (!sh || !sh.buyRare) return { ok: false, err: '這裡買不到稀有資源' };
    n = Math.floor(n); if (!(n > 0)) return { ok: false, err: '數量不正確' };
    var cost = n * sh.buyRare; if (cost > st.res.gold) return { ok: false, err: '金幣不足（需要 ' + cost + '）' };
    st.res.gold -= cost; st.res.rare += n; st.rev++;
    C().addLog(st, { lvl: 'silent', type: 'buyRare', text: '在三界埠買 ' + C().resName(st, 'rare') + ' ' + n + '（金幣 ' + cost + '）' });
    return { ok: true, cost: cost };
  }

  /* ---------- 裝備 ---------- */
  function slotsFor(it) { return it.slot === 'acc' ? ['acc1', 'acc2'] : [it.slot]; }
  function equip(st, id) {
    var i = st.hero.bag.indexOf(id); if (i < 0) return { ok: false, err: '背包裡沒有' };
    var it = D().items[id], ss = slotsFor(it), slot = ss.filter(function (k) { return !st.hero.equip[k]; })[0] || ss[0];
    var old = st.hero.equip[slot];
    st.hero.bag.splice(i, 1); st.hero.equip[slot] = id; if (old) st.hero.bag.push(old);
    st.hero.mana = Math.min(st.hero.mana, C().maxManaOf(st)); st.rev++;
    return { ok: true, slot: slot, replaced: old };
  }
  function unequip(st, slot) {
    var id = st.hero.equip[slot]; if (!id) return { ok: false, err: '這格是空的' };
    delete st.hero.equip[slot]; st.hero.bag.push(id); st.hero.mana = Math.min(st.hero.mana, C().maxManaOf(st)); st.rev++;
    return { ok: true };
  }

  /* ---------- 消耗品 ---------- */
  function useItem(st, id, arg) {
    var c = st.hero.cons; if (!(c[id] > 0)) return { ok: false, err: '沒有這個道具' };
    if (id === 's_escape') {
      if (!st.battle || st.battle.over) return { ok: false, err: '只能在戰鬥中使用' };
      if (st.battleCtx && st.battleCtx.charm) return { ok: false, err: '這場已經用過了' };
      st.battle.fleeBase += 0.4; st.battleCtx.charm = true;
    } else {
      if (st.battle) return { ok: false, err: '戰鬥中不能使用' };
      if (id === 's_return') { st.map.at = M().start; st.hero.mana = C().maxManaOf(st); }
      else if (id === 's_teleport') {
        if (!arg || st.map.visited.indexOf(arg) < 0) return { ok: false, err: '只能傳送到去過的地方' };
        if (arg === st.map.at) return { ok: false, err: '已經在這裡' };
        st.map.at = arg;
      } else return { ok: false, err: '未知道具' };
    }
    c[id]--; if (!c[id]) delete c[id]; st.rev++;
    C().addLog(st, { lvl: 'digest', type: 'use', text: '使用「' + D().items[id].name + '」' });
    return { ok: true };
  }

  G.ARK = G.ARK || {};
  G.ARK.world = {
    initMap: initMap, ensure: ensure, node: node, path: path, guarded: guarded, travel: travel, fightNode: fightNode, encounterOf: encounterOf,
    afterBattle: afterBattle, weekly: weekly, shopAt: shopAt, buy: buy, sell: sell, sellPrice: sellPrice, buyRare: buyRare,
    equip: equip, unequip: unequip, useItem: useItem, allItems: allItems, legDays: legDays, adj: adj, visible: visible
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = G.ARK.world;
})(typeof window !== 'undefined' ? window : globalThis);
