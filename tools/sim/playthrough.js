// 整局自動遊玩：機器人玩家從第 1 週玩到終局，檢查不會當掉，並記錄節奏
// 用法：node tools/sim/playthrough.js [陣營=all] [種子=1] [最多週=60]；VERBOSE=1 印出每週
global.ARK = {};
const B = require('../../src/battle');
const { loadCore } = require('../load');
const { core: C, data: D } = loadCore();
const W = ARK.world, S = ARK.siege, X = ARK.diplo, E = ARK.endgame, A = ARK.ai;
const FAC = process.argv[2] && process.argv[2] !== 'all' ? [process.argv[2]] : Object.keys(D.factions);
const SEED = +process.argv[3] || 1, MAXW = +process.argv[4] || 60, V = !!process.env.VERBOSE;

function tryBuild(s) {
  const T = s.town; if (T.queue.length >= D.rules.buildSlots) return;
  let next = 0; for (let t = 1; t <= 7; t++) if (!T.dwell[t].built) { next = t; break; }
  const opts = [];
  // 城防：第 4 週後，蓋得起就先蓋（不換資源）
  if (s.day > 28) ['wall', 'tower', 'altar'].forEach(k => { const b = C.buildInfo(s, k); if (b && b.ok) opts.push([k]); });
  if (next) opts.push(C.buildInfo(s, 'dwell', next).reqOk ? ['dwell', next] : ['main']);
  else { opts.push(['main']); for (let t = 7; t >= 1; t--) if (!T.dwell[t].ext) opts.push(['ext', t]); }
  for (const k of ['lumber', 'mine', 'refine']) opts.push([k]);
  if (!T.special) opts.push(['special']);
  for (const o of opts) {
    let b = C.buildInfo(s, o[0], o[1]); if (!b || !b.reqOk) continue;
    if (!b.ok && b.lack && b.lack.length) for (const k of ['wood', 'ore']) { const need = (b.cost[k] || 0) - s.res[k]; if (need > 0) { const give = Math.ceil(need * (k === 'ore' ? 5 : 2.5)); if (s.res.gold - give >= (b.cost.gold || 0)) C.trade(s, 'gold', k, give); } }
    b = C.buildInfo(s, o[0], o[1]);
    if (b.ok) { C.startBuild(s, o[0], o[1]); return; }
    if (o[0] === 'dwell' || o[0] === 'main') return; // 存錢蓋主要目標
  }
}
function recruitAll(s, keep) {
  for (let t = 7; t >= 1; t--) { const up = !!s.town.dwell[t].ext; let n = C.maxRecruit(s, t, up); const p = C.priceFor(s, t, up).gold || 1; n = Math.min(n, Math.floor(Math.max(0, s.res.gold - keep) / p)); if (n > 0) C.recruit(s, t, up, n); }
}
const stats = {};
function battle(s, tag) {
  B.auto(s.battle, 12000); const r = C.finishBattle(s); if (s.lastBattle && s.lastBattle.resWindow) C.closeResWindow(s);
  return r;
}
function resolveSiege(s, log) {
  const kind = s.pendingSiege; const r = S.startSiege(s);
  if (s.battle) battle(s); const h = s.siege.history.slice(-1)[0];
  log.push(`第${Math.ceil(s.day / 7)}週 ${kind === 'raid' ? '陣營軍' + (h.leader ? '（' + h.leader + '）' : '') : '怪潮'} ${h.held ? '守住' : '城破'}`);
}
function valueOf(stacks) { return stacks.reduce((a, g) => { const u = C.neutralById(g.id); return a + C.unitValue(u) * g.n; }, 0); }
function myValue(s) { return s.army.reduce((a, x) => a + C.unitValue(C.unitById(s, x.u)) * x.n, 0); }
function nextThreatDay(s) { const a = [s.siege.next.day]; if (s.siege.raid) a.push(s.siege.raid.day); return Math.min(...a); }
// 回城：路上被重新聚集的守軍擋住時，打得贏就打，打不贏就繞路（找不到路就原地等）
function goHome(s) {
  for (let k = 0; k < 6 && !C.atHome(s) && !s.gameOver; k++) {
    if (s.pendingSiege) return;
    const tr = W.travel(s, D.map.start || 'home'); if (!tr.ok) { C.endDay(s); continue; }
    if (tr.blocked && W.guarded(s, s.map.at)) { const r = W.fightNode(s); if (r.ok) battle(s); stats.blocked = (stats.blocked || 0) + 1; }
  }
}
function trip(s, log) {
  // 找打得贏的據點；回程前得趕在下一波威脅前回城
  const M = D.map, cand = [];
  for (const n of M.nodes) {
    if (!W.visible(s, n.id)) continue;
    if (n.type === 'rift') { if (s.endgame.open && !s.endgame.bossDown && !s.endgame.closed && myValue(s) > valueOf(D.rules.endgame.boss) * 1.6) cand.push({ n, v: 1e9 }); continue; }
    if (!W.guarded(s, n.id)) continue;
    if (n.type === 'outpost' && !X.warOn(s, n.fac)) continue;
    const gv = valueOf(s.map.nodes[n.id].guard); if (myValue(s) > gv * 2.2) cand.push({ n, v: gv });
  }
  if (!cand.length) return false;
  cand.sort((a, b) => b.v - a.v);
  const tgt = cand[0].n, p = W.path(s, s.map.at, tgt.id); if (!p) return false;
  if (nextThreatDay(s) - s.day < p.days * 2 + 2 && tgt.type !== 'rift') return false;
  const tr = W.travel(s, tgt.id); if (!tr.ok) return false;
  if (s.pendingSiege) { stats.bugPendingAway = (stats.bugPendingAway || 0) + 1; return true; }
  if (W.node(s.map.at).type === 'rift') {
    const r = W.fightNode(s); if (!r.ok) return false; battle(s);
    log.push(`第${Math.ceil(s.day / 7)}週 挑戰歸途之影：${s.endgame.bossDown ? '勝' : '敗'}${r.ally ? '（盟軍助戰）' : ''}`);
    if (s.endgame.bossDown) { const ps = E.pathState(s); log.push('  路徑：' + ps.kind); if (ps.kind === 'both' || ps.kind === 'solo') E.choose(s, 'go'); }
    return true;
  }
  if (tr.blocked && W.guarded(s, s.map.at) && myValue(s) < valueOf(s.map.nodes[s.map.at].guard) * 1.3) { goHome(s); return true; }
  if (W.guarded(s, s.map.at)) { const r = W.fightNode(s); if (r.ok) { battle(s); } }
  if (!s.gameOver) goHome(s);
  return true;
}
function runOne(fid, opt = {}) {
  const s = opt.state || C.newGame({ faction: fid, heroName: opt.name || 'bot', aptitude: '均衡發展', townName: opt.town || 'sim', seed: opt.seed || SEED });
  const log = [], mark = {}, errs = [];
  let warAsked = 0;
  for (let guard = 0; guard < MAXW * 7 * 3 && !s.gameOver && s.day <= MAXW * 7 && !(opt.stop && opt.stop(s)); guard++) {
    try {
      if (s.pendingSiege) { if (!C.atHome(s)) { errs.push('第' + s.day + '天：英雄不在城裡卻 pendingSiege=' + s.pendingSiege); s.map.at = D.map.start || 'home'; } resolveSiege(s, log); continue; }
      if (C.atHome(s)) { tryBuild(s);
        // 招兵保留下一棟主要建築的錢；威脅一週內就全招
        let keep = 0, nx = 0; for (let t = 1; t <= 7; t++) if (!s.town.dwell[t].built) { nx = t; break; }
        if (nx) { const g = C.buildInfo(s, C.buildInfo(s, 'dwell', nx).reqOk ? 'dwell' : 'main', nx); keep = (g.cost && g.cost.gold) || 0; }
        if (nextThreatDay(s) - s.day <= 7) keep = 0;
        if (s.day > 7) recruitAll(s, keep);
        // 駐軍：留 1 階兵的三成
        if (s.army.length && s.garrison.length === 0 && s.day > 35) S.moveTroops(s, 'army', 0, Math.floor(s.army[0].n * 0.3));
        // 外交：第 8 週起，對邊境鄰國申請開戰（測哨站）
        if (s.day > 56 && !s.diplo.req && warAsked < 2) { const f = X.neighbors(s).find(f => !X.warOn(s, f) && !X.locked(s, f)) || X.neighbors(s)[0]; if (f && X.requestWar(s, f).ok) warAsked++; }
        if (s.day % 14 === 0) { const f = X.others(s).find(f => !X.locked(s, f) && X.neighbors(s).indexOf(f) < 0); if (f) X.gift(s, f); }
      }
      // 模擬 AI 的劇情事件：有傳聞後相認，之後每三週關係 +1
      const o = s.other;
      if (!opt.noStory && o.stage === 'rumor' && !o.met && s.day % 7 === 3) { X.meet(s, []); mark.meet = mark.meet || Math.ceil(s.day / 7); }
      if (!opt.noStory && o.met && o.alive && o.rel < 2 && s.day - o.lastBond >= 21) { X.setRel(s, o.rel + 1, []); if (o.rel === 2) mark.pact = Math.ceil(s.day / 7); }
      if (o.met && o.who === 'hayate' && o.rel >= 1 && !o.willReturn && s.day % 30 === 0) o.willReturn = true;
      // 據點遠征
      if (s.day > 3 && C.atHome(s) && trip(s, log)) continue;
      C.endDay(s);
      const bad = C.check(s); if (bad.length) errs.push('第' + s.day + '天 不變量：' + bad.join('；'));
      const w = Math.ceil(s.day / 7);
      for (let t = 1; t <= 7; t++) if (s.town.dwell[t].built && !mark['t' + t]) mark['t' + t] = w;
      if (s.rep >= 30 && !mark.rumor) mark.rumor = w; if (s.rep >= 100 && !mark.legend) mark.legend = w;
      if (s.hero.lv >= 15 && !mark.lv15) mark.lv15 = w; if (s.endgame.open && !mark.rift) mark.rift = w;
      if (V && s.day % 7 === 0) console.log(fid, 'w' + w, 'Lv' + s.hero.lv, 'rep' + s.rep, 'main' + s.town.main, 'army', Math.round(myValue(s)), JSON.stringify(s.res));
    } catch (e) { errs.push('第' + s.day + '天 例外：' + e.stack.split('\n').slice(0, 3).join(' | ')); break; }
  }
  // 快照與戰報要能產生
  try { A.snapshot(s); if (s.lastBattle) A.battleReport(s); } catch (e) { errs.push('快照例外：' + e.message); }
  const owned = D.map.nodes.filter(n => s.map.nodes[n.id] && s.map.nodes[n.id].owned).map(n => n.id);
  return { fid, s, log, mark, errs, owned };
}
module.exports = { runOne, battle };
if (require.main === module) {
const out = [];
for (const fid of FAC) {
  const r = runOne(fid); out.push(r);
  const s = r.s, m = r.mark;
  console.log(`\n=== ${D.factions[fid].name}（種子 ${SEED}）異界者：${s.other.name}@${D.factions[s.other.fac].name}`);
  console.log(`  結束：第${Math.ceil(s.day / 7)}週 ${s.gameOver ? (s.gameOver.reason === 'home' ? '回家（' + s.gameOver.ending + '）' : '遊戲結束：' + (s.gameOver.reason || '')) : '未結束'}｜Lv${s.hero.lv}｜聲望 ${s.rep}｜主城 Lv${s.town.main}｜城防 ${JSON.stringify(s.town.def)}`);
  console.log(`  7階：第${m.t7 || '-'}週｜傳聞：第${m.rumor || '-'}週｜相認：第${m.meet || '-'}週｜盟約：第${m.pact || '-'}週｜傳奇：第${m.legend || '-'}週｜15級：第${m.lv15 || '-'}週｜裂隙：第${m.rift || '-'}週`);
  console.log(`  佔領：${r.owned.join(',')}｜外交：${X.others(s).map(f => D.factions[f].name.slice(0, 2) + X.levelName(s, f)).join(' ')}`);
  console.log('  ' + r.log.join('\n  '));
  if (r.errs.length) console.log('  ❌ ' + r.errs.slice(0, 5).join('\n  ❌ '));
}
if (stats.bugPendingAway) console.log('\n⚠ 行軍途中觸發守城（pendingSiege 卻不在城裡）：' + stats.bugPendingAway + ' 次');
}
