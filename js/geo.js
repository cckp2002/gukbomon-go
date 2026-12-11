/* ============================================================
 * geo.js — 위치 추적, 거리·방위 계산, 근처 알림 (AI ① 규칙)
 * 위치 정보는 이 기기 안에서 거리 계산에만 쓰고 어디로도 보내지 않습니다.
 * ============================================================ */
(function (GO) {
  'use strict';

  var R_EARTH = 6371000; // 지구 반지름(m)
  var rad = function (d) { return d * Math.PI / 180; };
  var deg = function (r) { return r * 180 / Math.PI; };

  /** 하버사인 공식: 두 지점 사이의 거리(m) */
  function distance(lat1, lng1, lat2, lng2) {
    var dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R_EARTH * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  /** 방위각: 내 위치에서 대상이 있는 방향 (북쪽 0°, 시계 방향 0~360°) */
  function bearing(lat1, lng1, lat2, lng2) {
    var dLng = rad(lng2 - lng1);
    var y = Math.sin(dLng) * Math.cos(rad(lat2));
    var x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) -
      Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(dLng);
    return (deg(Math.atan2(y, x)) + 360) % 360;
  }

  /** 한 지점에서 방위·거리만큼 떨어진 곳의 좌표 (시연 모드의 '가상 걷기', '근처로 이동'에 사용) */
  function destination(lat, lng, bearingDeg, meters) {
    var d = meters / R_EARTH, b = rad(bearingDeg), p1 = rad(lat), l1 = rad(lng);
    var p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
    var l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return { lat: deg(p2), lng: ((deg(l2) + 540) % 360) - 180 };
  }

  /** 이 국보의 알림 반경(m) */
  function alertRadius(t) {
    return GO.CONFIG.ALERT_RADIUS[t.locationType] || GO.CONFIG.ALERT_RADIUS.outdoor;
  }

  /** 모든 국보까지의 거리를 계산해 가까운 순으로 돌려준다 */
  function withDistances(treasures, pos) {
    return treasures.map(function (t) {
      return {
        t: t,
        dist: distance(pos.lat, pos.lng, t.lat, t.lng),
        bearing: bearing(pos.lat, pos.lng, t.lat, t.lng)
      };
    }).sort(function (a, b) { return a.dist - b.dist; });
  }

  /** 거리를 사람이 읽기 좋게: 320m, 4.2km */
  function fmtDist(m) {
    if (m < 1000) return Math.round(m / 10) * 10 + 'm';
    return (m / 1000).toFixed(m < 10000 ? 1 : 0) + 'km';
  }

  // ── 근처 알림(6-1) ─────────────────────────────────────────
  // inside: 지금 알림 반경 안에 있는 국보 id 집합. 밖에 있다가 '처음 들어올 때'만 알린다.
  var inside = {};
  var lastAlertAt = {};   // 국보 id → 마지막 알림 시각(ms). 30분 안에는 다시 알리지 않는다.

  function loadCooldown() {
    try { lastAlertAt = JSON.parse(localStorage.getItem('gg.alertAt') || '{}'); } catch (e) { lastAlertAt = {}; }
  }
  function saveCooldown() {
    try { localStorage.setItem('gg.alertAt', JSON.stringify(lastAlertAt)); } catch (e) { /* 저장 실패해도 앱은 계속 */ }
  }

  /**
   * 위치가 갱신될 때마다 호출. 새로 반경 안에 들어온(그리고 아직 못 모은) 국보 목록을 돌려준다.
   * isCollected(id), now(ms)는 바깥에서 넣어 주어 테스트하기 쉽게 했다.
   */
  function checkNearby(treasures, pos, isCollected, now, useCooldownStore) {
    var fresh = [];
    var cool = GO.CONFIG.ALERT_COOLDOWN_MIN * 60000;
    treasures.forEach(function (t) {
      var d = distance(pos.lat, pos.lng, t.lat, t.lng);
      var inR = d <= alertRadius(t);
      var was = !!inside[t.id];
      inside[t.id] = inR;
      if (inR && !was && !isCollected(t.id)) {
        if (!lastAlertAt[t.id] || now - lastAlertAt[t.id] >= cool) {
          lastAlertAt[t.id] = now;
          fresh.push({ t: t, dist: d });
        }
      }
    });
    if (fresh.length && useCooldownStore) saveCooldown();
    return fresh;
  }
  function resetAlerts(clearCooldown) {
    inside = {};
    if (clearCooldown) lastAlertAt = {};
  }

  // ── 위치 추적 ──────────────────────────────────────────────
  var watchId = null;
  var geoStatus = { state: 'idle', message: '' }; // idle | waiting | ok | denied | unsupported | error

  /** 실제 GPS 추적 시작. 위치가 들어올 때마다 GO.bus 'rawpos' 이벤트가 발생한다(앱이 받아서 'position'으로 다시 알린다). */
  function startWatch() {
    if (watchId !== null) return;
    if (!('geolocation' in navigator)) {
      geoStatus = { state: 'unsupported', message: '이 브라우저는 위치 기능을 지원하지 않아요. 시연 모드를 써 보세요.' };
      GO.bus.emit('geostatus', geoStatus);
      return;
    }
    geoStatus = { state: 'waiting', message: '위치를 찾는 중이에요…' };
    GO.bus.emit('geostatus', geoStatus);
    try {
      watchId = navigator.geolocation.watchPosition(function (p) {
        geoStatus = { state: 'ok', message: '' };
        GO.bus.emit('geostatus', geoStatus);
        GO.bus.emit('rawpos', { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy || 0, heading: p.coords.heading, speed: p.coords.speed, source: 'gps' });
      }, function (err) {
        var denied = err && err.code === 1;
        geoStatus = {
          state: denied ? 'denied' : 'error',
          message: denied ? '위치 권한이 꺼져 있어요. 브라우저 주소창의 자물쇠에서 허용하거나, 시연 모드로 둘러보세요.'
            : '위치를 가져오지 못했어요. 잠시 뒤 다시 시도하거나 시연 모드를 써 보세요.'
        };
        GO.bus.emit('geostatus', geoStatus);
      }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    } catch (e) {
      geoStatus = { state: 'error', message: '위치를 시작하지 못했어요.' };
      GO.bus.emit('geostatus', geoStatus);
    }
  }
  function stopWatch() {
    if (watchId !== null) { try { navigator.geolocation.clearWatch(watchId); } catch (e) { } }
    watchId = null;
  }

  GO.geo = {
    distance: distance, bearing: bearing, destination: destination, alertRadius: alertRadius,
    withDistances: withDistances, fmtDist: fmtDist,
    checkNearby: checkNearby, resetAlerts: resetAlerts, loadCooldown: loadCooldown,
    startWatch: startWatch, stopWatch: stopWatch,
    getStatus: function () { return geoStatus; },
    setStatus: function (s) { geoStatus = s; GO.bus.emit('geostatus', s); }
  };

  /* 아주 작은 이벤트 버스: 모듈끼리 서로 직접 부르지 않고 소식만 주고받는다 */
  if (!GO.bus) {
    var handlers = {};
    GO.bus = {
      on: function (name, fn) { (handlers[name] = handlers[name] || []).push(fn); },
      emit: function (name, data) {
        (handlers[name] || []).forEach(function (fn) {
          try { fn(data); } catch (e) { console.error('[bus:' + name + ']', e); }
        });
      }
    };
  }
})(globalThis.GO = globalThis.GO || {});
