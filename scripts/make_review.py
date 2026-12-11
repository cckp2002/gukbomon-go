"""교사 검수용 웹 페이지(docs/검수표.html)를 만든다.   실행:  python scripts/make_review.py
- 국보 33건의 쉬운 설명·관찰 포인트(초안)와 API 원문을 나란히 보여 주고, 그 자리에서 고칠 수 있다.
- 퀴즈 문항과 정답을 보여 주고, 경주 관문 지정 국보를 고를 수 있다.
- 맨 아래 [검수 결과 만들기]를 누르면 고친 내용이 글로 정리되어, 복사해서 Claude에게 전달하면 파일에 반영된다.
- 이 페이지는 인터넷 없이 파일로 열어도 동작하며, 진행 상황은 이 브라우저에만 저장된다(localStorage).
"""
import json, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
def load(p): return json.load(open(os.path.join(ROOT, p), encoding='utf-8'))

treasures = load('data/treasures.json')
quiz = load('data/quiz.json')
regions = load('data/regions.json')
gate_ids = next(r['gate']['requiredIds'] for r in regions if r['id'] == 'gyeongju')

data = {
    'treasures': [{k: t.get(k) for k in ('id', 'name', 'nameHanja', 'oldNumber', 'category', 'era', 'eraRaw', 'region', 'locationType',
                                         'place', 'onDisplay', 'shortDesc', 'lookFor', 'unit', 'officialDescription', 'photoVerify', 'verified')} for t in treasures],
    'quiz': quiz,
    'gateIds': gate_ids,
}
blob = json.dumps(data, ensure_ascii=False).replace('</', '<\\/')

