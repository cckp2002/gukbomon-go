/* ============================================================
 * ui.js — 화면 도우미: 토스트, 모달, 확인 창, 낙관 찍기, 마패 연출, 알림 배너
 * ============================================================ */
(function (GO) {
  'use strict';
  var esc = function (s) { return GO.util.esc(s); };

  function toast(msg, ms) {
    var box = document.getElementById('toasts');
    var d = document.createElement('div');
    d.className = 'toast'; d.textContent = msg;
    box.appendChild(d);
    setTimeout(function () { d.classList.add('out'); setTimeout(function () { d.remove(); }, 400); }, ms || 3200);
  }

  /**
   * 모달 창. opts = { title, html | node, actions:[{label, cls, onClick(close)}], wide }
   * 바깥을 누르거나 Esc를 눌러도 닫힌다.
   */
  function modal(opts) {
    var ov = document.createElement('div');
    ov.className = 'overlay';
    var box = document.createElement('div');
    box.className = 'modal' + (opts.wide ? ' wide' : '');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    var head = opts.title ? '<div class="modal-head"><h2>' + esc(opts.title) + '</h2><button class="icon-btn" data-x aria-label="닫기">✕</button></div>' : '';
    box.innerHTML = head + '<div class="modal-body"></div>' + (opts.actions ? '<div class="modal-actions"></div>' : '');
    var body = box.querySelector('.modal-body');
    if (opts.node) body.appendChild(opts.node); else body.innerHTML = opts.html || '';
    ov.appendChild(box);
    document.body.appendChild(ov);
    var closed = false;
    function close() {
      if (closed) return; closed = true;
      document.removeEventListener('keydown', onKey);
      ov.remove();
      if (opts.onClose) opts.onClose();
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    ov.addEventListener('mousedown', function (e) { if (e.target === ov && !opts.persist) close(); });
    var x = box.querySelector('[data-x]'); if (x) x.addEventListener('click', close);
    if (opts.actions) {
      var bar = box.querySelector('.modal-actions');
      opts.actions.forEach(function (a) {
        var b = document.createElement('button');
        b.className = 'btn ' + (a.cls || ''); b.textContent = a.label;
        b.addEventListener('click', function () { if (a.onClick) a.onClick(close); else close(); });
        bar.appendChild(b);
      });
    }
    return { close: close, el: box, body: body };
  }

  function confirmBox(msg, okLabel, danger) {
    return new Promise(function (resolve) {
      var done = false;
      var m = modal({
        title: '확인', html: '<p class="confirm-msg">' + esc(msg).replace(/\n/g, '<br>') + '</p>',
        actions: [
          { label: '취소', onClick: function (c) { done = true; c(); resolve(false); } },
          { label: okLabel || '확인', cls: danger ? 'danger' : 'primary', onClick: function (c) { done = true; c(); resolve(true); } }
        ],
        onClose: function () { if (!done) resolve(false); }
      });
    });
  }

  /** 낙관 찍기: 붉은 도장이 화면 가운데에 '쿵' 찍히고 진동한다 */
  function stamp(text) {
    return new Promise(function (resolve) {
      var layer = document.getElementById('stampLayer');
      layer.innerHTML = '<div class="seal"><span>' + esc(text || '國寶') + '</span></div>';
      layer.hidden = false;
      layer.classList.remove('go'); void layer.offsetWidth; layer.classList.add('go');
      setTimeout(function () { GO.detector.vibrate([60, 40, 140]); }, 330);   // 도장이 닿는 순간
      setTimeout(function () { layer.hidden = true; layer.innerHTML = ''; resolve(); }, 1700);
    });
  }

  /** 마패 획득 연출: 마패가 화면 가운데로 날아와 마패첩에 꽂힌다 (낙관보다 크게) */
  function mapaeCeremony(region) {
    return new Promise(function (resolve) {
      var layer = document.getElementById('mapaeLayer');
      var b = region.badge;
      layer.innerHTML = '<div class="mapae-fly">' + GO.art.mapae(b.horses, b.color, b.name, false) + '</div>' +
        '<div class="mapae-text">' + esc(b.name) + ' 획득!</div><div class="mapae-sub">팔도 마패첩에 꽂았어요</div>';
      layer.hidden = false;
      layer.classList.remove('go'); void layer.offsetWidth; layer.classList.add('go');
      GO.detector.vibrate([100, 60, 100, 60, 300]);
      GO.detector.beep(784, 160); setTimeout(function () { GO.detector.beep(988, 160); }, 180); setTimeout(function () { GO.detector.beep(1319, 320); }, 360);
      var end = function () { layer.hidden = true; layer.innerHTML = ''; layer.removeEventListener('click', end); resolve(); };
      layer.addEventListener('click', end);
      setTimeout(end, 3600);
    });
  }

  /** 상단 알림 배너 (근처 국보) */
  var bannerTimer = null;
  function banner(html, onClick, ms) {
    var b = document.getElementById('alertBanner');
    b.innerHTML = html; b.hidden = false;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    b.onclick = function () { b.hidden = true; if (onClick) onClick(); };
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { b.hidden = true; }, ms || 9000);
  }

  /** 도감 카드용 날짜 */
  function fmtDate(iso) {
    try { var d = new Date(iso); return d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate(); } catch (e) { return ''; }
  }

  /** 국보 정보 카드(상세) HTML — 도감 상세, 수집 직후 카드에서 함께 쓴다 */
  function treasureInfoHtml(t) {
    var rec = GO.collection.get(t.id);
    var photo = rec && GO.collection.photoUrl(t.id);
    var method = rec ? (rec.method === 'photo' ? '사진 인증' : '위치 인증') : '';
    var oldNo = t.oldNumber ? '국보 (구 지정번호 ' + esc(t.oldNumber) + ')' : '국보';
    var verified = t.verified ? '' : '<p class="small muted">※ 이 설명은 교사 검수 전 초안이에요.</p>';
    return '<div class="info-card">' +
      (photo ? '<img class="info-photo" src="' + photo + '" alt="내가 찍은 ' + esc(t.name) + ' 사진">'
        : '<div class="info-sil">' + GO.art.silhouette(t) + '</div>') +
      '<h3>' + esc(t.name) + '</h3>' +
      '<p class="small muted">' + oldNo + ' · ' + esc(t.era || '시대 미상') + ' · ' + esc(t.category || '') + '</p>' +
      '<p>' + esc(t.shortDesc || '설명 준비 중이에요.') + '</p>' +
      (t.lookFor ? '<p class="lookfor"><b>👀 현장에서 볼 점</b><br>' + esc(t.lookFor) + '</p>' : '') +
      '<p class="small muted">📍 ' + esc(t.place || '') + (t.address ? ' · ' + esc(t.address) : '') + '</p>' +
      (rec ? '<p class="small"><b>수집:</b> ' + fmtDate(rec.date) + ' · ' + method + '</p>' : '') +
      (t.locationType === 'museum' && t.onDisplay == null ? '<p class="small muted">박물관·사찰 소장품은 전시 상황에 따라 볼 수 없을 수 있어요.</p>' : '') +
      verified +
      '<p class="small muted">출처: ' + esc(t.source || '국가유산청 국가유산포털') + '</p></div>';
  }

  GO.ui = { toast: toast, modal: modal, confirm: confirmBox, stamp: stamp, mapaeCeremony: mapaeCeremony, banner: banner, fmtDate: fmtDate, treasureInfoHtml: treasureInfoHtml };
})(globalThis.GO = globalThis.GO || {});
