/* ============================================================
 * regions.js — 지역 관문 · 마패 · 관문 시험 (AI ① 규칙)
 * 관문 조건과 문항은 코드가 아니라 data/regions.json, data/quiz.json에 있습니다.
 * 지역을 늘릴 때는 이 두 파일에 데이터를 더하고 모델만 넣으면 됩니다.
 * ============================================================ */
(function (GO) {
  'use strict';

  function regionList() { return GO.data.regions; }
  function openRegions() { return regionList().filter(function (r) { return r.status === 'open'; }); }

  /** 한 관문의 현재 상태 */
  function gateStatus(region) {
    var got = {};
    GO.collection.ids().forEach(function (id) { got[id] = true; });
    var gate = region.gate;
    var req = gate.requiredIds.map(function (id) { return { t: GO.data.byId[id], got: !!got[id] }; })
      .filter(function (x) { return x.t; });
    var inRegion = GO.data.treasures.filter(function (t) { return t.region === gate.countRegion && got[t.id]; }).length;
    var reqDone = req.filter(function (x) { return x.got; }).length;
    var condMet = reqDone === req.length && inRegion >= gate.minCount;
    var passed = GO.collection.hasBadge('mapae-' + region.id);
    return {
      region: region, required: req, reqDone: reqDone, reqTotal: req.length,
      regionCount: inRegion, minCount: gate.minCount,
      condMet: condMet, passed: passed, examOpen: condMet && !passed
    };
  }

  /** 시험 문항 후보: 이 지역 문항 중 '내가 수집한 국보'에 관한 것만 (명세 6-3-1) */
  function quizPool(regionId) {
    return GO.data.quiz.filter(function (q) { return q.region === regionId && GO.collection.has(q.treasureId); });
  }

  function shuffle(a, rnd) {
    var b = a.slice();
    for (var i = b.length - 1; i > 0; i--) {
      var j = Math.floor((rnd || Math.random)() * (i + 1));
      var t = b[i]; b[i] = b[j]; b[j] = t;
    }
    return b;
  }

  /** 무작위로 3문항을 뽑고, 보기 순서도 섞는다 (정답 번호는 섞은 뒤 다시 계산) */
  function drawQuiz(regionId, rnd) {
    var pool = quizPool(regionId);
    var picked = shuffle(pool, rnd).slice(0, GO.CONFIG.QUIZ_COUNT);
    return picked.map(function (q) {
      var order = shuffle(q.choices.map(function (_, i) { return i; }), rnd);
      return {
        id: q.id, treasureId: q.treasureId, question: q.question, explanation: q.explanation,
        choices: order.map(function (i) { return q.choices[i]; }),
        answer: order.indexOf(q.answer)
      };
    });
  }

  /** 채점: answers[i] = 고른 보기 번호. 통과 기준은 config의 QUIZ_PASS (3문항 중 2문항) */
  function grade(questions, answers) {
    var correct = 0;
    questions.forEach(function (q, i) { if (answers[i] === q.answer) correct++; });
    // 문항이 3개보다 적게 뽑힌 경우에도 같은 비율(2/3)로 통과 기준을 맞춘다
    var need = Math.min(GO.CONFIG.QUIZ_PASS, Math.ceil(questions.length * GO.CONFIG.QUIZ_PASS / GO.CONFIG.QUIZ_COUNT));
    return { correct: correct, total: questions.length, need: need, passed: questions.length > 0 && correct >= need };
  }

  function award(regionId) { return GO.collection.addBadge('mapae-' + regionId); }

  /** 현재 위치가 속한 지역 (모델 고르기 등에 사용). 어느 지역에도 없으면 가장 가까운 열린 지역 */
  function regionAt(pos) {
    var open = openRegions();
    if (!pos) return open[0] || null;
    var best = null, bd = Infinity;
    open.forEach(function (r) {
      var b = r.bbox;
      if (pos.lat >= b[0] && pos.lat <= b[2] && pos.lng >= b[1] && pos.lng <= b[3]) { best = r; bd = -1; return; }
      if (bd < 0) return;
      var cLat = (b[0] + b[2]) / 2, cLng = (b[1] + b[3]) / 2;
      var d = GO.geo.distance(pos.lat, pos.lng, cLat, cLng);
      if (d < bd) { bd = d; best = r; }
    });
    return best;
  }

  /** 새로 열린 관문(조건 달성했지만 아직 알리지 않은 것) 알림용 */
  var announced = {};
  function newlyOpened() {
    var out = [];
    openRegions().forEach(function (r) {
      var s = gateStatus(r);
      if (s.examOpen && !announced[r.id]) { announced[r.id] = true; out.push(s); }
      if (!s.examOpen) announced[r.id] = announced[r.id] && s.passed;
    });
    return out;
  }
  function resetAnnounced() { announced = {}; }

  GO.regions = {
    list: regionList, open: openRegions, gateStatus: gateStatus, quizPool: quizPool,
    drawQuiz: drawQuiz, grade: grade, award: award, regionAt: regionAt,
    newlyOpened: newlyOpened, resetAnnounced: resetAnnounced
  };
})(globalThis.GO = globalThis.GO || {});
