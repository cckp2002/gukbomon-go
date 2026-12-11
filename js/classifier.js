/* ============================================================
 * classifier.js — 사진 판별 (AI ② 데이터로 학습 + AI ① 규칙)
 *
 *  1) 후보 좁히기 (규칙) : 내 위치 반경 500m 안의 '사진 인증 대상' 국보만 후보로 삼는다
 *  2) 판별 (학습)       : 티처블 머신 모델이 사진을 보고 클래스별 확률을 낸다
 *  3) 후보 안에서만 고르기 (규칙) : 후보 클래스 + '국보아님'만 남기고 합이 1이 되게 다시 나눈다
 *  4) 수집 인정 (규칙)  : 1위 확률 ≥ 0.80 이고 2위와 차이 ≥ 0.20 이면 성공
 *
 * 모델 파일이 없거나 CDN이 막혀도 앱은 멈추지 않고 '판별 모델 준비 중'이라고 안내합니다.
 * 시연 모드에서는 진짜 모델 대신 '가짜 판별기'를 씁니다(화면에 그렇게 표시).
 * ============================================================ */
(function (GO) {
  'use strict';

  // ── 1) 후보 좁히기 ─────────────────────────────────────────
  function candidatesAt(treasures, pos) {
    if (!pos) return [];
    return treasures.map(function (t) {
      return { t: t, dist: GO.geo.distance(pos.lat, pos.lng, t.lat, t.lng) };
    }).filter(function (x) {
      return x.t.photoVerify && x.t.tmClass && x.dist <= GO.CONFIG.CANDIDATE_RADIUS;
    }).sort(function (a, b) { return a.dist - b.dist; });
  }

  // ── 3) 후보 안에서만 고르기 ────────────────────────────────
  /**
   * raw = [{className, probability}] (모델이 낸 전체 확률)
   * cands = candidatesAt 결과. 후보 클래스 + '국보아님'만 남기고 합이 1이 되도록 다시 나눈다.
   * 반환: [{ className, prob, treasure|null }] 확률 큰 순서
   */
  function narrowProbs(raw, cands) {
    var NONE = GO.CONFIG.NONE_CLASS;
    var byClass = {};
    cands.forEach(function (c) { if (!byClass[c.t.tmClass]) byClass[c.t.tmClass] = c.t; });
    var kept = raw.filter(function (r) { return r.className === NONE || byClass[r.className]; });
    var sum = kept.reduce(function (s, r) { return s + r.probability; }, 0);
    if (sum <= 0) {
      // 남은 확률이 0이면(모델이 후보를 전혀 모름) 전부 '국보아님'으로 본다
      return [{ className: NONE, prob: 1, treasure: null }];
    }
    return kept.map(function (r) {
      return { className: r.className, prob: r.probability / sum, treasure: byClass[r.className] || null };
    }).sort(function (a, b) { return b.prob - a.prob; });
  }

  // ── 4) 수집 인정 ───────────────────────────────────────────
  /** list = narrowProbs 결과. 상태: success | retry | fail */
  function decide(list) {
    var C = GO.CONFIG;
    var top = list[0], second = list[1];
    var p1 = top ? top.prob : 0, p2 = second ? second.prob : 0;
    var res = { status: 'fail', winner: null, top3: list.slice(0, 3), p1: p1, p2: p2 };
    if (!top || !top.treasure) {
      res.message = '근처 국보가 잘 보이게 찍어 주세요.';       // 1위가 '국보아님'
      return res;
    }
    if (p1 >= C.SUCCESS_PROB && (p1 - p2) >= C.SUCCESS_MARGIN) {
      res.status = 'success'; res.winner = top.treasure;
      res.message = '국보를 찾았어요!';
    } else if (p1 >= C.RETRY_PROB) {
      res.status = 'retry';
      res.message = '조금 더 가까이, 정면에서 다시 찍어 주세요.';
    } else {
      res.message = '근처 국보가 잘 보이게 찍어 주세요.';
    }
    return res;
  }

  // ── 모델 불러오기 ──────────────────────────────────────────
  var scriptCache = {};
  /** CDN 스크립트를 필요할 때 한 번만 불러온다 */
  function loadScript(url) {
    if (scriptCache[url]) return scriptCache[url];
    scriptCache[url] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url; s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { delete scriptCache[url]; reject(new Error('불러오기 실패: ' + url)); };
      document.head.appendChild(s);
    });
    return scriptCache[url];
  }

  var model = null;
  var state = { status: 'idle', message: '', labels: [], dir: '' };  // idle | loading | ready | missing | error

  /**
   * 모델을 준비한다. (실제 모드에서만 사용)
   * 'missing' = model.json이 없음 / 'error' = CDN·파일 문제. 둘 다 앱은 계속 동작한다.
   */
  function ensureReady(dir) {
    dir = dir || GO.CONFIG.MODEL_DIR;
    if (model && state.dir === dir) return Promise.resolve(state);
    state = { status: 'loading', message: '판별 모델을 불러오는 중…', labels: [], dir: dir };
    GO.bus.emit('modelstate', state);
    return fetch(dir + 'model.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw { missing: true };
      return r.json();
    }).then(function () {
      // 반드시 순서대로: TM 라이브러리는 실행될 때 tf(TensorFlow.js)가 이미 있어야 한다
      return loadScript(GO.CONFIG.CDN.TFJS).then(function () { return loadScript(GO.CONFIG.CDN.TM_IMAGE); });
    }).then(function () {
      if (!window.tmImage) throw new Error('tmImage 없음');
      return window.tmImage.load(dir + 'model.json', dir + 'metadata.json');
    }).then(function (m) {
      model = m;
      state = { status: 'ready', message: '판별 모델 준비됨', labels: m.getClassLabels ? m.getClassLabels() : [], dir: dir };
      GO.bus.emit('modelstate', state);
      return state;
    }).catch(function (e) {
      model = null;
      state = e && e.missing
        ? { status: 'missing', message: '판별 모델 준비 중이에요. (model 폴더에 모델 파일이 아직 없어요)', labels: [], dir: dir }
        : { status: 'error', message: '판별 모델을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.', labels: [], dir: dir };
      console.warn('[classifier]', e);
      GO.bus.emit('modelstate', state);
      return state;
    });
  }

  /** 진짜 모델로 확률 구하기: image는 <img> 또는 <canvas> */
  function predictReal(image) {
    return model.predict(image).then(function (arr) {
      return arr.map(function (p) { return { className: p.className, probability: p.probability }; });
    });
  }

  // ── 가짜 판별기 (시연 모드 전용) ───────────────────────────
  /**
   * meta = { truth: 국보 id | null, quality: 'good' | 'blur' }
   * 모든 클래스에 작은 잡음 확률을 주고, 정답 클래스에 큰 확률을 준다.
   * 진짜 모델과 똑같이 '후보 좁히기 → 다시 나누기 → 인정 규칙'을 거치므로, 규칙의 동작은 진짜와 같다.
   */
  function fakePredict(meta, allTreasures) {
    var NONE = GO.CONFIG.NONE_CLASS;
    var classes = [];
    allTreasures.forEach(function (t) { if (t.photoVerify && t.tmClass && classes.indexOf(t.tmClass) < 0) classes.push(t.tmClass); });
    var truth = meta.truth && GO.data.byId[meta.truth];
    var top = !truth ? 0 : (meta.quality === 'blur' ? 0.5 : 0.9);   // 흐릿한 사진은 확률이 낮게 나오도록 (재정규화 후에도 0.5~0.8 구간)
    var noneP, rest;
    if (truth && truth.tmClass) { noneP = (1 - top) * 0.3; rest = (1 - top) - noneP; }
    else { noneP = 0.88; rest = 0.12; }
    var others = classes.filter(function (c) { return !(truth && c === truth.tmClass); });
    var out = [{ className: NONE, probability: noneP }];
    if (truth && truth.tmClass) out.push({ className: truth.tmClass, probability: top });
    // 나머지 확률은 이름에서 만든 고정 값으로 나눠 가진다 (같은 사진이면 늘 같은 결과)
    var weights = others.map(function (c, i) { return 1 + ((c.charCodeAt(0) + i * 7) % 5); });
    var wsum = weights.reduce(function (a, b) { return a + b; }, 0) || 1;
    others.forEach(function (c, i) { out.push({ className: c, probability: rest * weights[i] / wsum }); });
    return out;
  }

  /** 모델의 클래스 이름이 treasures.json의 tmClass와 맞는지 점검 (설정 화면의 '모델 점검') */
  function checkClasses(treasures, labels) {
    var NONE = GO.CONFIG.NONE_CLASS;
    var need = [];
    treasures.forEach(function (t) { if (t.photoVerify && t.tmClass && need.indexOf(t.tmClass) < 0) need.push(t.tmClass); });
    var missing = need.filter(function (c) { return labels.indexOf(c) < 0; });
    var extra = labels.filter(function (c) { return c !== NONE && need.indexOf(c) < 0; });
    return { ok: missing.length === 0 && labels.indexOf(NONE) >= 0, missing: missing, extra: extra, hasNone: labels.indexOf(NONE) >= 0, total: need.length };
  }

  GO.classifier = {
    candidatesAt: candidatesAt, narrowProbs: narrowProbs, decide: decide,
    ensureReady: ensureReady, predictReal: predictReal, fakePredict: fakePredict,
    checkClasses: checkClasses, loadScript: loadScript,
    getState: function () { return state; }
  };
})(globalThis.GO = globalThis.GO || {});
