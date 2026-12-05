/* 阿爾坎瑟斯 V2.0 — 六角格戰棋引擎（M2）
 * 純資料＋純函式；戰鬥狀態可整包 JSON 存檔、讀檔續打。
 * 戰場 11 欄 × 9 列，尖頂六角格，奇數列往右錯半格（odd-r）。進攻方在第 0 欄，防守方在第 10 欄。
 * 規則來源：總規格 v0.3 第 5、6 節；撤退照世界書規則 42。
 */
(function (G) {
  'use strict';
  var COLS = 11, ROWS = 9;

  /* ---------- 亂數（可存檔） ---------- */
  function rnd(b) {
    var t = (b.rng = (b.rng + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function rint(b, lo, hi) { return lo + Math.floor(rnd(b) * (hi - lo + 1)); }

  /* ---------- 六角格 ---------- */
  function key(c, r) { return c + ',' + r; }
  function inside(c, r) { return c >= 0 && c < COLS && r >= 0 && r < ROWS; }
  function toCube(c, r) { var x = c - (r - (r & 1)) / 2, z = r; return [x, -x - z, z]; }
  function dist(a, b) {
    var p = toCube(a.c, a.r), q = toCube(b.c, b.r);
    return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2]));
  }
  var DIR_EVEN = [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]];
  var DIR_ODD = [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]];
  function neighbors(c, r) {
    var d = (r & 1) ? DIR_ODD : DIR_EVEN, o = [];
    for (var i = 0; i < 6; i++) { var nc = c + d[i][0], nr = r + d[i][1]; if (inside(nc, nr)) o.push({ c: nc, r: nr }); }
    return o;
  }

  /* ---------- 建立戰鬥 ---------- */
  var DEPLOY_ROWS = [4, 2, 6, 0, 8, 1, 7, 3, 5];
  function snap(def, extraVs) {
    var vs = {};
    function add(o) { if (o) for (var k in o) vs[k] = (vs[k] || 0) + o[k]; }
    add(def.abil && def.abil.vsTag); add(extraVs);
    return { uid: def.id, img: def.img || '', name: def.name, tier: def.tier, up: !!def.up, atk: def.atk, def: def.def, dmg: def.dmg.slice(), hp: def.hp, spd: def.spd, tags: (def.tags || []).slice(), abil: JSON.parse(JSON.stringify(def.abil || {})), vs: vs };
  }
  /* side: { name, stacks:[{def(兵種資料), n, traitVs}], hero:{atk,def,pow,know,mana,spells:[spell物件...]}|null } */
  function create(o) {
    var b = {
      schema: 'ark.battle.v1', rng: (o.seed >>> 0) || 1, round: 1, units: [], obstacles: [], log: [],
      heroes: [null, null], cast: [false, false], fleeFails: 0, fleeBase: o.fleeBase == null ? 0.5 : o.fleeBase,
      queue: [], waitQ: [], active: null, over: null, terrain: o.terrain || 'plain', names: [o.attacker.name || '我方', o.defender.name || '敵方']
    };
    [o.attacker, o.defender].forEach(function (side, s) {
      var rows = DEPLOY_ROWS.slice(0, side.stacks.length).sort(function (a, b) { return a - b; });
      side.stacks.forEach(function (st, i) {
        var u = snap(st.def, st.traitVs);
        u.id = 's' + s + '_' + i; u.side = s; u.n = st.n; u.n0 = st.n; u.top = u.hp;
        u.pos = { c: s === 0 ? 0 : COLS - 1, r: rows[i] };
        u.spd += st.spdBonus || 0;
        u.shots = u.abil.shots || 0; u.psnMult = st.poisonMult || 0; u.psn = 0; u.psnLeft = 0; u.retal = 0; u.defending = false; u.waited = false; u.resUsed = false; u.morale = u.tags.indexOf('construct') >= 0 ? 0 : (st.morale || 0);
        u.src = st.src == null ? i : st.src;
        b.units.push(u);
      });
      if (side.hero) b.heroes[s] = JSON.parse(JSON.stringify(side.hero));
    });
    if (o.siege) setupSiege(b, o.siege);
    var nObs = o.siege ? 0 : o.obstacles == null ? rint(b, 0, 4) : o.obstacles;
    var tries = 0;
    while (b.obstacles.length < nObs && tries++ < 50) {
      var c = rint(b, 2, COLS - 3), r = rint(b, 0, ROWS - 1), k = key(c, r);
      if (b.obstacles.indexOf(k) < 0) b.obstacles.push(k);
    }
    log(b, '戰鬥開始');
    startRound(b);
    return b;
  }

  /* ---------- 攻城戰（M14-2） ----------
   * siege: { side:守方(0), wall:0~3, tower:0~3, altar:0~3, townLv }
   * 城牆在守方前方第 2 欄（守方在第 0 欄時），第 4 列是城門。城門是可以被打的建築單位；
   * 箭塔立在城牆上，打不到，每回合開始自動射擊。守方部隊全滅「而且」城門被破（或沒有城牆）才算城破。 */
  var SIEGE = { gateHp: [0, 220, 500, 1000], gateDef: [0, 6, 12, 18], cover: [0, 0, 0.25, 0.5], towerRows: [1, 7, 3], altar: 0.08 };
  function setupSiege(b, sg) {
    var s = sg.side || 0, wc = s === 0 ? 2 : COLS - 3, L = Math.max(1, sg.townLv || 1);
    b.siege = { side: s, wall: sg.wall || 0, tower: sg.tower || 0, altar: sg.altar || 0, wallC: wc, townLv: L, gate: null };
    if (!b.siege.wall) return;
    var towerRows = SIEGE.towerRows.slice(0, b.siege.tower);
    for (var r = 0; r < ROWS; r++) {
      if (r === 4) continue;
      if (towerRows.indexOf(r) >= 0) continue;
      b.obstacles.push(key(wc, r));
    }
    var g = { id: 'gate', uid: 'gate', img: '', name: '城門', tier: 0, up: false, atk: 0, def: SIEGE.gateDef[b.siege.wall], dmg: [0, 0], hp: SIEGE.gateHp[b.siege.wall], spd: 0, tags: ['construct', 'structure'], abil: {}, vs: {},
      side: s, n: 1, n0: 1, top: SIEGE.gateHp[b.siege.wall], pos: { c: wc, r: 4 }, shots: 0, retal: 0, structure: 'gate', src: -1, morale: 0, psn: 0, psnLeft: 0 };
    b.units.push(g); b.siege.gate = 'gate';
    towerRows.forEach(function (r, i) {
      // 每座箭塔：傷害隨主城等級成長
      b.units.push({ id: 'tower' + i, uid: 'tower', img: '', name: '箭塔', tier: 0, up: false, atk: 6 + L, def: 0, dmg: [4 + 2 * L, 6 + 3 * L], hp: 1, spd: 0, tags: ['construct', 'structure'], abil: { shots: 99 }, vs: {},
        side: s, n: 1, n0: 1, top: 1, pos: { c: wc, r: r }, shots: 99, retal: 0, structure: 'tower', src: -1, morale: 0, psn: 0, psnLeft: 0 });
    });
  }
  function gateOf(b) { return b.siege && b.siege.gate ? unit(b, b.siege.gate) : null; }
  function towersFire(b) {
    if (!b.siege) return;
    b.units.forEach(function (t) {
      if (t.structure !== 'tower' || b.over) return;
      var foes = alive(b, 1 - t.side); if (!foes.length) return;
      var best = null; foes.forEach(function (e) { var sc = killScore(b, t, e, {}); if (!best || sc > best.sc) best = { sc: sc, e: e }; });
      var e = best.e, d = calcDamage(b, t, e, {}), k = applyDamage(b, e, d);
      log(b, '箭塔射擊 ' + e.name + '：傷害 ' + d + '，擊殺 ' + k + (e.n ? '' : '（全滅）'));
    });
  }

  function log(b, t) { b.log.push('[' + b.round + '] ' + t); if (b.log.length > 200) b.log.shift(); }
  /* 建築（城門、箭塔）不算存活部隊：法術、出手順序、電腦評估都不會把它們當成一般單位 */
  function alive(b, side) { return b.units.filter(function (u) { return u.n > 0 && !u.structure && (side == null || u.side === side); }); }
  function unit(b, id) { for (var i = 0; i < b.units.length; i++) if (b.units[i].id === id) return b.units[i]; return null; }
  function at(b, c, r) { for (var i = 0; i < b.units.length; i++) { var u = b.units[i]; if (u.n > 0 && u.pos.c === c && u.pos.r === r) return u; } return null; }
  function blocked(b, c, r, self) { if (b.obstacles.indexOf(key(c, r)) >= 0) return true; var u = at(b, c, r); return !!u && u !== self; }

  /* ---------- 回合順序 ---------- */
  function retalOf(u) { return u.abil.retal === 'inf' ? 99 : u.abil.retal === 2 ? 2 : 1; }
  function startRound(b) {
    b.cast = [false, false];
    if (b.round > 1) b.units.forEach(function (u) {
      if (u.n <= 0 || !u.psnLeft) return;
      var k = applyDamage(b, u, u.psn); u.psnLeft--;
      log(b, u.name + ' 毒發：傷害 ' + u.psn + '，擊殺 ' + k + (u.n ? '' : '（全滅）'));
      if (!u.psnLeft) u.psn = 0;
    });
    towersFire(b);
    /* 工程師：每回合開始修理一隊受損最重的我方機械部隊（可讓損毀的重新站起） */
    if (b.round > 1) b.units.forEach(function (u) {
      if (u.n <= 0 || !u.abil.repair) return;
      var best = null, bl = 0;
      alive(b, u.side).forEach(function (x) { if (x.tags.indexOf('construct') < 0) return; var l = x.n0 * x.hp - ((x.n - 1) * x.hp + x.top); if (l > bl) { bl = l; best = x; } });
      if (!best) return;
      var amt = Math.min(bl, u.abil.repair * u.n), back = revive(best, amt);
      log(b, u.name + ' 修理 ' + best.name + '：回復 ' + amt + ' 生命' + (back ? '，' + back + ' 具重新站起' : ''));
    });
    b.units.forEach(function (u) { if (u.n > 0) { u.retal = u.structure ? 0 : retalOf(u); u.waited = false; u.acted = false; } });
    b.queue = alive(b).sort(function (x, y) { return y.spd - x.spd || x.side - y.side || (x.id < y.id ? -1 : 1); }).map(function (u) { return u.id; });
    b.waitQ = [];
    next(b);
  }
  function next(b) {
    if (b.over) return;
    if (checkEnd(b)) return;
    while (true) {
      var id = b.queue.length ? b.queue.shift() : b.waitQ.length ? b.waitQ.shift() : null;
      if (id === null) { b.round++; return startRound(b); }
      var u = unit(b, id);
      if (u && u.n > 0 && !u.acted) {
        u.defending = false; b.active = u.id;
        // 士氣（v1 天堂全 0）：低士氣有機率停一回合
        if (u.stun) { u.stun = false; u.rooted = false; log(b, u.name + ' 被恐懼震懾，無法行動'); u.acted = true; continue; }
        if (u.morale < 0 && rnd(b) < -u.morale * 0.04) { log(b, u.name + ' 士氣低落，愣在原地'); u.acted = true; continue; }
        return;
      }
    }
  }
  function endTurn(b, u, extra) {
    u.acted = true; if (u.rooted && !extra) { u.rooted = false; }
    if (!extra && u.morale > 0 && u.n > 0 && rnd(b) < u.morale * 0.04 && !checkEnd(b)) { u.acted = false; log(b, u.name + ' 士氣高昂，再動一次'); return; }
    b.active = null; next(b);
  }
  function checkEnd(b) {
    if (b.over) return true;
    var g = gateOf(b), a = alive(b, 0).length + (g && g.n > 0 && g.side === 0 ? 1 : 0), d = alive(b, 1).length + (g && g.n > 0 && g.side === 1 ? 1 : 0);
    if (a && d) return false;
    b.over = { winner: a ? 0 : 1, reason: 'wipe' }; b.active = null;
    log(b, (a ? b.names[0] : b.names[1]) + ' 獲勝');
    return true;
  }

  /* ---------- 移動 ---------- */
  function reachable(b, u) {
    var out = {}, start = key(u.pos.c, u.pos.r);
    if (u.rooted) return out;
    if (u.abil.fly) {
      for (var c = 0; c < COLS; c++) for (var r = 0; r < ROWS; r++) {
        var d = dist(u.pos, { c: c, r: r });
        if (d > 0 && d <= u.spd && !blocked(b, c, r, u)) out[key(c, r)] = { c: c, r: r, cost: d };
      }
      return out;
    }
    var frontier = [{ c: u.pos.c, r: u.pos.r, cost: 0 }], seen = {}; seen[start] = 0;
    while (frontier.length) {
      var cur = frontier.shift();
      if (cur.cost >= u.spd) continue;
      neighbors(cur.c, cur.r).forEach(function (n) {
        var k = key(n.c, n.r);
        if (seen[k] !== undefined) return;
        var occ = at(b, n.c, n.r), ownGate = occ && occ.structure === 'gate' && occ.side === u.side;
        if (!ownGate && blocked(b, n.c, n.r, u)) return;
        seen[k] = cur.cost + 1;
        var spot = { c: n.c, r: n.r, cost: cur.cost + 1 };
        if (!ownGate) out[k] = spot; // 自己的城門可以穿過，但不能停在上面
        frontier.push(spot);
      });
    }
    return out;
  }
  function adjEnemy(b, u, pos) {
    pos = pos || u.pos;
    return neighbors(pos.c, pos.r).some(function (n) { var e = at(b, n.c, n.r); return e && e.side !== u.side; });
  }
  function canShoot(b, u) { return u.shots > 0 && !adjEnemy(b, u); }

  /* 可攻擊目標：{ targetId: [可站的格子…] }（近戰）；遠程則回傳 shoot 清單 */
  function options(b, u) {
    u = u || unit(b, b.active);
    var reach = reachable(b, u), melee = {}, shoot = [];
    var spots = [{ c: u.pos.c, r: u.pos.r, cost: 0 }];
    for (var k in reach) spots.push(reach[k]);
    var g = gateOf(b), targets = alive(b); if (g && g.n > 0) targets.push(g);
    targets.forEach(function (e) {
      if (e.side === u.side) return;
      var list = spots.filter(function (s) { return dist(s, e.pos) === 1; });
      if (list.length) melee[e.id] = list;
      if (canShoot(b, u) && !e.structure) shoot.push(e.id);
    });
    var heal = [];
    if (u.abil.heal) heal = alive(b, u.side).filter(function (a) { return a.id !== u.id && a.top < a.hp; }).map(function (a) { return a.id; });
    var res = [];
    if (u.abil.resurrect && !u.resUsed) res = alive(b, u.side).filter(function (a) { return a.n < a.n0 && a.id !== u.id; }).map(function (a) { return a.id; });
    return { reach: reach, melee: melee, shoot: shoot, heal: heal, res: res };
  }

  /* ---------- 傷害 ---------- */
  function heroOf(b, side) { return b.heroes[side]; }
  function calcDamage(b, a, d, o) {
    o = o || {};
    var n = a.n, lo = a.dmg[0], hi = a.dmg[1], base = 0;
    if (o.avg) base = n * (lo + hi) / 2;
    else if (n <= 10) for (var i = 0; i < n; i++) base += rint(b, lo, hi);
    else { var s = 0; for (var j = 0; j < 10; j++) s += rint(b, lo, hi); base = s / 10 * n; }
    var ha = heroOf(b, a.side), hd = heroOf(b, d.side);
    var A = Math.max(0, a.atk + (a.atkMod || 0) + (ha ? ha.atk : 0)), D = Math.max(0, d.def + (d.defMod || 0) + (hd ? hd.def : 0));
    if (d.defending) D = Math.ceil(D * (d.abil.defendX2 ? 1.4 : 1.2));
    var m = A >= D ? Math.min(3, 1 + 0.05 * (A - D)) : Math.max(0.3, 1 - 0.025 * (D - A));
    var bonus = 0; d.tags.forEach(function (t) { if (a.vs[t]) bonus += a.vs[t]; });
    m *= 1 + bonus;
    if (o.charge) m *= 1 + a.abil.charge * o.charge;
    if (o.ranged && o.far) m *= 0.5;
    if (o.meleeByShooter && !a.abil.noMeleePenalty) m *= 0.5;
    if (hd && hd.dmgTaken) m *= 1 - hd.dmgTaken;
    if (b.siege && d.side === b.siege.side && !d.structure) {
      if (b.siege.altar) m *= 1 - SIEGE.altar * b.siege.altar;           // 結界祭壇：守方部隊受傷減少
      if (o.ranged && b.siege.wall >= 2 && (b.siege.side === 0 ? d.pos.c < b.siege.wallC : d.pos.c > b.siege.wallC)) m *= 1 - SIEGE.cover[b.siege.wall]; // 躲在城牆後的遠程掩護
    }
    if (o.deathBlow) m *= 2;
    if (b.round === 1 && !o.retal && a.tags.indexOf('shadow') >= 0) m *= 1.25;
    if (a.tags.indexOf('orc') >= 0 && a.n * 2 < a.n0) m *= 1.3;
    if (a.tags.indexOf('swamp') >= 0 && d.psnLeft > 0) m *= 1.15;
    return Math.max(1, Math.round(base * m));
  }
  function applyDamage(b, d, dmg) {
    var total = (d.n - 1) * d.hp + d.top, before = d.n;
    total = Math.max(0, total - dmg);
    if (total === 0) { d.n = 0; d.top = 0; }
    else { d.n = Math.ceil(total / d.hp); d.top = total - (d.n - 1) * d.hp; }
    return before - d.n;
  }
  /* 中毒：之後兩回合開始時各受一次毒傷；沼澤、亡靈免疫；重複中毒取較大的毒傷並重算兩回合 */
  function poisonProof(t) { return t.tags.indexOf('swamp') >= 0 || t.tags.indexOf('undead') >= 0 || t.tags.indexOf('construct') >= 0; }
  function poisonUnit(b, t, amt) {
    amt = Math.round(amt); if (amt < 1 || t.n <= 0 || poisonProof(t)) return false;
    t.psn = Math.max(t.psn || 0, amt); t.psnLeft = 2;
    log(b, t.name + ' 中毒（之後兩回合各受 ' + t.psn + ' 毒傷）'); return true;
  }
  function strike(b, a, d, o) {
    o = o || {};
    if (a.abil.deathBlow && !o.avg && rnd(b) < a.abil.deathBlow) o = Object.assign({}, o, { deathBlow: true });
    var hpBefore = (d.n - 1) * d.hp + d.top;
    var dmg = calcDamage(b, a, d, o), killed = applyDamage(b, d, dmg);
    log(b, a.name + (o.ranged ? ' 射擊 ' : o.retal ? ' 反擊 ' : ' 攻擊 ') + d.name + (o.deathBlow ? '（致命一擊）' : '') + '：傷害 ' + dmg + '，擊殺 ' + killed + (d.n ? '' : '（全滅）'));
    if (a.abil.drain && a.n > 0 && d.tags.indexOf('living') >= 0) {
      var back = revive(a, Math.round(Math.min(dmg, hpBefore) * a.abil.drain));
      if (back > 0) log(b, a.name + ' 吸取生命，復活 ' + back + ' 名');
    }
    var fs = (d.abil.fireShield || 0) + (d.shield || 0);
    if (fs > 0 && !o.ranged && a.n > 0 && a.tags.indexOf('fireproof') < 0) {
      var back2 = Math.max(1, Math.round(dmg * fs)), kb = applyDamage(b, a, back2);
      log(b, d.name + ' 的烈焰護盾反噬 ' + a.name + '：傷害 ' + back2 + '，擊殺 ' + kb + (a.n ? '' : '（全滅）'));
    }
    if (a.abil.root && d.n > 0 && !o.retal && !o.splashed && !d.rooted && d.tags.indexOf('dwarf') < 0) { d.rooted = true; log(b, d.name + (a.tags.indexOf('swamp') >= 0 ? ' 被巨蟒纏住' : ' 被樹根纏住') + '，下次輪到時無法移動'); }
    if (a.abil.poison && d.n > 0 && !o.retal && !o.splashed) poisonUnit(b, d, dmg * a.abil.poison * (1 + (a.psnMult || 0)));
    if (a.abil.terror && d.n > 0 && !o.retal && !mindProof(d) && rnd(b) < a.abil.terror) { d.stun = true; log(b, d.name + ' 陷入恐懼，下次輪到時無法行動'); }
    if (a.abil.splash && !o.retal && !o.splashed) {
      neighbors(d.pos.c, d.pos.r).forEach(function (n) {
        var e = at(b, n.c, n.r); if (!e || e.side === a.side || e.n <= 0) return;
        var dd = calcDamage(b, a, e, Object.assign({}, o, { splashed: true })), kk = applyDamage(b, e, dd);
        log(b, a.name + ' 的死亡之雲波及 ' + e.name + '：傷害 ' + dd + '，擊殺 ' + kk);
      });
    }
    return { dmg: dmg, killed: killed };
  }

  /* ---------- 行動 ---------- */
  function err(m) { return { ok: false, err: m }; }
  function act(b, a) {
    if (b.over) return err('戰鬥已結束');
    if (a.type === 'cast') return cast(b, a);
    if (a.type === 'flee') { if (b.siege && unit(b, b.active) && unit(b, b.active).side === b.siege.side) return err('守城不能撤退'); return flee(b); }
    var u = unit(b, b.active); if (!u) return err('現在沒有可行動的部隊');
    var op = options(b, u);
    switch (a.type) {
      case 'move': {
        var dest = op.reach[key(a.to.c, a.to.r)]; if (!dest) return err('到不了那一格');
        u.pos = { c: dest.c, r: dest.r }; log(b, u.name + ' 移動'); endTurn(b, u); return { ok: true };
      }
      case 'attack': {
        var t = unit(b, a.target), spots = op.melee[a.target]; if (!t || !spots) return err('打不到這個目標');
        var from = a.from ? spots.filter(function (s) { return s.c === a.from.c && s.r === a.from.r; })[0] : null;
        if (!from) from = spots.slice().sort(function (x, y) { return x.cost - y.cost; })[0];
        var moved = from.cost || 0;
        u.pos = { c: from.c, r: from.r };
        var meleeShooter = u.abil.shots > 0;
        strike(b, u, t, { charge: u.abil.charge ? moved : 0, meleeByShooter: meleeShooter });
        if (t.n > 0 && t.retal > 0 && !u.abil.noRetal) { t.retal--; strike(b, t, u, { retal: true, meleeByShooter: t.abil.shots > 0 }); }
        endTurn(b, u); return { ok: true };
      }
      case 'shoot': {
        var s = unit(b, a.target); if (!s || op.shoot.indexOf(a.target) < 0) return err('不能射擊這個目標');
        var times = u.abil.doubleShot ? 2 : 1;
        for (var i = 0; i < times && s.n > 0 && u.shots > 0; i++) { u.shots--; strike(b, u, s, { ranged: true, far: dist(u.pos, s.pos) > 6 }); }
        endTurn(b, u); return { ok: true };
      }
      case 'heal': {
        var h = unit(b, a.target); if (!h || op.heal.indexOf(a.target) < 0) return err('不能治療這個目標');
        var amt = u.abil.heal * u.n, cap = h.hp - h.top, got = Math.min(amt, cap);
        h.top += got; log(b, u.name + ' 治療 ' + h.name + '：回復 ' + got); endTurn(b, u); return { ok: true };
      }
      case 'resurrect': {
        var rt = unit(b, a.target); if (!rt || op.res.indexOf(a.target) < 0) return err('不能復活這個目標');
        var back = revive(rt, u.abil.resurrect * u.n); u.resUsed = true;
        log(b, u.name + ' 復活 ' + rt.name + ' ' + back + ' 名'); endTurn(b, u); return { ok: true };
      }
      case 'defend': u.defending = true; log(b, u.name + ' 防禦'); endTurn(b, u); return { ok: true };
      case 'wait':
        if (u.waited) return err('這回合已經等待過');
        u.waited = true; b.waitQ.push(u.id);
        b.waitQ.sort(function (x, y) { return unit(b, x).spd - unit(b, y).spd; });
        log(b, u.name + ' 等待'); b.active = null; next(b); return { ok: true };
    }
    return err('未知行動');
  }
  function revive(t, hpAmt) {
    var total = (t.n - 1) * t.hp + t.top + hpAmt, max = t.n0 * t.hp, before = t.n;
    total = Math.min(total, max);
    t.n = Math.ceil(total / t.hp); t.top = total - (t.n - 1) * t.hp;
    return t.n - before;
  }

  /* ---------- 英雄施法（每回合一次，不佔部隊行動） ---------- */
  function spellTargets(b, side, sp) {
    if (sp.target === 'enemy') return alive(b, 1 - side).map(function (u) { return u.id; });
    if (sp.kind === 'shield') return alive(b, side).filter(function (u) { return !u.shield; }).map(function (u) { return u.id; });
    if (sp.kind === 'ward') return alive(b, side).filter(function (u) { return !u.warded; }).map(function (u) { return u.id; });
    if (sp.kind === 'rally') return alive(b, side).filter(function (u) { return !u.rallied; }).map(function (u) { return u.id; });
    if (sp.target === 'ally') return b.units.filter(function (u) { return u.side === side && u.n0 > 0 && (u.n < u.n0 || u.top < u.hp) && (!sp.onlyTag || u.tags.indexOf(sp.onlyTag) >= 0); }).map(function (u) { return u.id; });
    return ['all'];
  }
  function cast(b, a) {
    var u = unit(b, b.active); if (!u) return err('現在沒有可行動的部隊');
    var side = u.side, h = heroOf(b, side); if (!h) return err('沒有英雄');
    if (b.cast[side]) return err('這回合已經施過法');
    var sp = (h.spells || []).filter(function (s) { return s.id === a.spell; })[0]; if (!sp) return err('不會這個法術');
    if (h.mana < sp.cost) return err('法力不足');
    var amt = sp.base + sp.perPow * h.pow, t;
    if (sp.kind === 'damage') {
      t = unit(b, a.target); if (!t || t.side === side || t.n <= 0) return err('目標不正確');
      log(b, '英雄施放「' + sp.name + '」→ ' + spellHit(b, sp, t, amt));
      if (sp.poison && t._hit) poisonUnit(b, t, t._hit * sp.poison);
    } else if (sp.kind === 'haste') {
      b.hasted = b.hasted || [false, false]; if (b.hasted[side]) return err('這場戰鬥已經超載過了');
      var hv = Math.max(1, Math.min(4, Math.round(amt))); b.hasted[side] = true;
      alive(b, side).forEach(function (x) { x.spd += hv; });
      log(b, '英雄施放「' + sp.name + '」：全軍速度 +' + hv);
    } else if (sp.kind === 'root') {
      t = unit(b, a.target); if (!t || t.side === side || t.n <= 0) return err('目標不正確');
      if (t.tags.indexOf('dwarf') >= 0) log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：山岩意志，不受影響');
      else { t.rooted = true; log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：陷進泥沼，下次輪到時無法移動'); }
    } else if (sp.kind === 'area') {
      t = unit(b, a.target); if (!t || t.side === side || t.n <= 0) return err('目標不正確');
      var hits = [t].concat(neighbors(t.pos.c, t.pos.r).map(function (n) { return at(b, n.c, n.r); }).filter(function (e) { return e && e.side !== side && e.n > 0; }));
      var parts = hits.map(function (e) { return spellHit(b, sp, e, amt); });
      log(b, '英雄施放「' + sp.name + '」：' + parts.join('；'));
      if (sp.poison) hits.forEach(function (e) { if (e._hit) poisonUnit(b, e, e._hit * sp.poison); });
    } else if (sp.kind === 'blind') {
      t = unit(b, a.target); if (!t || t.side === side || t.n <= 0) return err('目標不正確');
      if (mindProof(t)) log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：不受影響');
      else { t.stun = true; log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：雙眼被黑霧蒙住，下次輪到時無法行動'); }
    } else if (sp.kind === 'rally') {
      t = unit(b, a.target); if (!t || t.side !== side || t.n <= 0 || t.rallied) return err('目標不正確');
      var rv = Math.round(amt); t.rallied = rv; t.atkMod = (t.atkMod || 0) + rv;
      log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：攻擊 +' + rv);
    } else if (sp.kind === 'ward') {
      t = unit(b, a.target); if (!t || t.side !== side || t.n <= 0 || t.warded) return err('目標不正確');
      var wv = Math.round(amt); t.warded = wv; t.defMod = (t.defMod || 0) + wv;
      log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：防禦 +' + wv);
    } else if (sp.kind === 'shield') {
      t = unit(b, a.target); if (!t || t.side !== side || t.n <= 0) return err('目標不正確');
      t.shield = Math.max(t.shield || 0, sp.base);
      log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：獲得烈焰護盾');
    } else if (sp.kind === 'heal') {
      alive(b, side).forEach(function (x) { x.top = Math.min(x.hp, x.top + amt); });
      log(b, '英雄施放「' + sp.name + '」：全軍每隊回復 ' + amt);
    } else if (sp.kind === 'drain') {
      t = unit(b, a.target); if (!t || t.side === side || t.n <= 0) return err('目標不正確');
      var hb = (t.n - 1) * t.hp + t.top, dd = Math.round(amt * spellMul(sp, t)), kd = applyDamage(b, t, dd);
      var heal = Math.round(Math.min(dd, hb) * (sp.drain || 0.5)), mate = mostHurt(b, side, null), got = 0;
      if (mate && heal > 0) { if (mate.n === 0) { mate.n = 1; mate.top = 1; heal -= 1; } got = revive(mate, heal); }
      log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：傷害 ' + dd + '，擊殺 ' + kd + (mate ? '；' + mate.name + ' 復活 ' + got + ' 名' : ''));
    } else if (sp.kind === 'debuff') {
      t = unit(b, a.target); if (!t || t.side === side || t.n <= 0) return err('目標不正確');
      var dv = Math.round(amt);
      if (t.tags.indexOf('nature') >= 0) log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：心智堅定，不受影響');
      else { t.atkMod = (t.atkMod || 0) - dv; t.defMod = (t.defMod || 0) - dv; log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：攻擊、防禦各 −' + dv); }
    } else if (sp.kind === 'slow') {
      t = unit(b, a.target); if (!t || t.side === side || t.n <= 0) return err('目標不正確');
      if (t.tags.indexOf('dwarf') >= 0) log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：山岩意志，不受影響');
      else { var sv = Math.min(t.spd - 1, Math.round(amt)); t.spd -= sv; t.slowed = (t.slowed || 0) + sv;
      log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：速度 −' + sv + '（現在 ' + t.spd + '）'); }
    } else if (sp.kind === 'chain') {
      t = unit(b, a.target); if (!t || t.side === side || t.n <= 0) return err('目標不正確');
      var chain = chainTargets(b, t, sp.jumps || 3), fall = sp.falloff || 0.5;
      var cp = chain.map(function (e, i) { return spellHit(b, sp, e, amt * Math.pow(fall, i)); });
      log(b, '英雄施放「' + sp.name + '」：' + cp.join('；'));
    } else if (sp.kind === 'mend') {
      t = unit(b, a.target); if (!t || t.side !== side || t.n <= 0) return err('目標不正確');
      if (sp.onlyTag && t.tags.indexOf(sp.onlyTag) < 0) return err('這個法術只能用在機械部隊');
      var mb = revive(t, Math.round(amt)); log(b, '英雄施放「' + sp.name + '」→ ' + t.name + '：回復生命' + (mb ? '，倒下的 ' + mb + ' 名重新站起' : ''));
    } else if (sp.kind === 'resurrect') {
      t = unit(b, a.target); if (!t || t.side !== side) return err('目標不正確');
      if (sp.onlyTag && t.tags.indexOf(sp.onlyTag) < 0) return err('這個法術只能用在' + (sp.onlyTag === 'undead' ? '不死' : '活著的') + '部隊');
      if (t.n === 0) { t.n = 1; t.top = 1; amt -= 1; }
      var back = revive(t, amt); log(b, '英雄施放「' + sp.name + '」→ ' + t.name + ' 復活 ' + back + ' 名');
    }
    h.mana -= sp.cost; b.cast[side] = true;
    checkEnd(b);
    return { ok: true };
  }

  /* 法術對目標的倍率：火焰免疫→0；vsTag 加成；spellResist 減免 */
  /* 連鎖：從目標開始，每次跳到離上一個最近、還沒被打過的敵軍 */
  function chainTargets(b, t, n) {
    var out = [t];
    while (out.length < n) {
      var last = out[out.length - 1], nx = null, nd = 1e9;
      alive(b, t.side).forEach(function (e) { if (out.indexOf(e) >= 0) return; var d = dist(last.pos, e.pos); if (d < nd) { nd = d; nx = e; } });
      if (!nx) break; out.push(nx);
    }
    return out;
  }
  /* 不會被震懾／致盲的部隊：亡靈、森林（心智堅定）、矮人（山岩意志） */
  function mindProof(t) { return ['undead', 'nature', 'dwarf', 'construct'].some(function (g) { return t.tags.indexOf(g) >= 0; }); }
  function spellMul(sp, t) {
    if (sp.element === 'fire' && t.tags.indexOf('fireproof') >= 0) return 0;
    var bonus = 0; t.tags.forEach(function (g) { if (sp.vsTag && sp.vsTag[g]) bonus += sp.vsTag[g]; });
    return (1 + bonus) * (1 - Math.min(1, (t.abil && t.abil.spellResist) || 0));
  }
  function spellHit(b, sp, t, amt) {
    var m = spellMul(sp, t); t._hit = 0;
    if (m === 0) return t.name + ' 免疫';
    var d = Math.round(amt * m), k = applyDamage(b, t, d); t._hit = d;
    return t.name + ' 傷害 ' + d + '、擊殺 ' + k + (t.abil && t.abil.spellResist ? '（魔法抗性）' : '');
  }
  function mostHurt(b, side, tag) {
    var best = null; b.units.forEach(function (u) { if (u.side !== side || u.n0 <= 0) return; if (tag && u.tags.indexOf(tag) < 0) return; var miss = u.n0 * u.hp - ((u.n - 1) * u.hp + u.top) - (u.n === 0 ? 0 : 0); if (u.n === 0) miss = u.n0 * u.hp; if (miss > 0 && (!best || miss * u.tier > best.s)) best = { u: u, s: miss * u.tier }; });
    return best && best.u;
  }
  /* ---------- 撤退（規則 42） ---------- */
  function fleeChance(b) { return Math.max(0.05, b.fleeBase - 0.1 * b.fleeFails); }
  function flee(b) {
    var u = unit(b, b.active); if (!u || u.side !== 0) return err('現在不能撤退');
    var p = fleeChance(b);
    if (rnd(b) < p) {
      b.over = { winner: 1, reason: 'fled', fled: true }; b.active = null;
      log(b, '撤退成功（機率 ' + Math.round(p * 100) + '%），英雄脫身，軍隊全部失散');
      return { ok: true, fled: true };
    }
    b.fleeFails++; log(b, '撤退失敗（機率 ' + Math.round(p * 100) + '%）');
    endTurn(b, u, true); return { ok: true, fled: false };
  }
  /* 全軍覆沒時的最後一次撤退判定（失敗＝遊戲結束） */
  function lastChance(b) {
    if (!b.over || b.over.winner !== 1 || b.over.reason !== 'wipe' || b.over.last) return null;
    var p = fleeChance(b), okFlee = rnd(b) < p;
    b.over.last = { chance: p, escaped: okFlee };
    log(b, okFlee ? '全軍覆沒，英雄在混亂中脫身（機率 ' + Math.round(p * 100) + '%）' : '全軍覆沒，英雄未能脫身');
    return b.over.last;
  }

  /* ---------- 敵方電腦 ---------- */
  function value(u) { if (u.structure === 'gate') return u.hp * 0.04; return u.tier * u.tier * (u.abil.shots ? 1.4 : 1) * (u.abil.heal ? 1.3 : 1); }
  function expDamage(b, a, d, o) { return calcDamage(b, a, d, Object.assign({ avg: true }, o || {})); }
  function killScore(b, a, d, o) { var dmg = expDamage(b, a, d, o); var hpTot = (d.n - 1) * d.hp + d.top; return Math.min(dmg, hpTot) / d.hp * value(d); }
  /* 電腦戰術參數（M14-1 用新舊電腦鏡像對打掃出來的）：rw 移動時的風險權重、ew 攻擊後曝露的權重 */
  var AIP = { rw: 2, ew: 0.6 };
  function ai(b) {
    var u = unit(b, b.active); if (!u) return null;
    var side = u.side, h = heroOf(b, side), op = options(b, u);
    // 英雄施法
    if (h && !b.cast[side] && h.spells && h.spells.length) {
      var best = null;
      h.spells.forEach(function (sp) {
        if (h.mana < sp.cost) return;
        var amt = sp.base + sp.perPow * h.pow;
        if (sp.kind === 'damage') alive(b, 1 - side).forEach(function (t) {
          var sc = Math.min(amt * spellMul(sp, t), (t.n - 1) * t.hp + t.top) / t.hp * value(t) * (sp.poison && !poisonProof(t) && !t.psnLeft ? 1 + sp.poison : 1);
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'heal') { var miss = 0; alive(b, side).forEach(function (x) { miss += Math.min(amt, x.hp - x.top) / x.hp * value(x); }); if (miss > 0 && (!best || miss > best.sc)) best = { sc: miss, a: { type: 'cast', spell: sp.id, target: 'all' } }; }
        if (sp.kind === 'area') alive(b, 1 - side).forEach(function (t) {
          var grp = [t].concat(neighbors(t.pos.c, t.pos.r).map(function (n) { return at(b, n.c, n.r); }).filter(function (e) { return e && e.side !== side && e.n > 0; }));
          var sc = 0; grp.forEach(function (e) { sc += Math.min(amt * spellMul(sp, e), (e.n - 1) * e.hp + e.top) / e.hp * value(e) * (sp.poison && !poisonProof(e) && !e.psnLeft ? 1 + sp.poison : 1); });
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'blind') alive(b, 1 - side).forEach(function (t) {
          if (t.stun || mindProof(t)) return; var sc = value(t) * t.n * 0.12 * (t.acted ? 0.8 : 1);
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'root' && b.round <= 4) alive(b, 1 - side).forEach(function (t) {
          if (t.rooted || t.acted || t.tags.indexOf('dwarf') >= 0 || (t.abil.shots && t.shots > 0) || adjEnemy(b, t)) return;
          var sc = value(t) * t.n * 0.05;
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'rally' && b.round <= 3) alive(b, side).forEach(function (t) {
          if (t.rallied) return; var sc = value(t) * t.n * 0.05 * Math.round(amt);
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'ward' && b.round <= 2) alive(b, side).forEach(function (t) {
          if (t.warded) return; var sc = value(t) * t.n * 0.04 * Math.round(amt) * (t.abil.shots ? 0.4 : 1);
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'shield' && b.round <= 2) alive(b, side).forEach(function (t) {
          if (t.shield || t.abil.shots) return; var sc = value(t) * t.n * 0.15;
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'drain') alive(b, 1 - side).forEach(function (t) {
          var sc = Math.min(amt * spellMul(sp, t), (t.n - 1) * t.hp + t.top) / t.hp * value(t) * 1.3;
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'debuff') alive(b, 1 - side).forEach(function (t) {
          if (t.atkMod || t.tags.indexOf('nature') >= 0) return; var sc = value(t) * t.n * Math.round(amt) * 0.08 / Math.max(1, t.tier);
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'slow' && b.round <= 3) alive(b, 1 - side).forEach(function (t) {
          if (t.slowed || t.spd <= 2 || t.tags.indexOf('dwarf') >= 0) return; var sc = value(t) * t.n * Math.min(t.spd - 1, Math.round(amt)) * 0.06 / Math.max(1, t.tier) * (t.abil.shots ? 0.3 : 1);
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'chain') alive(b, 1 - side).forEach(function (t) {
          var sc = 0; chainTargets(b, t, sp.jumps || 3).forEach(function (e, i) { sc += Math.min(amt * Math.pow(sp.falloff || 0.5, i) * spellMul(sp, e), (e.n - 1) * e.hp + e.top) / e.hp * value(e); });
          if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: t.id } };
        });
        if (sp.kind === 'haste' && b.round <= 2 && !(b.hasted && b.hasted[side])) { var hs = 0, hv2 = Math.max(1, Math.min(4, Math.round(amt))); alive(b, side).forEach(function (x) { hs += value(x) * x.n * 0.02 * hv2; }); if (!best || hs > best.sc) best = { sc: hs, a: { type: 'cast', spell: sp.id, target: 'all' } }; }
        if (sp.kind === 'mend') alive(b, side).forEach(function (x) { if (sp.onlyTag && x.tags.indexOf(sp.onlyTag) < 0) return; var lost = (x.n0 * x.hp) - ((x.n - 1) * x.hp + x.top); if (lost <= 0) return; var sc = Math.min(amt, lost) / x.hp * value(x) * 1.1; if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: x.id } }; });
        if (sp.kind === 'resurrect') b.units.forEach(function (x) { if (x.side === side && x.n0 > x.n && (!sp.onlyTag || x.tags.indexOf(sp.onlyTag) >= 0)) { var sc = Math.min(amt / x.hp, x.n0 - x.n) * value(x) * 1.2; if (!best || sc > best.sc) best = { sc: sc, a: { type: 'cast', spell: sp.id, target: x.id } }; } });
      });
      if (best && best.sc > 0.5) return best.a;
    }
    if (op.res.length) { var rbest = op.res.map(function (id) { var t = unit(b, id); return { id: id, s: (t.n0 - t.n) * value(t) }; }).sort(function (x, y) { return y.s - x.s; })[0]; return { type: 'resurrect', target: rbest.id }; }
    if (u.abil.heal && op.heal.length) {
      var hb = op.heal.map(function (id) { var t = unit(b, id); return { id: id, s: Math.min(u.abil.heal * u.n, t.hp - t.top) / t.hp * value(t) }; }).sort(function (x, y) { return y.s - x.s; })[0];
      var shootBest = op.shoot.length ? Math.max.apply(null, op.shoot.map(function (id) { return killScore(b, u, unit(b, id), { ranged: true, far: dist(u.pos, unit(b, id).pos) > 6 }); })) : 0;
      if (hb.s > shootBest) return { type: 'heal', target: hb.id };
    }
    if (op.shoot.length) {
      var sb = op.shoot.map(function (id) { var t = unit(b, id); return { id: id, s: killScore(b, u, t, { ranged: true, far: dist(u.pos, t.pos) > 6 }) * (u.abil.doubleShot ? 2 : 1) }; }).sort(function (x, y) { return y.s - x.s; })[0];
      return { type: 'shoot', target: sb.id };
    }
    /* M14-1：威脅評估。先前版本會一路衝到離敵人最近的格子、打完不管站在哪裡，快兵飛兵常被圍毆 */
    var foes = alive(b, 1 - side), mine = alive(b, side);
    var rangedPow = function (list) { return list.reduce(function (a, x) { return a + (x.abil.shots && x.shots > 0 ? value(x) * x.n : 0); }, 0); };
    var myR = rangedPow(mine), foeR = rangedPow(foes);
    var hpTot = function (x) { return (x.n - 1) * x.hp + x.top; };
    // spot 這一格下回合會被哪些敵方近戰部隊打到（忽略障礙的近似），回傳預期受到的總傷害
    var threatAt = function (spot, skipId) {
      var t = 0;
      foes.forEach(function (e) {
        if (e.id === skipId || e.stun) return;
        if (e.abil.shots && e.shots > 0) return; // 射手打哪裡都一樣，不影響選格子
        if (dist(e.pos, spot) - 1 > e.spd + (e.rooted ? -99 : 0)) return;
        t += expDamage(b, e, u, {});
      });
      return t;
    };
    var mb = null;
    for (var id in op.melee) {
      var t = unit(b, id);
      op.melee[id].forEach(function (s) {
        var moved = s.cost || 0;
        var gain = killScore(b, u, t, { charge: u.abil.charge ? moved : 0, meleeByShooter: u.abil.shots > 0 });
        var tAfter = Math.max(0, hpTot(t) - expDamage(b, u, t, { charge: u.abil.charge ? moved : 0 }));
        var loss = 0;
        if (tAfter > 0 && t.retal > 0 && !u.abil.noRetal) { var tn = Math.ceil(tAfter / t.hp), save = t.n; t.n = tn; loss = killScore(b, t, u, {}); t.n = save; }
        // 打完站在 s：其他敵方近戰部隊下回合打過來的損失（他們不一定都打我，打五折）
        var expo = moved > 0 ? Math.min(threatAt(s, id), hpTot(u)) / u.hp * value(u) * 0.5 : 0;
        var sc = gain - loss * 0.8 - expo * AIP.ew;
        if (!mb || sc > mb.sc) mb = { sc: sc, a: { type: 'attack', target: id, from: { c: s.c, r: s.r } } };
      });
    }
    // （試過「遠程比較強就守著不出去」，鏡像對打反而輸：中途轉守的部隊停在原地挨打，所以拿掉）
    if (mb) return mb.a;
    var enemies = foes, gt = gateOf(b);
    // 攻城：城門還在、自己不會飛，而且城牆外沒有守軍 → 目標改成城門
    var outside = function (e) { return b.siege.side === 0 ? e.pos.c > b.siege.wallC : e.pos.c < b.siege.wallC; };
    var goGate = gt && gt.n > 0 && gt.side !== side && !u.abil.fly && !enemies.some(outside);
    if (!enemies.length && !goGate) return { type: 'defend' };
    if (u.abil.shots && u.shots > 0 && enemies.length) return { type: 'defend' };
    // 目標：對方遠程比較強時優先去找射手，否則找最近的
    var pool = foeR > myR ? enemies.filter(function (e) { return e.abil.shots && e.shots > 0; }) : [];
    if (!pool.length) pool = enemies;
    var tgt = goGate ? gt : pool.slice().sort(function (x, y) { return dist(u.pos, x.pos) - dist(u.pos, y.pos) || value(y) - value(x); })[0];
    var here = dist(u.pos, tgt.pos), myHp = hpTot(u), bestSpot = null;
    for (var k in op.reach) {
      var s2 = op.reach[k], d2 = dist(s2, tgt.pos);
      if (d2 >= here) continue;
      var risk = threatAt(s2) / myHp;
      // 風險高的格子扣分，但還是會前進
      var sc2 = -d2 - risk * AIP.rw;
      if (!bestSpot || sc2 > bestSpot.sc || (sc2 === bestSpot.sc && s2.cost < bestSpot.cost)) bestSpot = { c: s2.c, r: s2.r, sc: sc2, cost: s2.cost };
    }
    if (!bestSpot) return { type: 'defend' };
    return { type: 'move', to: { c: bestSpot.c, r: bestSpot.r } };
  }
  function auto(b, maxSteps) {
    var steps = 0; maxSteps = maxSteps || 3000;
    while (!b.over && steps++ < maxSteps) {
      var a = ai(b); if (!a) break;
      var r = act(b, a);
      if (!r.ok) { var u = unit(b, b.active); if (u) act(b, { type: 'defend' }); }
      if (b.round > 60 && !b.over) { b.over = { winner: 1, reason: 'timeout' }; log(b, '戰鬥拖太久，雙方各自撤離（視為未獲勝）'); }
    }
    return b;
  }

  /* ---------- 結果 ---------- */
  function summary(b) {
    var s = { winner: b.over && b.over.winner, reason: b.over && b.over.reason, rounds: b.round, sides: [[], []], killedHP: [0, 0] };
    b.units.forEach(function (u) {
      if (u.structure) { if (u.structure === 'gate') s.gate = { hp: u.hp, left: u.n > 0 ? u.top : 0 }; return; }
      var lost = u.n0 - u.n; s.sides[u.side].push({ id: u.id, src: u.src, uid: u.uid, name: u.name, n0: u.n0, n: u.n, lost: lost });
      s.killedHP[1 - u.side] += lost * u.hp;
    });
    return s;
  }

  G.ARK = G.ARK || {};
  G.ARK.battle = {
    COLS: COLS, ROWS: ROWS, create: create, act: act, ai: ai, auto: auto, options: options, reachable: reachable,
    unit: unit, alive: alive, at: at, dist: dist, neighbors: neighbors, key: key, canShoot: canShoot,
    lastChance: lastChance, fleeChance: fleeChance, summary: summary, spellTargets: spellTargets, calcDamage: calcDamage, AIP: AIP
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = G.ARK.battle;
})(typeof window !== 'undefined' ? window : globalThis);
