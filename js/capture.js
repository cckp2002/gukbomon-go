/* ============================================================
 * capture.js — 촬영·판별 화면
 *  카메라(앱 안에서 직접 촬영) 또는 사진 고르기 → 판별(후보 좁히기→AI→인정 규칙) → 낙관 찍기 → 국보 정보 카드
 *  카메라 권한을 거부해도 '사진 고르기'로 계속할 수 있다.
 * ============================================================ */
(function (GO) {
  'use strict';
  var esc = function (s) { return GO.util.esc(s); };
  var $ = function (id) { return document.getElementById(id); };
  var stream = null;
  var busy = false;

  function show(view) {
    ['capStart', 'capCamera', 'capResult'].forEach(function (v) { $(v).hidden = v !== view; });
    $('capStatus').hidden = view !== 'capStart';   // 상태 안내는 시작 화면에서만
  }

  // ── 사진 다루기 ────────────────────────────────────────────
  /** 이미지(<img>/<video>)를 긴 변 800px 이하의 캔버스로 줄인다 (저장 공간 절약, 판별 속도) */
  function toCanvas(src, w, h) {
    var max = GO.CONFIG.PHOTO_MAX_SIDE, k = Math.min(1, max / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function canvasBlob(c) {
    return new Promise(function (res) { c.toBlob(function (b) { res(b); }, 'image/jpeg', 0.85); });
  }
  function loadImage(url) {
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { rej(new Error('이미지를 열 수 없어요')); };
      im.src = url;
    });
  }
  /** Blob/File → 캔버스 */
  function blobToCanvas(blob) {
    var url = URL.createObjectURL(blob);
    return loadImage(url).then(function (im) {
      var w = im.naturalWidth || im.width || 640, h = im.naturalHeight || im.height || 480;
      var c = toCanvas(im, w, h);
      URL.revokeObjectURL(url);
      return c;
    });
  }

  // ── 카메라 ──────────────────────────────────────────────────
  function stopCamera() {
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    $('camVideo').srcObject = null;
  }
  function openCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      GO.ui.toast('이 브라우저에서는 카메라를 쓸 수 없어요. "사진 고르기"를 눌러 주세요.', 4500);
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then(function (s) {
      stream = s;
      var v = $('camVideo'); v.srcObject = s; v.play().catch(function () { });
      show('capCamera');
    }).catch(function (e) {
      var denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      GO.ui.toast(denied ? '카메라 권한이 꺼져 있어요. 허용하거나 "사진 고르기"를 눌러 주세요.' : '카메라를 열 수 없어요. "사진 고르기"를 눌러 주세요.', 5000);
    });
  }
  function shutter() {
    var v = $('camVideo');
    if (!v.videoWidth) { GO.ui.toast('카메라가 아직 준비되지 않았어요.'); return; }
    var c = toCanvas(v, v.videoWidth, v.videoHeight);
    stopCamera();
    canvasBlob(c).then(function (b) { process(c, b, null); });
  }

  // ── 판별 ────────────────────────────────────────────────────
  /** 사진 한 장을 처리한다. meta는 시연 샘플일 때만 있다 ({truth, quality}) */
  function process(canvas, blob, meta) {
    if (busy) return;
    busy = true;
    $('resPhoto').src = canvas.toDataURL('image/jpeg', 0.8);
    $('resBody').innerHTML = '<p class="center">🔍 사진을 살펴보는 중…</p>';
    $('resActions').hidden = true;
    show('capResult');

    var pos = GO.state.pos;
    var cands = GO.classifier.candidatesAt(GO.data.treasures, pos);

    var finish = function () { busy = false; $('resActions').hidden = false; };

    if (!cands.length) {                       // 근처에 사진 인증 대상이 없다 → 위치 인증 안내
      renderNoCandidate(blob); finish(); return;
    }

    var getRaw;
    if (GO.state.demo) {
      // 시연 모드: 가짜 판별기. 샘플이면 정답 표시대로, 아니면 '대상 국보를 찍었다'고 가정한다.
      var m = meta || { truth: (GO.detector.currentTarget() && cands.some(function (c) { return c.t.id === GO.detector.currentTarget().t.id; })) ? GO.detector.currentTarget().t.id : cands[0].t.id, quality: 'good', assumed: true };
      getRaw = Promise.resolve(GO.classifier.fakePredict(m, GO.data.treasures)).then(function (raw) { return { raw: raw, meta: m }; });
    } else {
      var region = GO.regions.regionAt(pos);
      getRaw = GO.classifier.ensureReady(region ? region.model : GO.CONFIG.MODEL_DIR).then(function (st) {
        if (st.status !== 'ready') return { unavailable: st };
        return GO.classifier.predictReal(canvas).then(function (raw) { return { raw: raw }; });
      });
    }
    getRaw.then(function (r) {
      if (r.unavailable) { renderUnavailable(r.unavailable); return; }
      var list = GO.classifier.narrowProbs(r.raw, cands);
      var res = GO.classifier.decide(list);
      renderResult(res, cands, blob, r.meta);
    }).catch(function (e) {
      console.error(e);
      $('resBody').innerHTML = '<div class="res-msg fail">판별 중 문제가 생겼어요. 다시 시도해 주세요.</div>';
    }).then(finish);
  }

  function renderUnavailable(st) {
    $('resBody').innerHTML = '<div class="res-msg warn"><b>판별 모델 준비 중</b><br>' + esc(st.message) +
      '<br><span class="small">시연 모드를 켜면 가짜 판별기로 전체 흐름을 체험할 수 있어요.</span></div>' + locListPlaceholder();
    fillLocList(null);
  }

  function bars(list, cands) {
    var h = '<div class="probs"><div class="small muted">후보 ' + cands.length + '점 + 국보아님 중에서 골랐어요 (확률의 합이 100%가 되게 다시 나눴어요)</div>';
    list.top3.forEach(function (x, i) {
      var name = x.treasure ? x.treasure.name : '국보 아님';
      var pct = Math.round(x.prob * 100);
      h += '<div class="prob-row' + (i === 0 ? ' top' : '') + '"><span class="pn">' + esc(name) + '</span>' +
        '<span class="pb"><i style="width:' + pct + '%"></i></span><span class="pv">' + pct + '%</span></div>';
    });
    return h + '</div>';
  }

  function renderResult(res, cands, blob, meta) {
    var h = '';
    if (GO.state.demo) {
      h += '<div class="demo-tag">🎭 시연용 가짜 판별기 결과예요' + (meta && meta.assumed ? ' (직접 찍은 사진은 "대상 국보를 찍었다"고 가정해요)' : '') + '</div>';
    }
    if (res.status === 'success') {
      var t = res.winner;
      if (GO.collection.has(t.id)) {
        h += '<div class="res-msg ok"><b>' + esc(t.name) + '</b><br>이미 도감에 있는 국보예요. 다른 국보도 찾아볼까요?</div>' + bars(res, cands);
        $('resBody').innerHTML = h;
        return;
      }
      h += '<div class="res-msg ok"><b>✅ ' + esc(t.name) + '</b> 확인!</div>' + bars(res, cands);
      $('resBody').innerHTML = h;
      GO.game.collect(t, 'photo', blob, res.p1);
      return;
    }
    h += '<div class="res-msg ' + (res.status === 'retry' ? 'warn' : 'fail') + '"><b>' + esc(res.message) + '</b></div>' + bars(res, cands);
    h += locListPlaceholder();
    $('resBody').innerHTML = h;
    fillLocList(blob);
  }

  function renderNoCandidate(blob) {
    var pos = GO.state.pos;
    var near = locCandidates();
    var h = '';
    if (!pos) h = '<div class="res-msg warn"><b>내 위치를 아직 몰라요</b><br>위치가 잡히면 다시 시도해 주세요. 시연 모드를 쓰면 가상 위치로 체험할 수 있어요.</div>';
    else if (near.length) h = '<div class="res-msg ok"><b>사진 인증 준비 중인 국보입니다.</b><br>위치 인증으로 수집합니다. 사진은 기념으로 저장돼요.</div>';
    else h = '<div class="res-msg warn"><b>근처에 사진으로 확인할 국보가 없어요.</b><br>탐지기에서 국보를 찾아 가까이 가 보세요.</div>';
    $('resBody').innerHTML = h + locListPlaceholder();
    fillLocList(blob);
  }

  // ── 위치 인증 목록 ─────────────────────────────────────────
  /** 알림 반경 안에 있는 '아직 못 모은' 위치 인증 국보 */
  function locCandidates() {
    var pos = GO.state.pos;
    if (!pos) return [];
    return GO.geo.withDistances(GO.data.treasures, pos).filter(function (x) {
      return !x.t.photoVerify && !GO.collection.has(x.t.id) && x.dist <= GO.geo.alertRadius(x.t);
    });
  }
  function locListPlaceholder() { return '<div class="loc-list" id="locListDyn"></div>'; }
  function fillLocList(blob) {
    var box = $('locListDyn');
    if (!box) return;
    renderLocInto(box, blob);
  }
  function renderLocInto(box, blob) {
    var list = locCandidates();
    if (!list.length) { box.innerHTML = ''; return; }
    var h = '<h3>📍 위치 인증으로 수집할 수 있는 국보</h3><p class="small muted">사진 인증 준비 중인 국보예요. 현장에서 직접 보았다면 눌러 주세요. (위치 인증은 GPS만으로 확인해요)</p>';
    box.innerHTML = h;
    list.forEach(function (x) {
      var row = document.createElement('div'); row.className = 'loc-row';
      row.innerHTML = '<span><b>' + esc(x.t.name) + '</b><br><small class="muted">' + esc(x.t.place || '') + ' · ' + GO.geo.fmtDist(x.dist) + '</small></span>';
      var b = document.createElement('button'); b.className = 'btn small primary'; b.textContent = '수집';
      b.addEventListener('click', function () { b.disabled = true; GO.game.collect(x.t, 'location', blob || null, null); });
      row.appendChild(b); box.appendChild(row);
    });
  }

  // ── 시작 화면 ──────────────────────────────────────────────
  function renderStart() {
    var pos = GO.state.pos;
    var cands = GO.classifier.candidatesAt(GO.data.treasures, pos);
    var st = GO.classifier.getState();
    var h = '';
    if (GO.state.demo) h += '<div><b>🎭 시연 모드</b> — 아래 샘플 그림을 골라 판별해 보세요. (진짜 모델 대신 가짜 판별기가 답해요)</div>';
    else if (st.status === 'ready') h += '<div>🤖 판별 모델 준비됨</div>';
    else if (st.status === 'missing') h += '<div>🤖 판별 모델 준비 중 <span class="small muted">(모델 파일이 아직 없어요)</span></div>';
    else if (st.status === 'error') h += '<div>🤖 ' + esc(st.message) + '</div>';
    else h += '<div>🤖 사진을 찍으면 판별 모델을 불러와요.</div>';
    if (!pos) h += '<div class="small muted">내 위치를 아직 몰라요. 위치가 잡히면 근처 후보를 좁혀요.</div>';
    else h += '<div class="small muted">반경 ' + GO.CONFIG.CANDIDATE_RADIUS + 'm 안의 사진 인증 후보: <b>' + cands.length + '점</b> — AI는 이 후보 안에서만 골라요.</div>';
    $('capStatus').innerHTML = h;

    // 시연 샘플
    var sp = $('samplePanel');
    sp.hidden = !GO.state.demo;
    if (GO.state.demo) buildSamples(cands);

    renderLocInto($('locPanel'), null);
    $('locPanel').hidden = !$('locPanel').innerHTML;
  }

  function buildSamples(cands) {
    var grid = $('sampleGrid');
    var all = GO.demo.getSamples();
    if (!all.length) { grid.innerHTML = '<p class="small muted">samples/ 폴더에 샘플이 없어요. (scripts/make_assets.js 실행)</p>'; return; }
    var near = {}; cands.forEach(function (c) { near[c.t.id] = true; });
    // 근처 후보의 샘플을 앞에, 그다음 흐릿한 사진·국보 아님·멀리 있는 국보 샘플
    var rank = function (s) { return s.truth && near[s.truth] && s.quality === 'good' ? 0 : s.truth && near[s.truth] ? 1 : !s.truth ? 2 : 3; };
    var sorted = all.slice().sort(function (a, b) { return rank(a) - rank(b); });
    grid.innerHTML = '';
    sorted.forEach(function (s) {
      var b = document.createElement('button');
      b.className = 'sample';
      var tag = s.truth ? (near[s.truth] ? (s.quality === 'blur' ? '흐릿함' : '근처') : '멀리') : '국보 아님';
      b.innerHTML = '<img loading="lazy" src="samples/' + esc(s.file) + '" alt="' + esc(s.label) + '"><span>' + esc(s.label) + '</span><em class="tag-' + (s.truth ? (near[s.truth] ? 'near' : 'far') : 'none') + '">' + tag + '</em>';
      b.addEventListener('click', function () {
        fetch('samples/' + s.file).then(function (r) { return r.blob(); }).then(blobToCanvas).then(function (c) {
          return canvasBlob(c).then(function (blob) { process(c, blob, { truth: s.truth, quality: s.quality || 'good' }); });
        }).catch(function () { GO.ui.toast('샘플을 불러오지 못했어요.'); });
      });
      grid.appendChild(b);
    });
  }

  function enter() {
    stopCamera();
    if (!busy) { show('capStart'); renderStart(); }
    // 실제 모드에서는 탭에 들어올 때 모델을 미리 준비해 둔다 (실패해도 조용히 안내만)
    if (!GO.state.demo && GO.state.pos) {
      var region = GO.regions.regionAt(GO.state.pos);
      GO.classifier.ensureReady(region ? region.model : null).then(function () { if (!$('capStart').hidden) renderStart(); });
    }
  }
  function leave() { stopCamera(); }

  function init() {
    $('btnCamera').addEventListener('click', openCamera);
    $('btnShutter').addEventListener('click', shutter);
    $('btnCamCancel').addEventListener('click', function () { stopCamera(); show('capStart'); });
    $('fileInput').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      blobToCanvas(f).then(function (c) { return canvasBlob(c).then(function (b) { process(c, b, null); }); })
        .catch(function () { GO.ui.toast('사진을 열 수 없어요. 다른 사진을 골라 주세요.'); });
    });
    $('btnRetake').addEventListener('click', function () { busy = false; show('capStart'); renderStart(); });
    $('btnResBook').addEventListener('click', function () { GO.app.showTab('book'); });
    GO.bus.on('position', function () { if (GO.app.currentTab() === 'capture' && !$('capStart').hidden) renderStart(); });
    GO.bus.on('modelstate', function () { if (GO.app.currentTab() === 'capture' && !$('capStart').hidden) renderStart(); });
  }

  GO.capture = { init: init, enter: enter, leave: leave, renderStart: renderStart };
})(globalThis.GO = globalThis.GO || {});
