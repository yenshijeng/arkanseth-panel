/* 阿爾坎瑟斯 V2.0 — 歸途裂隙、歸途之影、回家的結局、另一位異界者的生死（M14-4）
 * 掛在 ARK.endgame；core 每天呼叫 dayHook，world 在打完歸途裂隙時呼叫 afterBoss，diplo／siege 在宇宮颯親征時呼叫這裡。
 * 規則（世界書規則 35；舊規則 52）：
 *  - 聲望到「傳奇英雄」而且英雄 15 級：面板浮現歸途裂隙的座標，地圖多一個節點。
 *  - 歸途裂隙由歸途之影把守（固定強度的大 BOSS）。另一位異界者是「盟約」而且活著時，會帶一隊兵助戰。
 *  - 打倒歸途之影後，回家的路要兩個系統同時運算：
 *      盟約、對方活著、對方願意回家 → 玩家選「一起回家」（終章）或「留下」（對方獨自回家，遊戲繼續）
 *      盟約、對方活著、但宇宮颯還不想回家 → 玩家可以「獨自回家」（終章）或「一起留下」
 *      還沒到盟約（但沒決裂、對方活著）→ 路徑算不出來，裂隙還開著，關係到盟約後再來
 *      決裂或對方已死 → 裂隙永久關閉，留在阿爾坎瑟斯，遊戲繼續
 *  - 另一位異界者只在明確情況下會死：宇宮颯決裂、或玩家攻下他陣營的哨站時，他會親自領軍攻城；
 *    守住之後由玩家在面板決定處決或放走。AI 不能讓他死。神崎薰不出兵，所以不會這樣死。
 */