HTML = r'''<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>국보몬 GO 검수표</title>
<style>
 body { font-family: system-ui, "Malgun Gothic", sans-serif; background: #FAF6EE; color: #2B2B2B; margin: 0; line-height: 1.55; }
 header { position: sticky; top: 0; background: #1F6FB2; color: #fff; padding: 8px 16px; z-index: 5; display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
 header h1 { font-size: 1.05rem; margin: 0; } header .grow { flex: 1; }
 header a, header button { color: #fff; background: rgba(255,255,255,.18); border: 0; border-radius: 8px; padding: 5px 12px; font: inherit; cursor: pointer; text-decoration: none; }
 main { max-width: 960px; margin: 0 auto; padding: 12px 14px 80px; }
 .guide { background: #fff; border: 1px solid #e3d9c4; border-radius: 12px; padding: 10px 16px; }
 .guide li { margin: 2px 0; }
 h2 { border-left: 6px solid #D2382F; padding-left: 10px; margin: 28px 0 10px; }
 .card { background: #fff; border: 1px solid #e3d9c4; border-radius: 12px; padding: 12px 16px; margin: 12px 0; }
 .card.done { border-color: #2E8B6E; background: #f3faf6; }
 .head { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: baseline; }
 .head b { font-size: 1.1rem; } .hanja { color: #777; font-size: .85rem; }
 .tag { font-size: .75rem; padding: 1px 8px; border-radius: 99px; background: #eee; }
 .tag.photo { background: #dcebf7; color: #1F6FB2; } .tag.gate { background: #fbe3a8; } .tag.mus { background: #eadff5; }
 label.f { display: block; font-weight: 700; font-size: .85rem; margin: 10px 0 2px; color: #555; }
 textarea, input[type=text], select { width: 100%; box-sizing: border-box; font: inherit; padding: 6px 8px; border: 1px solid #cdbf9f; border-radius: 8px; background: #fffdf8; }
 textarea { min-height: 3.2em; resize: vertical; }
 textarea.changed, input.changed, select.changed { background: #fff4c9; border-color: #F2B630; }
 details { margin-top: 8px; background: #f6f1e5; border-radius: 8px; padding: 6px 10px; }
 details summary { cursor: pointer; font-weight: 700; font-size: .85rem; }
 details p { margin: 6px 0; font-size: .9rem; white-space: pre-wrap; }
 .ok { margin-top: 10px; display: flex; align-items: center; gap: 6px; font-weight: 700; color: #2E8B6E; }
 .ok input { width: 20px; height: 20px; }
 .q ul { list-style: none; padding: 0; margin: 6px 0; }
 .q li { padding: 2px 8px; border-radius: 6px; } .q li.ans { background: #dff3e8; font-weight: 700; }
 .exp { font-size: .9rem; color: #555; }
 .gatebox { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 4px 12px; }
 .gatebox label { display: flex; gap: 6px; align-items: center; background: #fff; border: 1px solid #e3d9c4; border-radius: 8px; padding: 4px 8px; }
 .out { position: static; }
 #result { min-height: 12em; font-family: ui-monospace, Consolas, monospace; font-size: .85rem; }
 .btn { background: #D2382F; color: #fff; border: 0; border-radius: 10px; padding: 9px 18px; font: inherit; font-weight: 700; cursor: pointer; margin: 6px 6px 6px 0; }
 .btn.sub { background: #1F6FB2; }
 .count { font-weight: 700; }
 @media print { header, .btn, details summary { display: none; } details { display: block; } }
</style></head><body>
<header>
  <h1>국보몬 GO 검수표</h1>
  <span class="count" id="progress"></span><span class="grow"></span>
  <a href="#sec-treasure">국보</a><a href="#sec-quiz">퀴즈</a><a href="#sec-gate">경주 관문</a><a href="#sec-result">결과 만들기</a>
</header>
<main>
 <div class="guide">
  <b>이렇게 쓰세요</b>
  <ol>
   <li>국보마다 <b>앱에 보일 글(초안)</b>을 읽고, <b>API 원문</b>(펼쳐 보기)과 비교해서 틀리거나 어색한 곳은 <b>칸 안에서 바로 고치세요</b>. 고친 칸은 노랗게 바뀝니다.</li>
   <li>박물관 소장 유물은 <b>지금 전시 중인지</b>(전시 여부), 모든 국보는 <b>관련 교과 단원</b>을 알면 적어 주세요. 모르면 비워 두세요.</li>
   <li>괜찮으면 <b>“검수 완료”</b>에 체크하세요. 퀴즈도 정답과 해설을 보고 체크하세요.</li>
   <li>맨 아래 <b>[검수 결과 만들기]</b>를 누르고, 나온 글을 복사해서 Claude에게 붙여 넣으면 파일에 반영하고 <code>verified: true</code>로 바꿉니다.</li>
  </ol>
  <small>입력한 내용은 이 브라우저에 자동 저장되어, 닫았다가 다시 열어도 이어서 할 수 있어요. 이 파일은 개인 검수용이니 GitHub에 올리지 않아도 됩니다.</small>
 </div>
 <h2 id="sec-treasure">1. 국보 설명 (<span id="tcount"></span>)</h2><div id="treasures"></div>
 <h2 id="sec-quiz">2. 관문 시험 문항 (<span id="qcount"></span>)</h2><div id="quiz"></div>
 <h2 id="sec-gate">3. 경주 관문 지정 국보 (5~7점, 야외·박물관 섞어서)</h2>
 <p>지금 체크된 것은 임시로 정한 6점입니다. 바꾸고 싶으면 체크를 조정하세요. (선택: <b id="gcount"></b>점)</p>
 <div id="gate" class="gatebox"></div>
 <h2 id="sec-result">4. 검수 결과</h2>
 <button class="btn" id="mk">검수 결과 만들기</button><button class="btn sub" id="cp">복사하기</button><button class="btn sub" id="rs" style="background:#888">입력 내용 모두 지우기</button>
 <textarea id="result" placeholder="[검수 결과 만들기]를 누르면 여기에 정리됩니다."></textarea>
</main>
<script>
var DATA = __DATA__;
var KEY = 'gukbomon-review-v1';
var S = {};            // 저장되는 상태: { t: {id:{shortDesc,lookFor,unit,onDisplay,ok}}, q: {id:{ok,memo}}, gate:[ids] }
try { S = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { S = {}; }
S.t = S.t || {}; S.q = S.q || {}; S.gate = S.gate || DATA.gateIds.slice();
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} progress(); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function el(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
var byId = {}; DATA.treasures.forEach(function (t) { byId[t.id] = t; });
var ODISP = [['', '모름(확인 필요)'], ['true', '상설 전시 중'], ['false', '지금은 전시 안 함']];

function field(box, key, label, init, orig, tag) {
  var wrap = document.createElement('div');
  var id = 'f' + Math.random().toString(36).slice(2);
  wrap.innerHTML = '<label class="f" for="' + id + '">' + label + '</label>';
  var inp = document.createElement(tag || 'textarea'); inp.id = id; inp.value = init;
  function mark() { inp.classList.toggle('changed', inp.value !== orig); }
  inp.addEventListener('input', function () { box[key] = inp.value; mark(); save(); });
  mark(); wrap.appendChild(inp); return wrap;
}

function renderTreasures() {
  var host = document.getElementById('treasures');
  DATA.treasures.forEach(function (t) {
    var st = S.t[t.id] = S.t[t.id] || {};
    var c = el('<div class="card"></div>');
    var tags = '<span class="tag">' + esc(t.era) + '</span><span class="tag">' + esc(t.category) + '</span><span class="tag">' + esc(t.place || '') + '</span>' +
      (t.locationType === 'museum' ? '<span class="tag mus">박물관·실내 소장</span>' : '<span class="tag">야외</span>') +
      (t.photoVerify ? '<span class="tag photo">📷 사진 인증</span>' : '') + (DATA.gateIds.indexOf(t.id) >= 0 ? '<span class="tag gate">경주 관문 지정</span>' : '');
    c.innerHTML = '<div class="head"><b>' + esc(t.name) + '</b><span class="hanja">' + esc(t.nameHanja || '') + ' · 옛 ' + esc(t.oldNumber || '') + '</span>' + tags + '</div>';
    c.id = 'c-' + t.id;
    c.appendChild(field(st, 'shortDesc', '쉬운 설명 (중학생 눈높이 2~3문장) — 앱 도감에 보여요', st.shortDesc != null ? st.shortDesc : t.shortDesc, t.shortDesc));
    c.appendChild(field(st, 'lookFor', '현장에서 관찰할 점 (1문장)', st.lookFor != null ? st.lookFor : t.lookFor, t.lookFor));
    var d = el('<details><summary>API 원문 설명 보기 (' + esc(t.eraRaw || t.era) + ')</summary><p>' + esc(t.officialDescription || '(원문 없음)') + '</p></details>');
    c.appendChild(d);
    c.appendChild(field(st, 'unit', '관련 교과 단원 (예: 중1 역사 ① 통일 신라와 발해) — 모르면 비워 두세요', st.unit != null ? st.unit : (t.unit || ''), t.unit || '', 'input'));
    if (t.locationType === 'museum') {
      var w = document.createElement('div'); var sid = 'o' + Math.random().toString(36).slice(2);
      w.innerHTML = '<label class="f" for="' + sid + '">박물관 소장 유물 — 지금 전시 중인가요?</label>';
      var sel = document.createElement('select'); sel.id = sid;
      var cur = st.onDisplay != null ? st.onDisplay : (t.onDisplay == null ? '' : String(t.onDisplay));
      ODISP.forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; if (o[0] === cur) op.selected = true; sel.appendChild(op); });
      var origO = t.onDisplay == null ? '' : String(t.onDisplay);
      function mk() { sel.classList.toggle('changed', sel.value !== origO); }
      sel.addEventListener('change', function () { st.onDisplay = sel.value; mk(); save(); }); mk();
      w.appendChild(sel); c.appendChild(w);
    }
    var ok = el('<label class="ok"><input type="checkbox"> 검수 완료</label>'); var cb = ok.querySelector('input'); cb.checked = !!st.ok;
    function done() { c.classList.toggle('done', cb.checked); } done();
    cb.addEventListener('change', function () { st.ok = cb.checked; done(); save(); });
    c.appendChild(ok); host.appendChild(c);
  });
  document.getElementById('tcount').textContent = DATA.treasures.length + '건';
}

function renderQuiz() {
  var host = document.getElementById('quiz');
  var order = { ulsan: '울산 관문', gyeongju: '경주 관문' };
  DATA.quiz.forEach(function (q, i) {
    var st = S.q[q.id] = S.q[q.id] || {};
    var t = byId[q.treasureId];
    var li = q.choices.map(function (c, k) { return '<li class="' + (k === q.answer ? 'ans' : '') + '">' + (k === q.answer ? '✔ ' : '') + (k + 1) + '. ' + esc(c) + '</li>'; }).join('');
    var c = el('<div class="card q"><div class="head"><b>' + (i + 1) + '. ' + esc(q.question) + '</b><span class="tag">' + (order[q.region] || q.region) + '</span>' +
      '<span class="tag"><a href="#c-' + q.treasureId + '">' + esc(t ? t.name : q.treasureId) + '</a></span></div><ul>' + li + '</ul>' +
      '<div class="exp">해설: ' + esc(q.explanation) + '</div></div>');
    c.appendChild(field(st, 'memo', '고칠 점 (없으면 비워 두세요. 예: “정답이 2번이어야 해요”, “보기 3번 표현 수정”)', st.memo || '', ''));
    var ok = el('<label class="ok"><input type="checkbox"> 문항·정답·해설 확인 완료</label>'); var cb = ok.querySelector('input'); cb.checked = !!st.ok;
    function done() { c.classList.toggle('done', cb.checked); } done();
    cb.addEventListener('change', function () { st.ok = cb.checked; done(); save(); });
    c.appendChild(ok); host.appendChild(c);
  });
  document.getElementById('qcount').textContent = DATA.quiz.length + '문항';
}

function renderGate() {
  var host = document.getElementById('gate');
  DATA.treasures.filter(function (t) { return t.region === 'gyeongju'; }).forEach(function (t) {
    var l = el('<label><input type="checkbox"> ' + esc(t.name) + ' <small>(' + (t.locationType === 'museum' ? '박물관' : '야외') + ')</small></label>');
    var cb = l.querySelector('input'); cb.checked = S.gate.indexOf(t.id) >= 0;
    cb.addEventListener('change', function () {
      S.gate = S.gate.filter(function (x) { return x !== t.id; }); if (cb.checked) S.gate.push(t.id); gc(); save();
    });
    host.appendChild(l);
  });
  gc();
}
function gc() { var n = S.gate.length; var e = document.getElementById('gcount'); e.textContent = n; e.style.color = (n >= 5 && n <= 7) ? '#2E8B6E' : '#D2382F'; }

function progress() {
  var tn = DATA.treasures.filter(function (t) { return (S.t[t.id] || {}).ok; }).length;
  var qn = DATA.quiz.filter(function (q) { return (S.q[q.id] || {}).ok; }).length;
  document.getElementById('progress').textContent = '국보 ' + tn + '/' + DATA.treasures.length + ' · 퀴즈 ' + qn + '/' + DATA.quiz.length;
}

function makeResult() {
  var L = [], same = function (a, b) { return String(a == null ? '' : a).trim() === String(b == null ? '' : b).trim(); };
  L.push('# 국보몬 GO 검수 결과');
  L.push('');
  L.push('## 국보 (검수 완료 ' + DATA.treasures.filter(function (t) { return (S.t[t.id] || {}).ok; }).length + '/' + DATA.treasures.length + ')');
  DATA.treasures.forEach(function (t) {
    var s = S.t[t.id] || {}, ch = [];
    if (s.shortDesc != null && !same(s.shortDesc, t.shortDesc)) ch.push('  shortDesc: ' + s.shortDesc.trim());
    if (s.lookFor != null && !same(s.lookFor, t.lookFor)) ch.push('  lookFor: ' + s.lookFor.trim());
    if (s.unit != null && !same(s.unit, t.unit)) ch.push('  unit: ' + s.unit.trim());
    var o0 = t.onDisplay == null ? '' : String(t.onDisplay);
    if (s.onDisplay != null && s.onDisplay !== o0) ch.push('  onDisplay: ' + (s.onDisplay === '' ? '확인 필요(null)' : s.onDisplay));
    if (!s.ok && !ch.length) return;
    L.push('- ' + t.id + ' ' + t.name + ' → ' + (s.ok ? '검수 완료' : '아직 검수 중(수정만 반영)') + (ch.length ? ', 수정:' : ', 수정 없음'));
    ch.forEach(function (x) { L.push(x); });
  });
  L.push('');
  L.push('## 퀴즈 (확인 완료 ' + DATA.quiz.filter(function (q) { return (S.q[q.id] || {}).ok; }).length + '/' + DATA.quiz.length + ')');
  DATA.quiz.forEach(function (q) {
    var s = S.q[q.id] || {}, memo = (s.memo || '').trim();
    if (!s.ok && !memo) return;
    L.push('- ' + q.id + ' → ' + (s.ok ? '확인 완료' : '미확인') + (memo ? ', 고칠 점: ' + memo : ', 수정 없음'));
  });
  L.push('');
  var g = S.gate.slice().sort();
  var changed = g.join() !== DATA.gateIds.slice().sort().join();
  L.push('## 경주 관문 지정 국보 (' + g.length + '점)' + (changed ? ' — 변경됨' : ' — 임시 선정 그대로'));
  L.push(g.map(function (id) { return id + ' ' + (byId[id] || {}).name; }).join('\n'));
  if (g.length < 5 || g.length > 7) L.push('※ 명세는 5~7점입니다.');
  document.getElementById('result').value = L.join('\n');
}
document.getElementById('mk').onclick = makeResult;
document.getElementById('cp').onclick = function () {
  makeResult(); var r = document.getElementById('result'); r.select();
  var done = function () { alert('복사했어요. Claude에게 붙여 넣어 주세요.'); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(r.value).then(done, function () { document.execCommand('copy'); done(); });
  else { document.execCommand('copy'); done(); }
};
document.getElementById('rs').onclick = function () {
  if (confirm('입력한 내용과 체크를 모두 지우고 처음 상태로 돌아갑니다. 계속할까요?')) { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); }
};
renderTreasures(); renderQuiz(); renderGate(); progress();
</script></body></html>
'''
out = os.path.join(ROOT, 'docs', '검수표.html')
open(out, 'w', encoding='utf-8').write(HTML.replace('__DATA__', blob))
print('만듦:', out, f'({os.path.getsize(out)//1024}KB)', '국보', len(treasures), '건, 퀴즈', len(quiz), '문항')
