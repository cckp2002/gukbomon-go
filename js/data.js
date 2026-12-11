/* ============================================================
 * data.js — treasures.json / regions.json / quiz.json 불러오기
 * 실행 중에는 외부 API를 부르지 않고, 개발 단계에서 받아 둔 파일만 읽습니다.
 * ============================================================ */
(function (GO) {
  'use strict';

  var data = {
    treasures: [], byId: {}, regions: [], quiz: [], loaded: false, error: null
  };

  function getJSON(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' (' + r.status + ')');
      return r.json();
    });
  }

  /** 세 파일을 한꺼번에 읽는다. 실패하면 error에 이유를 남기고 앱이 안내 화면을 띄운다. */
  data.load = function () {
    return Promise.all([
      getJSON('data/treasures.json'), getJSON('data/regions.json'), getJSON('data/quiz.json')
    ]).then(function (r) {
      // 좌표가 없는 항목은 거리 계산이 안 되므로 걸러낸다 (검수 목록에 이미 '확인 필요'로 적힘)
      data.treasures = r[0].filter(function (t) { return typeof t.lat === 'number' && typeof t.lng === 'number'; });
      data.byId = {};
      data.treasures.forEach(function (t) { data.byId[t.id] = t; });
      data.regions = r[1];
      data.quiz = r[2];
      data.loaded = true;
    }).catch(function (e) {
      data.error = e;
      throw e;
    });
  };

  /** 이름에서 '경주 ' 같은 앞말을 떼어 짧게 보여 주고 싶을 때 */
  data.shortName = function (t) { return t.name; };

  GO.data = data;
})(globalThis.GO = globalThis.GO || {});
