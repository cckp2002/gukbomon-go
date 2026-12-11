/* ============================================================
 * board.js — 미션·추천 화면: 팔도 마패첩, 관문 진행, 관문 시험, 일반 미션, 칭호, 다음 탐방지 추천
 * (규칙 자체는 missions.js · regions.js · recommend.js에 있고, 여기서는 보여 주기만 한다)
 * ============================================================ */
(function (GO) {
  'use strict';
  var esc = function (s) { return GO.util.esc(s); };
  var $ = function (id) { return document.getElementById(id); };

  // ── 팔도 마패첩 ────────────────────────────────────────────
  function renderBook() {
    var box = $('mapaeBook');
    box.innerHTML = '';
    GO.regions.list().forEach(function (r) {
      var b = r.badge;
      var d = document.createElement('button');
      d.className = 'mapae-slot';
      if (r.status !== 'open') {
        d.classList.add('locked');
        d.innerHTML = '<div class="m-art">' + GO.art.mapae(b.horses, b.color, b.name.replace(' 마패', ''), true) + '</div><div class="m-name">' + esc(r.name) + '</div><div class="m-sub">🔒 준비 중</div>';
        d.addEventListener('click', function () { GO.ui.toast('「' + r.name + '」은 다음 업데이트에서 열립니다.'); });
      } else {
        var s = GO.regions.gateStatus(r);
        d.classList.add(s.passed ? 'owned' : 'progress');
        d.innerHTML = '<div class="m-art">' + GO.art.mapae(b.horses, b.color, b.name.replace(' 마패', ''), false) + '</div><div class="m-name">' + esc(r.name) + '</div>' +
          '<div class="m-sub">' + (s.passed ? '✅ 마패 획득' : s.examOpen ? '🚪 시험 열림!' : '진행 중 ' + s.reqDone + '/' + s.reqTotal) + '</div>';
        d.addEventListener('click', function () {
          document.getElementById('gate-' + r.id).scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
      box.appendChild(d);
    });
  }

  // ── 관문 진행 ──────────────────────────────────────────────
  function renderGates() {
    var box = $('gateList');
    box.innerHTML = '';
    GO.regions.open().forEach(function (r) {
      var s = GO.regions.gateStatus(r);
      var d = document.createElement('div');
      d.className = 'card gate'; d.id = 'gate-' + r.id;
      var pct = Math.round(((s.reqDone / s.reqTotal) * 0.5 + Math.min(1, s.regionCount / s.minCount) * 0.5) * 100);
      var h = '<h3>🚪 ' + esc(r.name) + (s.passed ? ' <span class="ok-chip">마패 획득</span>' : '') + '</h3><p class="small muted">' + esc(r.intro || '') + '</p>';
      h += '<ul class="req">';
      s.required.forEach(function (x) { h += '<li class="' + (x.got ? 'done' : '') + '">' + (x.got ? '✅' : '⬜') + ' ' + esc(x.t.name) + '</li>'; });
      h += '</ul><p class="small">' + esc(r.name.replace(' 관문', '')) + ' 국보 수집 <b>' + s.regionCount + '</b> / ' + s.minCount + '점 이상</p>';
      h += '<div class="bar"><i style="width:' + (s.passed ? 100 : pct) + '%"></i></div>';
      d.innerHTML = h;
      if (s.examOpen) {
        var b = document.createElement('button');
        b.className = 'btn primary big'; b.textContent = '📜 관문 시험 보기';
        b.addEventListener('click', function () { startExam(r.id); });
        d.appendChild(b);
      } else if (!s.passed) {
        var p = document.createElement('p'); p.className = 'small muted'; p.textContent = '조건을 모두 채우면 관문 시험이 열려요.';
        d.appendChild(p);
      }
      box.appendChild(d);
    });
  }

  // ── 관문 시험 ──────────────────────────────────────────────
  function startExam(regionId) {
    var region = GO.regions.list().filter(function (r) { return r.id === regionId; })[0];
    var qs = GO.regions.drawQuiz(regionId);
    if (!qs.length) { GO.ui.toast('출제할 문항이 아직 없어요.'); return; }
    var answers = [], idx = 0;
    var m = GO.ui.modal({ title: region.name + ' 시험', html: '', persist: true });
    var body = m.body;

    function showQ() {
      var q = qs[idx];
      var h = '<div class="small muted">문제 ' + (idx + 1) + ' / ' + qs.length + ' · ' + GO.CONFIG.QUIZ_PASS + '문제 이상 맞히면 통과</div>' +
        '<h3 class="q-text">' + esc(q.question) + '</h3><div class="choices">';
      q.choices.forEach(function (c, i) { h += '<button class="choice" data-i="' + i + '">' + (i + 1) + '. ' + esc(c) + '</button>'; });
      body.innerHTML = h + '</div><div id="qFeed"></div>';
      body.querySelectorAll('.choice').forEach(function (b) {
        b.addEventListener('click', function () {
          var i = +b.dataset.i;
          answers[idx] = i;
          body.querySelectorAll('.choice').forEach(function (x) {
            x.disabled = true;
            if (+x.dataset.i === q.answer) x.classList.add('right');
            else if (x === b) x.classList.add('wrong');
          });
          var ok = i === q.answer;
          var f = document.getElementById('qFeed');
          f.innerHTML = '<p class="feed ' + (ok ? 'ok' : 'no') + '">' + (ok ? '⭕ 정답!' : '❌ 아쉬워요.') + '</p>' + (ok ? '' : '<p class="small">' + esc(q.explanation) + '</p>') +
            '<button class="btn primary" id="qNext">' + (idx + 1 < qs.length ? '다음 문제' : '결과 보기') + '</button>';
          document.getElementById('qNext').addEventListener('click', function () {
            idx++;
            if (idx < qs.length) showQ(); else showResult();
          });
        });
      });
    }

    function showResult() {
      var g = GO.regions.grade(qs, answers);
      if (g.passed) {
        body.innerHTML = '<div class="exam-pass"><div class="big-emoji">🎉</div><h3>통과! (' + g.correct + ' / ' + g.total + ')</h3><p>' + esc(region.badge.name) + '를 받으러 가요.</p></div>';
        var a = document.createElement('button'); a.className = 'btn primary big'; a.textContent = '마패 받기';
        a.addEventListener('click', function () {
          m.close();
          GO.regions.award(regionId).then(function () {
            GO.bus.emit('collection');
            return GO.ui.mapaeCeremony(region);
          }).then(render);
        });
        body.appendChild(a);
      } else {
        var h = '<div class="exam-fail"><h3>아쉬워요 (' + g.correct + ' / ' + g.total + ')</h3><p>' + g.need + '문제 이상 맞혀야 통과예요. 해설을 읽고 다시 도전해 보세요!</p>';
        qs.forEach(function (q, i) {
          if (answers[i] !== q.answer) h += '<div class="wrong-note"><b>' + esc(q.question) + '</b><br>정답: ' + esc(q.choices[q.answer]) + '<br><span class="small">' + esc(q.explanation) + '</span></div>';
        });
        body.innerHTML = h + '</div>';
        var r = document.createElement('button'); r.className = 'btn primary big'; r.textContent = '다시 도전 (새 문제)';
        r.addEventListener('click', function () { m.close(); startExam(regionId); });
        body.appendChild(r);
      }
    }
    showQ();
  }

  // ── 일반 미션 ──────────────────────────────────────────────
  function renderMissions(ev) {
    var box = $('missionList');
    box.innerHTML = '';
    ev.forEach(function (m) {
      var li = document.createElement('div');
      li.className = 'mission' + (m.done ? ' done' : '');
      var pct = Math.round(m.cur / m.total * 100);
      li.innerHTML = '<div class="m-head"><b>' + (m.done ? '🏅 ' : '') + esc(m.mission.name) + '</b><span class="small">' + m.cur + ' / ' + m.total + '</span></div>' +
        '<div class="small muted">' + esc(m.mission.desc) + '</div><div class="bar"><i style="width:' + pct + '%"></i></div>';
      box.appendChild(li);
    });
  }

  // ── 칭호 ───────────────────────────────────────────────────
  function renderTitles(count) {
    var T = GO.CONFIG.TITLES, cur = GO.missions.titleFor(count);
    var h = '';
    T.forEach(function (t, i) {
      var range = t.min + (T[i + 1] ? '~' + (T[i + 1].min - 1) : '점 이상');
      h += '<li class="' + (i === cur.index ? 'now' : i < cur.index ? 'past' : '') + '"><b>' + esc(t.name) + '</b> <span class="small muted">' + range + (T[i + 1] ? '점' : '') + '</span></li>';
    });
    $('titleSteps').innerHTML = h;
  }

  // ── 추천 ───────────────────────────────────────────────────
  function renderRecommend(ev) {
    var box = $('recoList');
    box.innerHTML = '';
    var got = {};
    GO.collection.ids().forEach(function (id) { got[id] = true; });
    var gates = GO.regions.open().map(GO.regions.gateStatus);
    var rec = GO.recommend({ treasures: GO.data.treasures, got: got, pos: GO.state.pos, missions: ev, gates: gates });
    if (!rec.length) { box.innerHTML = '<p class="muted">추천할 국보가 없어요. 모두 모았거나, 전시 중이 아닌 유물만 남았어요.</p>'; return; }
    rec.forEach(function (x, i) {
      var d = document.createElement('button');
      d.className = 'reco';
      d.innerHTML = '<span class="reco-n">' + (i + 1) + '</span><span class="reco-sil">' + GO.art.silhouette(x.t) + '</span>' +
        '<span class="reco-body"><b>' + esc(x.t.name) + '</b><br><span class="small">' + esc(x.sentence) + '</span></span>';
      d.addEventListener('click', function () { GO.state.targetId = x.t.id; GO.ui.toast('탐지 대상으로 지정했어요.'); GO.app.showTab('detector'); });
      box.appendChild(d);
    });
    if (!GO.state.pos) box.insertAdjacentHTML('beforeend', '<p class="small muted">내 위치를 알면 거리도 함께 알려 드려요.</p>');
  }

  function render() {
    if (!GO.data.loaded) return;
    var got = {};
    GO.collection.ids().forEach(function (id) { got[id] = true; });
    var ev = GO.missions.evaluate(GO.data.treasures, got);
    renderBook(); renderGates(); renderMissions(ev); renderTitles(GO.collection.count()); renderRecommend(ev);
  }

  function init() {
    GO.bus.on('collection', render);
    GO.bus.on('position', function () { if (GO.app.currentTab() === 'mission') render(); });
  }

  GO.board = { init: init, render: render, startExam: startExam };
})(globalThis.GO = globalThis.GO || {});
