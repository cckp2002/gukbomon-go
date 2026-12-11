/* ============================================================
 * book.js — 국보 도감 화면 (탁본 카드)
 *  미수집 = 흐릿한 회색 탁본 실루엣(국보 이름만 보임)
 *  수집   = 내가 찍은 사진 카드 + 수집 날짜 + 인증 방식(사진 인증 / 위치 인증)
 * ============================================================ */
(function (GO) {
  'use strict';
  var esc = function (s) { return GO.util.esc(s); };
  var filter = { status: 'all', region: 'all' };

  function card(t) {
    var rec = GO.collection.get(t.id);
    var d = document.createElement('button');
    d.className = 'tcard ' + (rec ? 'got' : 'nope');
    d.setAttribute('aria-label', t.name + (rec ? ' (수집함)' : ' (미수집)'));
    var photo = rec && GO.collection.photoUrl(t.id);
    var art = photo ? '<img src="' + photo + '" alt="">' : '<div class="rub">' + GO.art.silhouette(t) + '</div>';
    d.innerHTML = '<div class="tc-art">' + art + (rec ? '<span class="tc-stamp">' + (rec.method === 'photo' ? '📷' : '📍') + '</span>' : '') + '</div>' +
      '<div class="tc-name">' + esc(t.name) + '</div>' +
      '<div class="tc-sub">' + (rec ? GO.ui.fmtDate(rec.date) + ' · ' + (rec.method === 'photo' ? '사진 인증' : '위치 인증')
        : esc(t.era || '') + ' · ' + (t.photoVerify ? '📷 사진 인증' : '📍 위치 인증')) + '</div>';
    d.addEventListener('click', function () { openDetail(t); });
    return d;
  }

  function openDetail(t) {
    var got = GO.collection.has(t.id);
    var actions = [{ label: '닫기' }];
    if (!got) actions.unshift({ label: '이 국보로 탐지', cls: 'primary', onClick: function (close) { GO.state.targetId = t.id; close(); GO.app.showTab('detector'); } });
    GO.ui.modal({ title: got ? t.name : t.name + ' (미수집)', html: GO.ui.treasureInfoHtml(t), actions: actions });
  }

  function render() {
    var grid = document.getElementById('bookGrid');
    if (!grid) return;
    var all = GO.data.treasures;
    var got = all.filter(function (t) { return GO.collection.has(t.id); }).length;
    document.getElementById('bookCount').innerHTML = '<b>' + got + '</b> / ' + all.length + ' 수집';
    document.getElementById('bookBar').style.width = (all.length ? got / all.length * 100 : 0) + '%';
    var tt = GO.missions.titleFor(got);
    document.getElementById('bookTitle').textContent = tt.name + (tt.next ? ' · 다음 칭호 「' + tt.next + '」까지 ' + tt.remain + '점' : ' · 최고 칭호예요!');

    var list = all.filter(function (t) {
      var has = GO.collection.has(t.id);
      if (filter.status === 'got' && !has) return false;
      if (filter.status === 'no' && has) return false;
      if (filter.region !== 'all' && t.region !== filter.region) return false;
      return true;
    });
    // 수집한 것을 먼저, 그다음 지역·번호 순
    list.sort(function (a, b) { return (GO.collection.has(b.id) ? 1 : 0) - (GO.collection.has(a.id) ? 1 : 0); });
    grid.innerHTML = '';
    if (!list.length) grid.innerHTML = '<p class="muted center">조건에 맞는 국보가 없어요.</p>';
    list.forEach(function (t) { grid.appendChild(card(t)); });
    if (!GO.collection.isPersistent()) {
      document.getElementById('bookWarn').hidden = false;
    } else document.getElementById('bookWarn').hidden = true;
  }

  function init() {
    document.querySelectorAll('#bookFilters [data-status]').forEach(function (b) {
      b.addEventListener('click', function () {
        filter.status = b.dataset.status;
        document.querySelectorAll('#bookFilters [data-status]').forEach(function (x) { x.classList.toggle('on', x === b); });
        render();
      });
    });
    document.querySelectorAll('#bookFilters [data-region]').forEach(function (b) {
      b.addEventListener('click', function () {
        filter.region = b.dataset.region;
        document.querySelectorAll('#bookFilters [data-region]').forEach(function (x) { x.classList.toggle('on', x === b); });
        render();
      });
    });
    GO.bus.on('collection', render);
  }

  GO.book = { init: init, render: render, openDetail: openDetail };
})(globalThis.GO = globalThis.GO || {});
