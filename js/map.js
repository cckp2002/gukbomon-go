/* ============================================================
 * map.js — 지도 화면 (Leaflet + OpenStreetMap, 키 없음)
 * 마커는 기와지붕 모양: 미수집=회색, 수집=적색, 근처(알림 반경 안)=빛나는 애니메이션
 * 지도 하단의 © OpenStreetMap contributors 표시는 그대로 둡니다.
 * ============================================================ */
(function (GO) {
  'use strict';
  var esc = function (s) { return GO.util.esc(s); };
  var map = null, meMarker = null, ready = false, failed = false;
  var markers = [];    // { key, items:[treasure], marker, state }
  var pendingFocus = null;   // 탐지기의 '지도에서 보기'로 열 때 가운데에 놓을 국보

  function ensureLeaflet() {
    if (window.L) return Promise.resolve();
    var css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = GO.CONFIG.CDN.LEAFLET_CSS;
    document.head.appendChild(css);
    return GO.classifier.loadScript(GO.CONFIG.CDN.LEAFLET_JS);
  }

  function stateOf(items) {
    var pos = GO.state.pos;
    var anyNear = false, allGot = true;
    items.forEach(function (t) {
      if (!GO.collection.has(t.id)) {
        allGot = false;
        if (pos && GO.geo.distance(pos.lat, pos.lng, t.lat, t.lng) <= GO.geo.alertRadius(t)) anyNear = true;
      }
    });
    return anyNear ? 'near' : allGot ? 'got' : 'none';
  }

  function iconFor(items, state) {
    var html = GO.art.roofMarker(state);
    if (items.length > 1) html = html.replace('</div>', '<span class="cnt">' + items.length + '</span></div>');
    return L.divIcon({ html: html, className: 'roof-wrap', iconSize: [36, 31], iconAnchor: [18, 28], popupAnchor: [0, -26] });
  }

  function popupNode(items) {
    var box = document.createElement('div');
    box.className = 'pop';
    var pos = GO.state.pos;
    items.forEach(function (t) {
      var got = GO.collection.has(t.id);
      var d = pos ? GO.geo.fmtDist(GO.geo.distance(pos.lat, pos.lng, t.lat, t.lng)) : '';
      var row = document.createElement('div');
      row.className = 'pop-row';
      row.innerHTML = '<b>' + esc(t.name) + '</b>' +
        '<div class="small muted">' + esc(t.era || '') + ' · ' + esc(t.category || '') + (d ? ' · 내 위치에서 ' + d : '') + '</div>' +
        (items.length === 1 ? '<p class="small">' + esc(t.shortDesc || '') + '</p>' : '') +
        '<div class="small">' + (got ? '✅ 수집함' : '⬜ 아직 못 모음') + (t.photoVerify ? ' · 📷 사진 인증 가능' : ' · 📍 위치 인증') + '</div>';
      if (!got) {
        var b = document.createElement('button');
        b.className = 'btn small primary'; b.textContent = '이 국보로 탐지';
        b.addEventListener('click', function () {
          GO.state.targetId = t.id; map.closePopup(); GO.app.showTab('detector');
        });
        row.appendChild(b);
      }
      box.appendChild(row);
    });
    return box;
  }

  function build() {
    var c = GO.CONFIG.MAP_DEFAULT;
    map = L.map('map', { zoomControl: true }).setView([c.lat, c.lng], c.zoom);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    // 같은 좌표의 국보(예: 박물관 유물)는 마커 하나로 묶어 숫자를 붙인다
    var groups = {};
    GO.data.treasures.forEach(function (t) {
      var k = t.lat.toFixed(4) + ',' + t.lng.toFixed(4);
      (groups[k] = groups[k] || []).push(t);
    });
    Object.keys(groups).forEach(function (k) {
      var items = groups[k], st = stateOf(items);
      var m = L.marker([items[0].lat, items[0].lng], { icon: iconFor(items, st), title: items.length > 1 ? (items[0].place || '') + ' 외' : items[0].name });
      m.bindPopup(function () { return popupNode(items); }, { maxWidth: 270 });
      m.addTo(map);
      markers.push({ items: items, marker: m, state: st });
    });

    // 시연 모드: 지도를 길게 누르면(Leaflet의 contextmenu) 그 곳으로 내 위치를 옮긴다
    map.on('contextmenu', function (e) {
      if (!GO.state.demo) { GO.ui.toast('시연 모드에서만 지도를 길게 눌러 위치를 정할 수 있어요.'); return; }
      GO.demo.setAutoWalk(false);
      GO.state.targetId = null;
      GO.demo.setPosition(e.latlng.lat, e.latlng.lng);
      GO.ui.toast('가상 위치를 옮겼어요.');
    });
    ready = true;
    refresh();
  }

  /** 마커 모양과 내 위치 표시를 최신 상태로 */
  function refresh() {
    if (!ready) return;
    markers.forEach(function (m) {
      var st = stateOf(m.items);
      if (st !== m.state) { m.state = st; m.marker.setIcon(iconFor(m.items, st)); }
    });
    var pos = GO.state.pos;
    if (pos) {
      if (!meMarker) {
        meMarker = L.circleMarker([pos.lat, pos.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#1F6FB2', fillOpacity: 1 }).addTo(map);
        meMarker.bindTooltip('내 위치');
      } else meMarker.setLatLng([pos.lat, pos.lng]);
    }
  }

  function enter() {
    var box = document.getElementById('map');
    if (failed) return;
    if (!ready) {
      box.innerHTML = '<p class="map-msg">지도를 불러오는 중…</p>';
      ensureLeaflet().then(function () { box.innerHTML = ''; build(); setTimeout(function () { map.invalidateSize(); fit(); applyFocus(); }, 50); })
        .catch(function () {
          failed = true;
          box.innerHTML = '<p class="map-msg">지도를 불러오지 못했어요.<br>인터넷 연결을 확인해 주세요. (탐지기와 도감은 그대로 쓸 수 있어요.)</p>';
        });
    } else {
      setTimeout(function () { map.invalidateSize(); applyFocus(); }, 50);
    }
  }

  /** 탐지기에서 넘어온 국보를 지도 가운데에 놓고 요약 창을 연다 */
  function setFocus(t) { pendingFocus = t; }
  function applyFocus() {
    if (!ready || !pendingFocus) return;
    var t = pendingFocus; pendingFocus = null;
    map.setView([t.lat, t.lng], 17);
    markers.forEach(function (m) { if (m.items.indexOf(t) >= 0) m.marker.openPopup(); });
  }

  /** 처음 열 때: 내 위치가 있으면 내 위치로, 없으면 경주 */
  function fit() {
    var pos = GO.state.pos;
    if (pos) map.setView([pos.lat, pos.lng], 13);
  }
  function locate() {
    var pos = GO.state.pos;
    if (!map || !pos) { GO.ui.toast('아직 내 위치를 몰라요.'); return; }
    map.setView([pos.lat, pos.lng], Math.max(map.getZoom(), 14));
  }

  GO.map = { enter: enter, refresh: refresh, locate: locate, setFocus: setFocus };
  GO.bus.on('position', refresh);
  GO.bus.on('collection', refresh);
})(globalThis.GO = globalThis.GO || {});
