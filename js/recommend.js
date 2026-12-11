/* ============================================================
 * recommend.js — 다음 탐방지 추천 (AI ① 규칙)
 * 아직 못 모은 국보마다 점수를 매겨 위 3곳을 '이유를 문장으로' 보여 줍니다.
 *   +3 아직 하나도 못 모은 시대 / +2 아직 없는 종류 / +2 진행 중인 미션에 필요 / +3 열린 관문의 지정 국보
 *   −0.2 (1km마다, 최대 −4)
 *   박물관 유물 중 onDisplay === false 는 제외
 * ============================================================ */
(function (GO) {
  'use strict';

  /**
   * ctx = { treasures, got:{id:true}, pos:{lat,lng}|null, missions:[evaluate 결과], gates:[{region, required:[{t,got}], examOpen, passed}] }
   */
  function recommend(ctx) {
    var C = GO.CONFIG.RECOMMEND;
    var eras = {}, cats = {};
    ctx.treasures.forEach(function (t) {
      if (ctx.got[t.id]) { if (t.era) eras[t.era] = 1; if (t.category) cats[t.category] = 1; }
    });
    var gateNeed = {};
    (ctx.gates || []).forEach(function (g) {
      if (g.passed) return;
      g.required.forEach(function (x) { if (!x.got) gateNeed[x.t.id] = g.region.name; });
    });
    var pending = (ctx.missions || []).filter(function (m) { return !m.done && m.cur > 0; }); // '진행 중' = 시작은 했고 아직 안 끝남

    var list = [];
    ctx.treasures.forEach(function (t) {
      if (ctx.got[t.id]) return;
      if (t.locationType === 'museum' && t.onDisplay === false) return; // 지금 전시 중이 아니면 가 봐야 못 본다
      var score = 0, reasons = [];
      if (gateNeed[t.id]) { score += C.GATE_NEED; reasons.push({ k: 'gate', text: gateNeed[t.id] + '의 지정 국보예요.' }); }
      if (t.era && !eras[t.era]) { score += C.NEW_ERA; reasons.push({ k: 'era', text: '아직 ' + t.era + ' 시대 국보가 없어요.' }); }
      if (t.category && !cats[t.category]) { score += C.NEW_CATEGORY; reasons.push({ k: 'cat', text: '아직 ' + t.category + ' 종류가 없어요.' }); }
      var need = pending.filter(function (m) { return m.need(t); });
      if (need.length) { score += C.MISSION_NEED; reasons.push({ k: 'mission', text: '미션 「' + need[0].mission.name + '」에 필요해요.' }); }
      var dist = null;
      if (ctx.pos) {
        dist = GO.geo.distance(ctx.pos.lat, ctx.pos.lng, t.lat, t.lng);
        score -= Math.min(C.DIST_PENALTY_MAX, (dist / 1000) * C.DIST_PENALTY_PER_KM);
      }
      list.push({ t: t, score: score, dist: dist, reasons: reasons });
    });

    list.sort(function (a, b) { return b.score - a.score || (a.dist || 0) - (b.dist || 0); });

    // 같은 장소(예: 박물관)의 유물이 3개 다 차지하지 않도록, 장소가 다른 것을 먼저 고른다
    var out = [], used = {};
    list.forEach(function (x) {
      if (out.length < C.TOP && !used[x.t.place || x.t.id]) { out.push(x); used[x.t.place || x.t.id] = 1; }
    });
    list.forEach(function (x) { if (out.length < C.TOP && out.indexOf(x) < 0) out.push(x); });

    out.forEach(function (x) {
      var why = x.reasons.length ? x.reasons[0].text : '아직 모으지 못한 국보예요.';
      var where = x.dist == null ? '' : ' ' + GO.geo.fmtDist(x.dist) + ' 떨어진 ' + GO.util.josa(x.t.name, '을/를') + ' 찾아가 보세요.';
      x.sentence = why + (where || ' ' + GO.util.josa(x.t.name, '을/를') + ' 찾아가 보세요.');
    });
    return out;
  }

  GO.recommend = recommend;
})(globalThis.GO = globalThis.GO || {});
