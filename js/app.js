/* ============================================================
 * app.js — 화면 전환, 초기화, 수집 처리, 설정
 * 모듈끼리는 GO.bus(작은 이벤트 버스)로 소식만 주고받습니다.
 *   rawpos(위치가 들어옴) → app이 받아 처리 → position(처리된 내 위치)
 *   collection(도감이 바뀜) → 탐지기·지도·도감·미션 화면이 각자 다시 그림
 * ============================================================ */
(function (GO) {
  'use strict';
  var esc = function (s) { return GO.util.esc(s); };
  var $ = function (id) { return document.getElementById(id); };

  GO.state = { pos: null, targetId: null, demo: false, sound: false, welcomed: false };

  // ── 설정 저장 (localStorage, 실패해도 앱은 계속) ───────────
  function loadSettings() {
    try {
      var s = JSON.parse(localStorage.getItem('gg.settings') || '{}');
      GO.state.sound = !!s.sound; GO.state.demo = !!s.demo; GO.state.welcomed = !!s.welcomed;
    } catch (e) { /* 기본값 사용 */ }
  }
  function saveSettings() {
    try { localStorage.setItem('gg.settings', JSON.stringify({ sound: GO.state.sound, demo: GO.state.demo, welcomed: GO.state.welcomed })); } catch (e) { }
  }

  // ── 탭 ──────────────────────────────────────────────────────
  var tab = 'detector';
  function showTab(name) {
    if (tab === 'capture' && name !== 'capture') GO.capture.leave();
    tab = name;
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('active', s.id === 'screen-' + name); });
    document.querySelectorAll('.tabbar button').forEach(function (b) {
      var on = b.dataset.tab === name;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (name === 'map') GO.map.enter();
    if (name === 'capture') GO.capture.enter();
    if (name === 'book') GO.book.render();
    if (name === 'mission') GO.board.render();
    if (name === 'detector') GO.detector.update();
    window.scrollTo(0, 0);
  }

  // ── 머리글(칭호) ───────────────────────────────────────────
  function updateHeader() {
    var n = GO.collection.count();
    var t = GO.missions.titleFor(n);
    $('titleBadge').textContent = t.name + ' · ' + n + '/' + GO.data.treasures.length;
  }

  // ── 위치 처리 ───────────────────────────────────────────────
  GO.bus.on('rawpos', function (p) {
    // 시연 모드에서는 진짜 GPS 값을 무시하고, 실제 모드에서는 가상 위치를 무시한다
    if (GO.state.demo && p.source !== 'demo') return;
    if (!GO.state.demo && p.source === 'demo') return;
    GO.state.pos = p;
    var fresh = GO.geo.checkNearby(GO.data.treasures, p, GO.collection.has, Date.now(), !GO.state.demo);
    if (fresh.length) notifyNearby(fresh);
    GO.bus.emit('position', p);
  });

  /** 근처 알림: 상단 배너 + 진동. 같은 곳(예: 박물관)에서 여러 점이 한꺼번에 걸리면 한 번에 묶어서 알린다. */
  function notifyNearby(fresh) {
    fresh.sort(function (a, b) { return a.dist - b.dist; });
    var first = fresh[0];
    var msg = '📍 근처에 국보가 있어요! <b>' + esc(first.t.name) + '</b>' +
      (fresh.length > 1 ? ' 외 ' + (fresh.length - 1) + '점' : '') + ' <span class="small">(' + GO.geo.fmtDist(first.dist) + ')</span>';
    GO.ui.banner(msg, function () { GO.state.targetId = first.t.id; showTab('detector'); });
    GO.detector.vibrate([200, 100, 200]);
  }

  // ── 수집 처리 ───────────────────────────────────────────────
  var game = {
    /** 국보 하나를 도감에 넣는다. method = 'photo' | 'location' */
    collect: function (t, method, blob, prob) {
      return GO.collection.add({ id: t.id, method: method, photo: blob || null, prob: prob == null ? null : prob }).then(function (ok) {
        if (!ok && GO.collection.isPersistent()) GO.ui.toast('저장에 문제가 있어요. 브라우저 저장 공간을 확인해 주세요.', 5000);
        if (GO.state.targetId === t.id) GO.state.targetId = null;
        GO.bus.emit('collection');
        updateHeader();
        return GO.ui.stamp('國寶');
      }).then(function () { return game.afterCollect(t); });
    },

    afterCollect: function (t) {
      // 새로 달성한 미션·열린 관문을 찾는다
      var got = {};
      GO.collection.ids().forEach(function (id) { got[id] = true; });
      var newMissions = GO.missions.evaluate(GO.data.treasures, got).filter(function (m) { return m.done && !GO.collection.hasBadge(m.mission.id); });
      var opened = GO.regions.newlyOpened();
      var saves = newMissions.map(function (m) { return GO.collection.addBadge(m.mission.id); });
      return Promise.all(saves).then(function () {
        newMissions.forEach(function (m, i) {
          setTimeout(function () { GO.ui.toast('🏅 미션 달성! 「' + m.mission.name + '」', 4800); GO.detector.vibrate([80, 50, 80]); }, 900 + i * 1200);
        });
        if (newMissions.length) GO.bus.emit('collection');
        // 정보 카드 → 닫으면 관문 안내
        return new Promise(function (resolve) {
          var actions = [{ label: '도감 보기', onClick: function (c) { c(); showTab('book'); } }, { label: '계속', cls: 'primary' }];
          GO.ui.modal({ title: '🎉 ' + t.name + ' 수집!', html: GO.ui.treasureInfoHtml(t), actions: actions, onClose: resolve });
        });
      }).then(function () {
        opened.forEach(function (s) {
          GO.ui.modal({
            title: '🚪 ' + s.region.name + '이 열렸어요!',
            html: '<p>관문 조건을 모두 채웠어요. 관문 시험(4지선다 3문제)에서 2문제 이상 맞히면 <b>' + esc(s.region.badge.name) + '</b>를 받아요.</p>',
            actions: [{ label: '나중에' }, { label: '지금 시험 보기', cls: 'primary', onClick: function (c) { c(); showTab('mission'); GO.board.startExam(s.region.id); } }]
          });
        });
      });
    },

    /** 시연 모드 켜기/끄기: 저장소를 바꿔 끼우고 화면을 다시 그린다 */
    setDemo: function (on) {
      GO.state.demo = on; saveSettings();
      GO.demo.setAutoWalk(false);
      GO.geo.stopWatch();
      GO.state.pos = null; GO.state.targetId = null;
      GO.geo.resetAlerts(true); if (!on) GO.geo.loadCooldown();
      GO.regions.resetAnnounced();
      return GO.collection.open(on).then(function () {
        applyDemoUI();
        updateHeader();
        if (on) { var s = GO.CONFIG.DEMO.DEFAULT_START; GO.demo.setPosition(s.lat, s.lng); }
        else if (GO.state.welcomed) GO.geo.startWatch();
        GO.bus.emit('collection');
        GO.bus.emit('position', GO.state.pos);
        GO.detector.update();
        if (tab === 'capture') GO.capture.enter();
      });
    }
  };
  GO.game = game;

  function applyDemoUI() {
    var on = GO.state.demo;
    $('demoBand').hidden = !on;
    $('demoTools').hidden = !on;
    document.body.classList.toggle('is-demo', on);
    $('welcomeCard').hidden = on || GO.state.welcomed;
    updateGeoNote();
  }

  function updateGeoNote() {
    var n = $('geoNote'), st = GO.geo.getStatus();
    if (GO.state.demo) { n.hidden = false; n.className = 'note demo'; n.textContent = '🎭 시연 모드: 가상 위치로 움직이고 있어요.'; return; }
    if (st.state === 'waiting') { n.hidden = false; n.className = 'note'; n.textContent = st.message; return; }
    if (st.state === 'denied' || st.state === 'error' || st.state === 'unsupported') { n.hidden = false; n.className = 'note warn'; n.textContent = st.message; return; }
    n.hidden = true;
  }
  GO.bus.on('geostatus', updateGeoNote);

  // ── 설정 화면 ───────────────────────────────────────────────
  function openSettings() {
    var h = '<div class="settings">' +
      '<label class="row"><span><b>🎭 시연 모드</b><br><small>현장에 가지 않고 모든 기능을 체험해요. (기록은 따로 저장)</small></span><input type="checkbox" id="setDemo" ' + (GO.state.demo ? 'checked' : '') + '></label>' +
      '<label class="row"><span><b>🔔 효과음</b><br><small>탐지 단계가 오를 때 짧은 소리를 내요. (기본 꺼짐)</small></span><input type="checkbox" id="setSound" ' + (GO.state.sound ? 'checked' : '') + '></label>' +
      '<div class="row"><span><b>🤖 판별 모델 점검</b><br><small>모델의 클래스 이름이 treasures.json과 맞는지 확인해요.</small></span><button class="btn small" id="setCheck">점검</button></div>' +
      '<div class="row"><span><b>🗑 ' + (GO.state.demo ? '시연 기록' : '내 수집 기록') + ' 초기화</b><br><small>' + (GO.state.demo ? '시연 기록만 지워요. 실제 기록은 그대로예요.' : '도감과 사진, 배지가 모두 지워져요.') + '</small></span><button class="btn small danger" id="setReset">초기화</button></div>' +
      '<hr><h3>앱 소개</h3><p class="small"><b>국보몬 GO</b>는 근처 국보를 알려 주고, 직접 찍은 사진을 AI가 확인해 도감에 모아 주는 역사 탐방 앱이에요. 교육대학원 「AI 기초와 활용」 기말 프로젝트로 만들었어요.</p>' +
      '<p class="small">🤖 AI의 역할: ① 규칙으로 판단(근처 알림·탐지 단계·후보 좁히기·수집 인정·미션·추천) ② 데이터로 학습(티처블 머신 이미지 분류 모델로 국보 사진 판별)</p>' +
      '<h3>개인정보 안내</h3><ul class="small"><li>위치 정보는 이 기기 안에서 거리 계산에만 쓰고 <b>어디로도 보내지 않아요.</b></li><li>촬영한 사진은 <b>이 기기 브라우저에만</b> 저장해요.</li><li>서버·로그인·회원가입·분석 도구가 없어요.</li></ul>' +
      '<h3>알아 두세요</h3><ul class="small"><li>근처 알림은 <b>앱이 열려 있을 때만</b> 와요. (웹앱은 백그라운드 알림을 보낼 수 없어요.)</li><li>GPS 오차(실내·산속)로 알림이 늦거나 빠를 수 있어요.</li><li>학습하지 않은 각도·조명·계절에서는 판별이 틀릴 수 있어요.</li><li>박물관 유물은 교체 전시로 실제로 볼 수 없을 수 있어요.</li></ul>' +
      '<h3>데이터 출처</h3><p class="small">국보 정보: 국가유산청 국가유산포털(Open API). 앱 속 쉬운 설명과 퀴즈는 AI가 국가유산청 원문을 바탕으로 초안을 쓰고 교사가 검수했어요(검수 전 설명에는 ‘초안’ 표시가 붙어요). 국가유산 지정번호 제도는 2021년 11월에 폐지되어 \'구 지정번호\'는 참고용이에요.<br>지도: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors, Leaflet.<br>시연용 샘플은 직접 그린 그림이에요.</p></div>';
    var m = GO.ui.modal({ title: '설정', html: h, wide: true, actions: [{ label: '닫기', cls: 'primary' }] });
    var b = m.body;
    b.querySelector('#setDemo').addEventListener('change', function (e) {
      var on = e.target.checked; m.close(); game.setDemo(on).then(function () { GO.ui.toast(on ? '시연 모드를 켰어요.' : '시연 모드를 껐어요. 내 기록으로 돌아왔어요.'); showTab('detector'); });
    });
    b.querySelector('#setSound').addEventListener('change', function (e) { GO.state.sound = e.target.checked; saveSettings(); if (e.target.checked) GO.detector.beep(660, 120); });
    b.querySelector('#setReset').addEventListener('click', function () { m.close(); resetRecords(); });
    b.querySelector('#setCheck').addEventListener('click', checkModel);
  }

  function resetRecords() {
    var label = GO.state.demo ? '시연 기록' : '내 수집 기록(도감·사진·배지)';
    GO.ui.confirm(label + '을 모두 지울까요?\n지운 기록은 되돌릴 수 없어요.', '지우기', true).then(function (ok) {
      if (!ok) return;
      GO.collection.clear().then(function () {
        GO.regions.resetAnnounced(); GO.geo.resetAlerts(true);
        GO.state.targetId = null;
        updateHeader(); GO.bus.emit('collection'); GO.detector.update();
        GO.ui.toast('기록을 지웠어요.');
      });
    });
  }

  function checkModel() {
    var box = GO.ui.modal({ title: '판별 모델 점검', html: '<p class="center">확인하는 중…</p>', actions: [{ label: '닫기', cls: 'primary' }] });
    GO.classifier.ensureReady(GO.CONFIG.MODEL_DIR).then(function (st) {
      var h = '';
      if (st.status !== 'ready') {
        h = '<div class="res-msg warn"><b>' + esc(st.message) + '</b></div><p class="small">티처블 머신에서 내보낸 <code>model.json</code>, <code>metadata.json</code>, <code>weights.bin</code> 3개 파일을 <code>model/gyeongju-ulsan/</code> 폴더에 넣어 주세요.</p>';
      } else {
        var r = GO.classifier.checkClasses(GO.data.treasures, st.labels);
        h = '<p>모델의 클래스: <b>' + st.labels.length + '개</b> / 사진 인증 대상 국보: <b>' + r.total + '점</b></p>';
        h += r.ok ? '<div class="res-msg ok"><b>✅ 클래스 이름이 모두 일치해요.</b></div>' : '<div class="res-msg fail"><b>⚠ 맞지 않는 항목이 있어요.</b></div>';
        if (!r.hasNone) h += '<p class="small">❌ 「' + esc(GO.CONFIG.NONE_CLASS) + '」 클래스가 모델에 없어요.</p>';
        if (r.missing.length) h += '<p class="small">모델에 없는 tmClass: <b>' + r.missing.map(esc).join(', ') + '</b></p>';
        if (r.extra.length) h += '<p class="small">treasures.json에 없는 모델 클래스: ' + r.extra.map(esc).join(', ') + '</p>';
      }
      box.body.innerHTML = h;
    });
  }

  // ── 첫 화면 ─────────────────────────────────────────────────
  function bindWelcome() {
    $('btnStartDemo').addEventListener('click', function () {
      GO.state.welcomed = true; saveSettings();
      game.setDemo(true).then(function () { GO.ui.toast('시연 모드로 시작해요. 「대상 쪽으로 걷기」를 눌러 보세요!', 4500); });
    });
    $('btnStartGps').addEventListener('click', function () {
      GO.state.welcomed = true; saveSettings();
      $('welcomeCard').hidden = true;
      GO.geo.startWatch();
    });
  }

  // ── 시작 ────────────────────────────────────────────────────
  function boot() {
    loadSettings();
    GO.geo.loadCooldown();
    document.querySelectorAll('.tabbar button').forEach(function (b) { b.addEventListener('click', function () { showTab(b.dataset.tab); }); });
    $('btnSettings').addEventListener('click', openSettings);
    $('btnLocate').addEventListener('click', function () { GO.map.locate(); });
    $('btnDemoReset').addEventListener('click', function () { GO.demo.setAutoWalk(false); resetRecords(); });
    $('btnDemoGuide').addEventListener('click', function () {
      GO.ui.modal({ title: '시연 가이드', html:
        '<ol class="guide"><li><b>탐지기</b>: 「대상 쪽으로 걷기」를 눌러 약한 기운 → 기운 감지 → 국보 발견! 으로 바뀌는 것을 보세요. (자동 걷기도 있어요)</li>' +
        '<li><b>촬영</b>: 「📷 촬영하기」 → 샘플 그림을 골라 판별해요. 후보 확률 막대와 인정 규칙이 보여요.</li>' +
        '<li>성공하면 <b>낙관</b>이 찍히고 도감에 모여요. 흐릿한 그림·국보 아님·멀리 있는 국보 그림도 눌러 보세요.</li>' +
        '<li><b>울산 관문</b>이 가장 빨라요: 울산에서 출발해 반구대 암각화와 천전리 명문과 암각화를 모으면 <b>관문 시험</b>이 열려요.</li>' +
        '<li>시험을 통과하면 <b>마패</b>를 받아요. 미션 탭에서 마패첩과 <b>다음 탐방지 추천</b>을 보세요.</li>' +
        '<li>도감의 📍 위치 인증 국보(박물관 유물 등)는 가까이 간 뒤 촬영 탭에서 수집해요.</li></ol>',
        actions: [{ label: '닫기', cls: 'primary' }] });
    });
    bindWelcome();

    return GO.data.load().then(function () {
      return GO.collection.open(GO.state.demo);
    }).then(function () {
      GO.regions.newlyOpened();   // 이미 열려 있던 관문은 '새로 열림' 안내를 다시 하지 않도록 기억해 둔다
      GO.detector.init(); GO.demo.init(); GO.book.init(); GO.board.init(); GO.capture.init();
      return GO.demo.loadSamples();
    }).then(function () {
      applyDemoUI(); updateHeader();
      GO.book.render(); GO.board.render();
      if (GO.state.demo) {
        var s = GO.CONFIG.DEMO.DEFAULT_START; GO.demo.setPosition(s.lat, s.lng);
      } else if (GO.state.welcomed) {
        GO.geo.startWatch();
      }
      GO.detector.update();
      showTab('detector');
      $('loading').hidden = true;
    }).catch(function (e) {
      console.error(e);
      $('loading').innerHTML = '<div class="card"><h2>앱을 시작하지 못했어요</h2><p>데이터 파일(data/*.json)을 읽지 못했어요.</p>' +
        '<p class="small">파일을 더블클릭해서 열면 브라우저가 파일 읽기를 막아요. 웹 주소(GitHub Pages)로 열거나, 폴더에서 <code>python -m http.server</code>를 실행한 뒤 <code>http://localhost:8000</code>로 열어 주세요.</p>' +
        '<p class="small muted">' + esc(e && e.message || e) + '</p></div>';
    });
  }

  GO.app = { showTab: showTab, currentTab: function () { return tab; }, boot: boot };
  document.addEventListener('DOMContentLoaded', boot);
})(globalThis.GO = globalThis.GO || {});
