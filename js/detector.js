/* ============================================================
 * detector.js — 탐지기 화면 (앱의 얼굴)
 *  - 탐지 단계 판정 (AI ① 규칙): 거리 구간으로만 판단, 경계에서 깜빡이지 않도록 히스테리시스
 *  - 윤도(패철) 모티프 탐지판 + 레이더 스캔선 애니메이션
 *  - 방향 표시: 휴대폰 나침반(센서) → 걷는 중이면 GPS 이동 방향 → 둘 다 없으면 위쪽을 북쪽으로 고정
 *    점의 각도 = (내 위치→국보 방위각) − (휴대폰이 향한 방위각). 자북→진북 보정, 평균으로 떨림 줄이기 포함
 * ============================================================ */
(function (GO) {
  'use strict';

  var STAGES = ['out', 'weak', 'sensed', 'found'];           // 낮은 단계 → 높은 단계
  var STAGE_LABEL = { out: '탐지 범위 밖', weak: '약한 기운', sensed: '기운 감지', found: '국보 발견!' };

  // ── 규칙: 방향 계산 (센서 값 → 휴대폰이 향한 진북 기준 방위각) ──────────
  /** 각도 여러 개의 평균. 350°와 10°의 평균은 180°가 아니라 0°여야 하므로 sin·cos로 섞는다 */
  function circularMean(angles) {
    if (!angles.length) return null;
    var sx = 0, sy = 0;
    angles.forEach(function (a) { var r = a * Math.PI / 180; sx += Math.cos(r); sy += Math.sin(r); });
    return (Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360;
  }
  /** 자북 기준 방위 → 진북 기준 방위 (한국은 자북이 서쪽으로 약 8~9° 치우쳐 DECLINATION_DEG가 음수) */
  function toTrueNorth(magneticDeg) {
    return (magneticDeg + GO.CONFIG.COMPASS.DECLINATION_DEG + 720) % 360;
  }
  /**
   * 어떤 방향 정보를 쓸지 정한다. (우선순위: 센서 → GPS 이동 방향 → 북쪽 고정)
   *  in.manual  시연 모드에서 직접 정한 방향(도) 또는 null
   *  in.samples 최근 센서 값들(진북 기준) / in.ageMs 마지막 센서 값이 온 지 몇 ms 지났는지
   *  in.pos     내 위치 정보 {heading, speed}, in.demo 시연 모드인지
   * 돌려주는 값: { deg: 휴대폰이 향한 방위각, mode: 'sensor' | 'gps' | 'north' }
   */
  function chooseHeading(inp) {
    var C = GO.CONFIG.COMPASS;
    if (inp.manual != null) return { deg: inp.manual, mode: 'sensor' };
    if (inp.samples && inp.samples.length && inp.ageMs <= C.STALE_MS) return { deg: circularMean(inp.samples), mode: 'sensor' };
    var p = inp.pos;
    if (!inp.demo && p && typeof p.heading === 'number' && isFinite(p.heading) && typeof p.speed === 'number' && p.speed >= C.GPS_HEADING_MIN_SPEED) {
      return { deg: p.heading, mode: 'gps' };       // GPS 이동 방향은 처음부터 진북 기준이라 보정하지 않는다
    }
    return { deg: 0, mode: 'north' };
  }

  // ── 규칙: 단계 판정 ────────────────────────────────────────
  /**
   * 거리(dist, m)와 이 국보의 알림 반경(radius)으로 단계를 정한다.
   * prev = 직전 단계(없으면 null). 경계 근처에서 단계가 오락가락하지 않도록
   * '들어갈 때'는 정확한 경계, '나갈 때'는 경계 + 여유(EXIT_MARGIN)를 쓴다. (예: 진입 300m, 이탈 350m)
   * acc = GPS 오차(m). 100m를 넘으면 단계를 '올리지' 않는다(내리는 것은 허용).
   */
  function computeStage(prev, dist, radius, acc) {
    var D = GO.CONFIG.DETECT;
    var enter = { found: radius, sensed: D.SENSED_MAX, weak: D.WEAK_MAX };
    var raw = dist <= enter.found ? 'found' : dist <= enter.sensed ? 'sensed' : dist <= enter.weak ? 'weak' : 'out';
    if (!prev) return raw;
    var pi = STAGES.indexOf(prev), ri = STAGES.indexOf(raw);
    if (ri > pi) {
      if (acc > D.BAD_GPS_ACCURACY) return prev;           // 위치 신호가 약하면 단계 상향 보류
      return raw;
    }
    if (ri < pi) {
      // 내려갈 때는 '이탈 거리'를 넘어야 내려간다
      var exit = enter[prev] + D.EXIT_MARGIN[prev];
      return dist > exit ? raw : prev;
    }
    return prev;
  }

  /** 신호 막대 0~5칸 */
  function signalBars(stage, dist, radius) {
    var D = GO.CONFIG.DETECT;
    if (stage === 'out') return 0;
    if (stage === 'weak') return dist > (D.WEAK_MAX + D.SENSED_MAX) / 2 ? 1 : 2;
    if (stage === 'sensed') return dist > (D.SENSED_MAX + radius) / 2 ? 3 : 4;
    return 5;
  }

  // ── 화면 ────────────────────────────────────────────────────
  var el = {};
  var cur = { targetId: null, stage: null, ringAngle: 0, dotAngle: 0 };
  var heading = 0, headingMode = 'north';            // 이번에 화면에 쓰는 방향과 그 출처
  var samples = [], lastSensorAt = 0, lastUpdateAt = 0;  // 센서 값 모음(최근 N개), 마지막 수신/갱신 시각
  var manualHeading = null;                          // 시연 모드: 슬라이더로 정한 방향
  var iosAccuracy = null, calibView = null;          // iOS 나침반 오차, 열려 있는 보정 안내 창
  var needsIOSPermission = false;

  var NS = 'http://www.w3.org/2000/svg';
  var BRANCH24 = ['子', '癸', '丑', '艮', '寅', '甲', '卯', '乙', '辰', '巽', '巳', '丙', '午', '丁', '未', '坤', '申', '庚', '酉', '辛', '戌', '乾', '亥', '壬'];

  function polar(r, deg) { var a = (deg - 90) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; }

  /** 윤도 모티프 탐지판 SVG를 만든다 */
  function buildDial() {
    var s = '<svg id="dial" viewBox="-126 -126 252 252" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="국보 탐지판">';
    s += '<defs><radialGradient id="faceGrad"><stop offset="0" stop-color="#fffdf7"/><stop offset="1" stop-color="#f3ead6"/></radialGradient></defs>';
    s += '<circle class="face" r="122" fill="url(#faceGrad)" stroke="#2B2B2B" stroke-width="3"/>';
    // 회전하는 눈금판 (북쪽이 기기 방향에 맞춰 돈다)
    s += '<g id="dialRing">';
    s += '<circle r="118" fill="none" stroke="#2B2B2B" stroke-width=".8"/>';
    s += '<circle r="100" fill="none" stroke="#1F6FB2" stroke-width="1.4"/>';
    for (var i = 0; i < 72; i++) {
      var long = i % 3 === 0;
      var p1 = polar(100, i * 5), p2 = polar(long ? 91 : 96, i * 5);
      s += '<line x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '" stroke="#2B2B2B" stroke-width="' + (long ? 1.3 : .6) + '"/>';
    }
    for (var j = 0; j < 24; j++) {
      var main = j % 6 === 0; // 子·卯·午·酉 (북·동·남·서)
      s += '<text transform="rotate(' + (j * 15) + ') translate(0,-109)" text-anchor="middle" dominant-baseline="central" font-size="' + (main ? 11 : 8.5) + '" ' +
        'font-family="serif" font-weight="' + (main ? 700 : 400) + '" fill="' + (j === 0 ? '#1F6FB2' : j === 12 ? '#D2382F' : '#2B2B2B') + '">' + BRANCH24[j] + '</text>';
    }
    s += '<circle r="84" fill="none" stroke="#2B2B2B" stroke-width=".8"/>';
    s += '<circle r="60" fill="none" stroke="#F2B630" stroke-width="1.6"/>';
    [['北', 0, '#1F6FB2'], ['東', 90, '#2E8B6E'], ['南', 180, '#D2382F'], ['西', 270, '#2B2B2B']].forEach(function (d) {
      s += '<text transform="rotate(' + d[1] + ') translate(0,-72)" text-anchor="middle" dominant-baseline="central" font-size="13" font-family="serif" font-weight="700" fill="' + d[2] + '">' + d[0] + '</text>';
    });
    s += '<circle r="36" fill="none" stroke="#2B2B2B" stroke-width=".6" stroke-dasharray="2 3"/>';
    s += '</g>';
    // 레이더 스캔선 (시계 방향으로 돈다. 뒤쪽으로 갈수록 옅어지는 부채꼴)
    s += '<g id="sweep">';
    [[-70, -45, .08], [-45, -22, .16], [-22, 0, .28]].forEach(function (w) {
      var a = polar(98, w[0]), b = polar(98, w[1]);
      s += '<path d="M0 0L' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + 'A98 98 0 0 1 ' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) + 'Z" fill="#2E8B6E" fill-opacity="' + w[2] + '"/>';
    });
    s += '<line x1="0" y1="0" x2="0" y2="-98" stroke="#2E8B6E" stroke-width="1.8" stroke-linecap="round"/></g>';
    // 십자선과 중심
    s += '<line x1="-98" y1="0" x2="98" y2="0" stroke="#2B2B2B" stroke-opacity=".25" stroke-width=".6"/><line x1="0" y1="-98" x2="0" y2="98" stroke="#2B2B2B" stroke-opacity=".25" stroke-width=".6"/>';
    s += '<path d="M0 -13A13 13 0 0 1 0 13A6.5 6.5 0 0 1 0 0A6.5 6.5 0 0 0 0 -13Z" fill="#D2382F"/><path d="M0 13A13 13 0 0 1 0 -13A6.5 6.5 0 0 1 0 0A6.5 6.5 0 0 0 0 13Z" fill="#1F6FB2"/>';
    // 대상 방향 점
    s += '<g id="dotG"><g id="dotPos"><circle class="dot-pulse" r="10" fill="#D2382F" fill-opacity=".25"/><circle class="dot" r="6" fill="#D2382F" stroke="#fff" stroke-width="2"/></g></g>';
    s += '</svg>';
    return s;
  }

  function vibrate(p) {
    try {
      // 브라우저는 사용자가 화면을 한 번이라도 터치하기 전에는 진동을 막고 콘솔에 오류를 남긴다 → 터치 이후에만 진동
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      if (navigator.vibrate) navigator.vibrate(p);
    } catch (e) { }
  }

  // 효과음: 소리 파일 없이 Web Audio로 짧은 비프음을 만든다 (기본 꺼짐, 설정에서 켜기)
  var audioCtx = null;
  function beep(freq, ms) {
    if (!GO.state.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.18, audioCtx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + ms / 1000);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + ms / 1000 + 0.05);
    } catch (e) { /* 소리가 안 나도 앱은 계속 */ }
  }

  /** 각도를 '가장 짧은 방향'으로 이어서 돌리기 위한 보정 (359°→1°에서 한 바퀴 거꾸로 도는 것을 막는다) */
  function unwrap(prev, next) {
    var d = ((next - prev + 540) % 360) - 180;
    return prev + d;
  }

  // ── 대상 고르기 ────────────────────────────────────────────
  /** 아직 못 모은 국보를 가까운 순으로 */
  function uncollectedSorted() {
    var pos = GO.state.pos;
    if (!pos) return [];
    return GO.geo.withDistances(GO.data.treasures, pos).filter(function (x) { return !GO.collection.has(x.t.id); });
  }

  /** 지금 탐지 대상: 사용자가 지정했으면 그 국보, 아니면 가장 가까운 미수집 국보 */
  function currentTarget() {
    var pos = GO.state.pos;
    if (!pos) return null;
    var id = GO.state.targetId;
    if (id && GO.collection.has(id)) { GO.state.targetId = null; id = null; }  // 이미 모았으면 지정 해제
    if (id && GO.data.byId[id]) {
      var t = GO.data.byId[id];
      return { t: t, dist: GO.geo.distance(pos.lat, pos.lng, t.lat, t.lng), bearing: GO.geo.bearing(pos.lat, pos.lng, t.lat, t.lng), manual: true };
    }
    var list = uncollectedSorted();
    return list.length ? Object.assign({ manual: false }, list[0]) : null;
  }

  function cycleTarget(dir) {
    var list = uncollectedSorted();
    if (!list.length) return;
    var curT = currentTarget();
    var idx = curT ? list.findIndex(function (x) { return x.t.id === curT.t.id; }) : 0;
    if (idx < 0) idx = 0;
    var next = list[(idx + dir + list.length) % list.length];
    GO.state.targetId = next.t.id;
    update();
  }

  // ── 그리기 ──────────────────────────────────────────────────
  function setBars(n) {
    var bars = el.bars.children;
    for (var i = 0; i < bars.length; i++) bars[i].classList.toggle('on', i < n);
  }

  function update() {
    if (!el.dial) return;
    var pos = GO.state.pos;
    var tgt = currentTarget();
    var wrap = el.wrap;

    // 위치를 아직 모를 때
    if (!pos) {
      setStage(null);
      el.stage.textContent = '위치를 기다리는 중';
      el.name.textContent = '???';
      el.dist.textContent = '위치가 잡히면 가장 가까운 국보를 알려 드려요.';
      el.hint.textContent = '';
      el.sil.innerHTML = '';
      setBars(0);
      el.shoot.disabled = true;
      el.sweepSvg.style.setProperty('--sweep', GO.CONFIG.SWEEP_SECONDS.out + 's');
      wrap.className = 'dial-wrap stage-out';
      el.dotG.style.opacity = 0;
      return;
    }
    // 모두 모았을 때
    if (!tgt) {
      el.stage.textContent = '도감 완성!';
      el.name.textContent = '모든 국보를 모았어요';
      el.dist.textContent = '새로운 국보가 추가되면 다시 찾아 주세요.';
      el.hint.textContent = '';
      el.sil.innerHTML = '';
      setBars(0);
      el.shoot.disabled = true;
      el.dotG.style.opacity = 0;
      wrap.className = 'dial-wrap stage-out';
      return;
    }

    var t = tgt.t, radius = GO.geo.alertRadius(t);
    var acc = pos.acc || 0;
    var hd = chooseHeading({ manual: manualHeading, samples: samples, ageMs: Date.now() - lastSensorAt, pos: pos, demo: GO.state.demo });
    heading = hd.deg; headingMode = hd.mode;
    if (cur.targetId !== t.id) { cur.targetId = t.id; cur.stage = null; }   // 대상이 바뀌면 단계를 새로 정한다
    var prev = cur.stage;
    var stage = computeStage(prev, tgt.dist, radius, acc);
    cur.stage = stage;
    if (prev && STAGES.indexOf(stage) > STAGES.indexOf(prev)) onStageUp(stage);

    // 탐지판: 눈금판은 기기 방향만큼 반대로 돌고, 점은 (방위각 − 기기 방향)에 놓인다
    cur.ringAngle = unwrap(cur.ringAngle, -heading);
    el.ring.style.transform = 'rotate(' + cur.ringAngle + 'deg)';
    cur.dotAngle = unwrap(cur.dotAngle, tgt.bearing - heading);
    el.dotG.style.transform = 'rotate(' + cur.dotAngle + 'deg)';
    // 점의 반지름: 가까울수록 중심에 가깝게(로그 눈금)
    var frac = Math.min(1, Math.log(1 + tgt.dist / 40) / Math.log(1 + GO.CONFIG.DETECT.OUT_OF_RANGE / 40));
    el.dotPos.setAttribute('transform', 'translate(0,' + (-(22 + 74 * frac)).toFixed(1) + ')');
    el.dotG.style.opacity = 1;

    setStage(stage);
    el.stage.textContent = STAGE_LABEL[stage];
    el.stage.className = 'det-stage s-' + stage;
    setBars(signalBars(stage, tgt.dist, radius));

    // 이름은 '기운 감지' 단계부터 공개, 그 전에는 가려서 궁금증을 만든다
    var revealed = stage === 'sensed' || stage === 'found';
    el.name.textContent = revealed ? t.name : '???';
    el.sil.innerHTML = GO.art.silhouette(t, revealed ? 'revealed' : 'hidden');
    if (stage === 'out') el.dist.textContent = '가장 가까운 국보까지 ' + GO.geo.fmtDist(tgt.dist);
    else el.dist.textContent = '거리 ' + GO.geo.fmtDist(tgt.dist) + (tgt.manual ? ' · 내가 고른 국보' : '');
    var hint = '';
    if (acc > GO.CONFIG.DETECT.BAD_GPS_ACCURACY) hint = '⚠ 위치 신호가 약해요 (오차 약 ' + Math.round(acc) + 'm). 단계가 올라가지 않을 수 있어요.';
    else if (stage === 'found') hint = '국보 발견! 촬영하세요.';
    else if (stage === 'sensed') hint = '가까워졌어요. ' + GO.geo.fmtDist(Math.max(0, tgt.dist - radius)) + ' 더 가면 발견돼요.';
    else if (stage === 'weak') hint = '약한 기운이 느껴져요. 방향 점을 따라가 보세요.';
    else hint = '탐지판의 점이 있는 방향으로 가 보세요.';
    el.hint.textContent = hint;
    el.hint.classList.toggle('warn', acc > GO.CONFIG.DETECT.BAD_GPS_ACCURACY);
    el.shoot.disabled = stage !== 'found';
    el.shoot.textContent = stage === 'found' ? '📷 촬영하기' : '촬영 (가까이 가면 켜져요)';
    el.autoBtn.hidden = !tgt.manual;
    el.seeMap.hidden = !(stage !== 'out' && tgt.dist <= GO.CONFIG.DETECT.SENSED_MAX);   // 1km 안이면 지도에서 정확한 위치 보기
    showCompassState();
  }

  /** 방향 출처에 맞게 안내 문구·버튼을 바꾼다 */
  function showCompassState() {
    var sensor = headingMode === 'sensor';
    el.compassNote.textContent = sensor ? '🧭 휴대폰 방향 기준 · 오차 ±10~20°'
      : headingMode === 'gps' ? '🚶 걷는 방향 기준' : '위쪽이 북쪽이에요';
    el.compassWarn.hidden = headingMode === 'north';
    el.calibBtn.hidden = !sensor || (manualHeading != null);
    var bad = iosAccuracy != null && (iosAccuracy < 0 || iosAccuracy > GO.CONFIG.COMPASS.IOS_BAD_ACCURACY);
    el.calibBtn.classList.toggle('warn', !!bad);
    el.calibBtn.textContent = bad ? '🧭 나침반 보정이 필요해요' : '🧭 나침반 보정';
  }

  function setStage(stage) {
    var secs = GO.CONFIG.SWEEP_SECONDS[stage || 'out'];
    el.sweepSvg.style.setProperty('--sweep', secs + 's');
    el.wrap.className = 'dial-wrap stage-' + (stage || 'out');
  }

  function onStageUp(stage) {
    if (stage === 'sensed') { vibrate(80); beep(660, 120); }
    if (stage === 'found') { vibrate([200, 100, 200, 100, 400]); beep(880, 200); setTimeout(function () { beep(1175, 260); }, 220); }
  }

  // ── 방향 센서 ──────────────────────────────────────────────
  /**
   * 안드로이드 크롬: deviceorientationabsolute 의 alpha → 휴대폰이 향한 방위 = 360 − alpha (자북 기준)
   * iOS 사파리:      webkitCompassHeading 이 이미 방위(자북 기준)
   * 둘 다 자북 기준이라 toTrueNorth로 진북으로 바꾼 뒤, 최근 값들과 평균 낸다.
   * (휴대폰을 수평에 가깝게 들고 볼 때 가장 정확하다. 세워서 들면 오차가 커질 수 있다.)
   */
  function onOrientation(e) {
    var h = null;
    if (typeof e.webkitCompassHeading === 'number') {
      h = e.webkitCompassHeading;
      if (typeof e.webkitCompassAccuracy === 'number') iosAccuracy = e.webkitCompassAccuracy;
    } else if (e.alpha != null && (e.absolute || e.type === 'deviceorientationabsolute')) h = (360 - e.alpha) % 360;
    if (h == null || isNaN(h)) return;
    var now = Date.now();
    samples.push(toTrueNorth(h));
    if (samples.length > GO.CONFIG.COMPASS.SMOOTH_SAMPLES) samples.shift();
    lastSensorAt = now;
    if (calibView) calibView.update(chooseHeading({ manual: null, samples: samples, ageMs: 0, pos: null, demo: false }).deg);
    if (now - lastUpdateAt < GO.CONFIG.COMPASS.UPDATE_MS) return;    // 화면은 너무 자주 그리지 않는다
    lastUpdateAt = now;
    if (el.compassBtn) el.compassBtn.hidden = true;
    update();
  }

  /** 시연 모드: 방향 센서 대신 슬라이더 값을 쓴다 (null이면 끔) */
  function setManualHeading(deg) { manualHeading = deg; update(); }

  var DIR8 = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
  function dirName(deg) { return DIR8[Math.round(deg / 45) % 8] + ' ' + Math.round(deg) + '°'; }

  /** "휴대폰을 8자로 흔들어 주세요" 안내 창 (센서 보정) */
  function openCalibration() {
    var node = document.createElement('div');
    node.innerHTML =
      '<svg class="calib-fig" viewBox="-110 -60 220 120" aria-hidden="true">' +
      '<path id="figEight" class="path" d="M0,0 C30,-55 95,-55 95,0 C95,55 30,55 0,0 C-30,-55 -95,-55 -95,0 C-95,55 -30,55 0,0 Z"/>' +
      '<circle class="dot" r="7"><animateMotion dur="3s" repeatCount="indefinite"><mpath href="#figEight"/></animateMotion></circle></svg>' +
      '<p><b>휴대폰을 손에 쥐고 허공에 8자(∞)를 그리듯</b> 천천히 3~4번 흔들어 주세요.</p>' +
      '<p class="small muted">자석 케이스, 금속 물체, 전자기기 가까이에서는 방향이 틀어질 수 있어요. 떨어져서 해 보세요.</p>' +
      '<div class="calib-read" id="calibRead">지금 휴대폰이 향한 방향: -</div>' +
      '<p class="small muted">방위가 실제 방향(예: 해가 뜨는 쪽 = 동)과 맞는지 확인해 보세요.</p>';
    var m = GO.ui.modal({ title: '나침반 보정', node: node, actions: [{ label: '다 했어요', cls: 'primary' }], onClose: function () { calibView = null; } });
    var read = node.querySelector('#calibRead');
    calibView = { update: function (deg) { read.textContent = '지금 휴대폰이 향한 방향: ' + dirName(deg); } };
    if (samples.length) calibView.update(circularMean(samples));
    return m;
  }

  function startCompass() {
    if (typeof window.DeviceOrientationEvent === 'undefined') return;
    var DOE = window.DeviceOrientationEvent;
    var attach = function () {
      window.addEventListener('deviceorientationabsolute', onOrientation, true);
      window.addEventListener('deviceorientation', onOrientation, true);
    };
    if (typeof DOE.requestPermission === 'function') {
      // iOS는 사용자가 버튼을 눌러야 권한을 물어볼 수 있다
      needsIOSPermission = true;
      el.compassBtn.hidden = false;
    } else {
      attach();
    }
  }
  function askIOSPermission() {
    window.DeviceOrientationEvent.requestPermission().then(function (r) {
      if (r === 'granted') {
        window.addEventListener('deviceorientation', onOrientation, true);
        el.compassBtn.hidden = true;
      } else {
        el.compassBtn.textContent = '방향 센서가 거부됐어요 (위쪽이 북쪽)';
        el.compassBtn.disabled = true;
      }
    }).catch(function () { el.compassBtn.hidden = true; });
  }

  // ── 초기화 ──────────────────────────────────────────────────
  function init() {
    el.wrap = document.getElementById('dialWrap');
    el.wrap.insertAdjacentHTML('afterbegin', buildDial());
    el.dial = document.getElementById('dial');
    el.ring = document.getElementById('dialRing');
    el.sweepSvg = el.dial;
    el.dotG = document.getElementById('dotG');
    el.dotPos = document.getElementById('dotPos');
    el.stage = document.getElementById('detStage');
    el.name = document.getElementById('detName');
    el.dist = document.getElementById('detDist');
    el.hint = document.getElementById('detHint');
    el.bars = document.getElementById('detBars');
    el.sil = document.getElementById('detSil');
    el.shoot = document.getElementById('btnShoot');
    el.autoBtn = document.getElementById('btnAuto');
    el.compassBtn = document.getElementById('btnCompass');
    el.compassNote = document.getElementById('compassNote');
    el.compassWarn = document.getElementById('compassWarn');
    el.seeMap = document.getElementById('btnSeeMap');
    el.calibBtn = document.getElementById('btnCalib');
    el.bars.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';

    document.getElementById('btnPrev').addEventListener('click', function () { cycleTarget(-1); });
    document.getElementById('btnNext').addEventListener('click', function () { cycleTarget(1); });
    el.autoBtn.addEventListener('click', function () { GO.state.targetId = null; update(); });
    el.compassBtn.addEventListener('click', askIOSPermission);
    el.calibBtn.addEventListener('click', openCalibration);
    el.seeMap.addEventListener('click', function () {
      var tg = currentTarget();
      if (tg) GO.map.setFocus(tg.t);
      GO.app.showTab('map');
    });

    // 시연 모드: 방향 센서가 없는 노트북에서도 탐지판이 도는 모습을 볼 수 있게 슬라이더로 흉내 낸다
    var chk = document.getElementById('chkFakeHeading'), rng = document.getElementById('rngHeading'), lbl = document.getElementById('lblHeading');
    function applyFake() {
      rng.disabled = !chk.checked;
      lbl.textContent = dirName(+rng.value);
      setManualHeading(chk.checked ? +rng.value : null);
    }
    chk.addEventListener('change', applyFake);
    rng.addEventListener('input', applyFake);

    // 센서가 멈추면(3초 넘게 값이 없으면) 안내가 '위쪽이 북쪽'으로 돌아가도록 가끔 확인
    setInterval(function () {
      var hd = chooseHeading({ manual: manualHeading, samples: samples, ageMs: Date.now() - lastSensorAt, pos: GO.state.pos, demo: GO.state.demo });
      if (hd.mode !== headingMode) update();
    }, 2000);
    el.shoot.addEventListener('click', function () { GO.app.showTab('capture'); });

    // 좌우로 쓸어 넘기면 다음으로 가까운 국보
    var x0 = null;
    el.wrap.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    el.wrap.addEventListener('touchend', function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) cycleTarget(dx < 0 ? 1 : -1);
    }, { passive: true });

    startCompass();
    GO.bus.on('position', update);
    GO.bus.on('collection', update);
    update();
  }

  GO.detector = {
    init: init, update: update, computeStage: computeStage, signalBars: signalBars,
    circularMean: circularMean, toTrueNorth: toTrueNorth, chooseHeading: chooseHeading, setManualHeading: setManualHeading,
    currentTarget: currentTarget, uncollectedSorted: uncollectedSorted, vibrate: vibrate, beep: beep,
    STAGES: STAGES, STAGE_LABEL: STAGE_LABEL
  };
})(globalThis.GO = globalThis.GO || {});