(function (G) {
  'use strict';
  function C() { return G.ARK.core; }
  function D() { return C().data(); }
  function R() { return D().rules.endgame; }
  function X() { return G.ARK.diplo; }
  function W() { return G.ARK.world; }

  function ensure(st) { if (!R()) return null; if (!st.endgame) st.endgame = { open: false, bossDown: false, closed: false, ending: null, choice: null }; return st.endgame; }
  function ready(st) { return (st.rep || 0) >= R().rep && st.hero.lv >= R().lv; }
  function visible(st, n) { return !n.hidden || !!(st.endgame && st.endgame.open); }

  /* ---------- 每天：條件達成時浮現座標 ---------- */
  function dayHook(st) {
    if (!ensure(st)) return [];
    var ev = [], e = st.endgame;
    if (!e.open && ready(st)) {
      e.open = true;
      var o = st.other, also = o && o.met && o.alive && !o.gone ? '（' + o.name + '的面板，應該也在同一刻亮起了同樣的座標）' : '';
      ev.push({ lvl: 'narrate', type: 'end.open', text: '系統面板第一次自己動了：一道從未被記錄過的座標浮現在視野正中央，指向' + D().map.name + '邊緣的一處裂隙——歸途裂隙' + also });
      st.rev++;
    }
    return ev;
  }

  /* ---------- BOSS 戰 ---------- */
  function allyStack(st) {
    var o = st.other; if (!o || !o.met || !o.alive || o.gone || o.rel < 2) return null;
    var fa = D().factions[o.fac], u = fa.units.filter(function (x) { return x.tier === 6 && !x.up; })[0];
    var ty = X().typArmy(C().dateOf(st.day).week), n = Math.max(1, Math.round((ty[6] || 8) * R().allyK));
    return { id: u.id, n: n, name: o.name };
  }
  function fightBoss(st) {
    ensure(st);
    var n = W().node(st.map.at);
    if (!n || n.type !== 'rift') return { ok: false, err: '要先到歸途裂隙' };
    if (!st.endgame.open) return { ok: false, err: '座標還沒出現' };
    if (st.endgame.bossDown) return { ok: false, err: '歸途之影已經被擊敗了' };
    if (!st.army.length) return { ok: false, err: '沒有部隊' };
    var al = allyStack(st);
    C().startBattle(st, { level: 'node', label: n.name, stacks: R().boss.map(function (x) { return { id: x.id, n: x.n }; }) }, { kind: 'node', node: n.id, enemyName: '歸途之影', allies: al ? [{ id: al.id, n: al.n }] : null });
    st.battleCtx.boss = true;
    return { ok: true, ally: al };
  }
  function afterBoss(st, res, ev) {
    ensure(st);
    if (!res.win) return;
    var e = st.endgame; e.bossDown = true;
    var s = st.map.nodes.rift; if (s) { s.cleared = true; s.firstClear = true; }
    st.rep = (st.rep || 0) + 10;
    ev.push({ lvl: 'narrate', type: 'end.boss', text: '歸途之影崩解成一道光，裂隙深處透出另一個世界的天空——回家的路就在那裡，只差最後一步運算' });
    var p = pathState(st);
    ev.push({ lvl: 'narrate', type: 'end.path', text: p.text });
    if (p.kind === 'closed') e.closed = true;
  }

  /* ---------- 回家的路 ---------- */
  function willReturn(o) { return o.who === 'kaoru' ? true : !!o.willReturn; }
  function pathState(st) {
    var o = st.other, e = st.endgame;
    if (e.closed) return { kind: 'closed', text: '歸途裂隙已經永久關閉了' };
    if (!o || !o.alive || o.rel < 0) { return { kind: 'closed', text: (o && !o.alive ? '另一位異界者已經不在了' : '你和' + (o ? o.name : '另一位異界者') + '已經決裂') + '，單靠你的面板算不出路徑。裂隙的光暗了下去，再也沒有亮起——你會留在阿爾坎瑟斯' }; }
    if (o.gone) return { kind: 'closed', text: '另一位異界者已經回去了，單靠你的面板算不出路徑' };
    if (!o.met || o.rel < 2) return { kind: 'wait', text: '你的面板對準裂隙，運算跑到一半就停了：單一系統撐不起這道路徑。需要另一位異界者同時在場——' + (o.met ? '你和' + o.name + '還沒到能把命交給對方的地步（關係要到「盟約」）' : '可是你還沒找到那個人') + '。裂隙還會開著' };
    if (willReturn(o)) return { kind: 'both', text: o.name + '趕到了裂隙。兩塊面板同時對準光芒，路徑成形了——可以一起回去，也可以選擇留下' };
    return { kind: 'solo', text: o.name + '趕到了裂隙，兩塊面板一起算出了路徑。可是' + o.name + '看著光芒，遲遲沒有往前走：這片大陸是他第一次找到想做的事。路徑能讓你一個人走，也可以兩個人都留下' };
  }
  /* 玩家在面板做決定：go（一起回家／獨自回家）、stay（留下） */
  function choose(st, pick) {
    ensure(st);
    var e = st.endgame; if (!e.bossDown) return { ok: false, err: '歸途之影還沒被擊敗' };
    if (st.map.at !== 'rift') return { ok: false, err: '要在歸途裂隙才能做決定' };
    var p = pathState(st), o = st.other, ev = [];
    if (p.kind !== 'both' && p.kind !== 'solo') return { ok: false, err: p.text };
    if (pick === 'go') {
      e.ending = p.kind === 'both' ? 'together' : 'alone';
      st.gameOver = { day: st.day, reason: 'home', ending: e.ending };
      ev.push({ lvl: 'narrate', type: 'end.home', text: p.kind === 'both' ? '你和' + o.name + '一起走進了裂隙的光裡' : '你獨自走進了裂隙的光裡，' + o.name + '在身後揮了揮手' });
    } else if (pick === 'stay') {
      e.ending = 'stay'; e.closed = true;
      if (p.kind === 'both') { o.gone = true; ev.push({ lvl: 'narrate', type: 'end.stay', text: '你選擇留下。' + o.name + '回頭看了你最後一眼，獨自走進了光裡。裂隙在他身後闔上' }); }
      else ev.push({ lvl: 'narrate', type: 'end.stay', text: '你們都選擇留下。裂隙的光慢慢暗了下去，兩塊面板上的座標同時消失' });
    } else return { ok: false, err: '未知的選擇' };
    st.rev++; ev.forEach(function (x) { C().addLog(st, x); });
    return { ok: true, events: ev, ending: e.ending };
  }

  /* ---------- 宇宮颯親征（siege 呼叫） ---------- */
  function leaderFor(st, fac) { var o = st.other; return !!(o && o.who === 'hayate' && o.alive && !o.gone && o.vendetta && o.fac === fac); }
  function afterLeaderRaid(st, held, ev) {
    var o = st.other; if (!o) return;
    o.vendetta = false;
    if (held) { o.captive = true; ev.push({ lvl: 'narrate', type: 'other.captive', text: o.name + '的軍隊潰散，他本人被你的士兵押到面前。要怎麼處置他，由你決定（到「外交」頁）' }); }
    else ev.push({ lvl: 'narrate', type: 'other.raided', text: o.name + '攻進了你的城，留下一句「這下扯平了」便帶兵撤走' });
    st.rev++;
  }
  function judge(st, kill) {
    var o = st.other; if (!o || !o.captive) return { ok: false, err: '現在沒有俘虜' };
    o.captive = false; var ev = [];
    if (kill) {
      o.alive = false; st.rep = Math.max(0, (st.rep || 0) + R().killRep);
      ev.push({ lvl: 'narrate', type: 'other.dead', text: '你下令處決了' + o.name + '。他到最後都沒有求饒。另一塊系統面板的亮光，從此在大陸上消失了' });
      if (st.endgame && st.endgame.open) { st.endgame.closed = true; ev.push({ lvl: 'narrate', type: 'end.closed', text: '面板上的歸途座標閃了一下，變成灰色' }); }
    } else {
      ev.push({ lvl: 'narrate', type: 'other.spared', text: '你放' + o.name + '走了。他愣了很久，最後只丟下一句「我欠你一次」' });
      X().change(st, o.fac, 30, '放走' + o.name, ev);
    }
    st.rev++; ev.forEach(function (x) { C().addLog(st, x); });
    return { ok: true, events: ev };
  }

  /* ---------- AI ---------- */
  function aiHomeward(st, quoteOk) {
    var o = st.other; if (!o || !o.met || !o.alive) return { err: '還沒相認' };
    if (o.who !== 'hayate') return { err: '只有宇宮颯會猶豫要不要回家' };
    if (o.willReturn) return { err: '他已經決定要回去了' };
    if (o.rel < 1) return { err: '關係要到「信任」以上，他才會跟你談這件事' };
    if (!quoteOk) return { err: '引句對不上劇情' };
    o.willReturn = true; st.rev++;
    return { ok: true, events: [{ lvl: 'narrate', type: 'other.homeward', text: o.name + '終於說出口：如果有路，他想回去看看' }], label: o.name + '願意回家' };
  }
  function snapshotLines(st) {
    if (!ensure(st)) return [];
    var e = st.endgame, L = [];
    if (e.open && !e.bossDown) L.push('歸途裂隙：座標已經出現在面板上（只有異界者看得見），由歸途之影把守');
    if (e.bossDown && !e.closed && !e.ending) L.push('歸途裂隙：歸途之影已被擊敗。' + pathState(st).text);
    if (e.closed && e.ending !== 'stay') L.push('歸途裂隙：已永久關閉，玩家會留在阿爾坎瑟斯');
    if (e.ending === 'stay') L.push('歸途裂隙：玩家選擇留下，裂隙已關閉');
    var o = st.other;
    if (o && o.captive) L.push(o.name + '被俘，等待玩家處置');
    return L;
  }
  function aiRules(st) {
    if (!ensure(st)) return [];
    var r = [];
    if (!st.endgame.open) r.push('歸途裂隙與歸途之影還沒出現，不要提起、不要暗示回家的方法。');
    else r.push('歸途之影的戰鬥、回家與否都由面板結算；走或留只能由玩家親口決定，AI 不替玩家選。座標與面板只有兩位異界者看得見，其他 NPC 不知道面板的存在，也不會提起。');
    var p = st.endgame.bossDown && !st.endgame.closed && !st.endgame.ending ? pathState(st) : null;
    if (p && (p.kind === 'both' || p.kind === 'solo')) r.push('路徑已經成形：用括號旁白提醒玩家到面板地圖的「歸途裂隙」做出走或留的決定，按鈕可以放一個「到裂隙做出決定」。');
    if (st.other && st.other.captive) r.push('處決或放走俘虜由玩家在面板決定，NPC 只能勸，不能動手。');
    return r;
  }
  function endingText(st) {
    var e = st.endgame || {}, o = st.other || {};
    if (e.ending === 'together') return st.hero.name + ' 與 ' + o.name + ' 一起穿過歸途裂隙，回到了原本的世界。';
    if (e.ending === 'alone') return st.hero.name + ' 獨自穿過歸途裂隙回到了原本的世界；' + o.name + ' 留在了阿爾坎瑟斯。';
    return '';
  }

  G.ARK = G.ARK || {};
  G.ARK.endgame = {
    ensure: ensure, ready: ready, visible: visible, dayHook: dayHook, allyStack: allyStack, fightBoss: fightBoss, afterBoss: afterBoss,
    pathState: pathState, choose: choose, leaderFor: leaderFor, afterLeaderRaid: afterLeaderRaid, judge: judge,
    aiHomeward: aiHomeward, snapshotLines: snapshotLines, aiRules: aiRules, endingText: endingText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = G.ARK.endgame;
})(typeof window !== 'undefined' ? window : globalThis);
