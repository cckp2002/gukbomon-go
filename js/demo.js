/* ============================================================
 * demo.js — 시연 모드 (채점자용)
 * 현장에 갈 수 없어도 모든 기능을 확인할 수 있게 해 줍니다.
 *  - 가상 위치: 국보를 고르면 그 근처(약 50m)로 이동, 지도를 길게 눌러 임의 위치 지정
 *  - 가상 걷기: 대상 국보 쪽으로 조금씩 다가가며 탐지 단계가 바뀌는 모습을 보여 줌
 *  - 샘플 사진: samples/ 의 그림을 골라 판별에 넣음 (직접 그린 그림, 가짜 판별기 사용)
 *  - 시연 기록은 실제 기록과 분리 저장 (끄면 원래 기록으로 돌아옴)
 * ============================================================ */
(function (GO) {
  'use strict';
  var autoTimer = null;
  var samples = [];

  function setPosition(lat, lng) {
    GO.bus.emit('rawpos', { lat: lat, lng: lng, acc: 10, source: 'demo' });
  }

  /** 이 국보에서 약 50m 떨어진 곳(무작위 방향)으로 내 위치를 옮긴다 */
  function teleportNear(id) {
    var t = GO.data.byId[id];
    if (!t) return;
    var p = GO.geo.destination(t.lat, t.lng, Math.random() * 360, GO.CONFIG.DEMO.START_OFFSET_M);
    GO.state.targetId = id;
    GO.geo.resetAlerts(true);
    setPosition(p.lat, p.lng);
  }

  /** 대상 국보 쪽으로 한 걸음: 남은 거리의 일부(최소 150m)만큼 다가간다 */
  function walk() {
    var tgt = GO.detector.currentTarget();
    var pos = GO.state.pos;
    if (!tgt || !pos) return false;
    var D = GO.CONFIG.DEMO;
    var radius = GO.geo.alertRadius(tgt.t);
    var step = Math.max(tgt.dist * D.WALK_RATIO, D.WALK_MIN_M);
    // 알림 반경 한가운데쯤(반경의 70%)에서 멈춘다. 너무 겹치지 않게.
    var stopAt = radius * 0.7;
    if (tgt.dist <= stopAt + 5) return false;   // 거의 도착했으면 멈춘다 (자동 걷기도 여기서 꺼진다)
    step = Math.min(step, tgt.dist - stopAt);
    var p = GO.geo.destination(pos.lat, pos.lng, tgt.bearing, step);
    setPosition(p.lat, p.lng);
    return true;
  }

  function setAutoWalk(on) {
    clearInterval(autoTimer); autoTimer = null;
    var chk = document.getElementById('chkAutoWalk');
    if (chk) chk.checked = !!on;
    if (on) {
      autoTimer = setInterval(function () { if (!walk()) setAutoWalk(false); }, GO.CONFIG.DEMO.AUTO_WALK_MS);
    }
  }

  function loadSamples() {
    return fetch('samples/index.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : []; })
      .then(function (a) { samples = a; return a; }).catch(function () { samples = []; return []; });
  }

  function fillSelect() {
    var sel = document.getElementById('demoSelect');
    if (!sel || sel.dataset.filled) return;
    sel.dataset.filled = '1';
    var html = '<option value="">— 국보를 골라 그 근처로 이동 —</option><option value="__start">출발점: ' + GO.util.esc(GO.CONFIG.DEMO.DEFAULT_START.label) + '</option>';
    ['ulsan', 'gyeongju'].forEach(function (r) {
      html += '<optgroup label="' + (r === 'ulsan' ? '울산' : '경주') + '">';
      GO.data.treasures.filter(function (t) { return t.region === r; }).forEach(function (t) {
        html += '<option value="' + t.id + '">' + GO.util.esc(t.name) + (t.photoVerify ? ' 📷' : '') + '</option>';
      });
      html += '</optgroup>';
    });
    sel.innerHTML = html;
  }

  function init() {
    fillSelect();
    document.getElementById('demoSelect').addEventListener('change', function (e) {
      var v = e.target.value;
      if (!v) return;
      setAutoWalk(false);
      if (v === '__start') {
        var s = GO.CONFIG.DEMO.DEFAULT_START;
        GO.state.targetId = null; GO.geo.resetAlerts(true); setPosition(s.lat, s.lng);
      } else teleportNear(v);
      e.target.value = '';
    });
    document.getElementById('btnWalk').addEventListener('click', function () {
      if (!walk()) GO.ui.toast('이미 국보 가까이에 왔어요. 📷 촬영해 보세요!');
    });
    document.getElementById('chkAutoWalk').addEventListener('change', function (e) { setAutoWalk(e.target.checked); });
  }

  GO.demo = {
    init: init, setPosition: setPosition, teleportNear: teleportNear, walk: walk, setAutoWalk: setAutoWalk,
    loadSamples: loadSamples, getSamples: function () { return samples; }
  };
})(globalThis.GO = globalThis.GO || {});
