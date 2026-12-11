// 규칙(AI ①)이 명세대로 동작하는지 확인하는 작은 테스트.   실행:  node scripts/test_rules.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
globalThis.GO = {};
['config', 'geo', 'art', 'missions', 'regions', 'recommend', 'classifier', 'detector'].forEach(f => require(path.join(root, 'js', f + '.js')));
const GO = globalThis.GO;
const treasures = JSON.parse(fs.readFileSync(path.join(root, 'data', 'treasures.json'), 'utf8'));
GO.data = { treasures, byId: Object.fromEntries(treasures.map(t => [t.id, t])), regions: JSON.parse(fs.readFileSync(path.join(root, 'data', 'regions.json'), 'utf8')), quiz: JSON.parse(fs.readFileSync(path.join(root, 'data', 'quiz.json'), 'utf8')) };
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('  ✓', name); };

console.log('[geo] 거리·방위');
ok('같은 지점 거리 0', () => assert.strictEqual(Math.round(GO.geo.distance(35, 129, 35, 129)), 0));
ok('위도 0.01° ≈ 1.11km', () => assert.ok(Math.abs(GO.geo.distance(35, 129, 35.01, 129) - 1112) < 5));
ok('정북쪽 방위각 0°, 정동쪽 90°', () => { assert.ok(GO.geo.bearing(35, 129, 36, 129) < 0.01); assert.ok(Math.abs(GO.geo.bearing(0, 129, 0, 130) - 90) < 0.01); });
ok('destination → distance 일치', () => { const p = GO.geo.destination(35.8, 129.2, 77, 500); assert.ok(Math.abs(GO.geo.distance(35.8, 129.2, p.lat, p.lng) - 500) < 1); });
ok('알림 반경: 야외 300m / 박물관 150m', () => { assert.strictEqual(GO.geo.alertRadius({ locationType: 'outdoor' }), 300); assert.strictEqual(GO.geo.alertRadius({ locationType: 'museum' }), 150); });

console.log('[geo] 근처 알림 — 처음 들어올 때만, 30분 쿨다운');
ok('알림 규칙', () => {
  const t = [{ id: 'a', lat: 35, lng: 129, locationType: 'outdoor' }];
  const near = GO.geo.destination(35, 129, 0, 200), far = GO.geo.destination(35, 129, 0, 1000);
  const got = () => false; GO.geo.resetAlerts(true);
  assert.strictEqual(GO.geo.checkNearby(t, far, got, 0, false).length, 0);
  assert.strictEqual(GO.geo.checkNearby(t, near, got, 1000, false).length, 1);      // 처음 진입 → 알림
  assert.strictEqual(GO.geo.checkNearby(t, near, got, 2000, false).length, 0);      // 계속 안에 있음 → 없음
  GO.geo.checkNearby(t, far, got, 3000, false);
  assert.strictEqual(GO.geo.checkNearby(t, near, got, 4000, false).length, 0);      // 쿨다운(30분) 안 → 없음
  GO.geo.checkNearby(t, far, got, 5000, false);
  assert.strictEqual(GO.geo.checkNearby(t, near, got, 31 * 60000, false).length, 1);// 30분 지남 → 다시 알림
  GO.geo.resetAlerts(true);
  assert.strictEqual(GO.geo.checkNearby(t, near, () => true, 0, false).length, 0);  // 이미 모은 국보 → 알림 없음
});

console.log('[detector] 탐지 단계 + 히스테리시스');
const cs = GO.detector.computeStage;
ok('거리 구간', () => { assert.strictEqual(cs(null, 6000, 300, 5), 'out'); assert.strictEqual(cs(null, 3000, 300, 5), 'weak'); assert.strictEqual(cs(null, 800, 300, 5), 'sensed'); assert.strictEqual(cs(null, 250, 300, 5), 'found'); });
ok('진입 300m / 이탈 350m (found)', () => { assert.strictEqual(cs('sensed', 299, 300, 5), 'found'); assert.strictEqual(cs('found', 320, 300, 5), 'found'); assert.strictEqual(cs('found', 349, 300, 5), 'found'); assert.strictEqual(cs('found', 351, 300, 5), 'sensed'); });
ok('경계에서 깜빡이지 않음 (300±20m 왕복)', () => { let s = 'sensed'; const seq = []; [310, 295, 305, 290, 315, 298].forEach(d => { s = cs(s, d, 300, 5); seq.push(s); }); assert.deepStrictEqual(seq, ['sensed', 'found', 'found', 'found', 'found', 'found']); });
ok('GPS 오차 100m 초과면 단계 상향 보류', () => { assert.strictEqual(cs('sensed', 100, 300, 150), 'sensed'); assert.strictEqual(cs('sensed', 100, 300, 50), 'found'); });
ok('신호 막대: 밖 0 / 발견 5', () => { assert.strictEqual(GO.detector.signalBars('out', 9000, 300), 0); assert.strictEqual(GO.detector.signalBars('found', 100, 300), 5); const w = GO.detector.signalBars('weak', 4000, 300); assert.ok(w === 1 || w === 2); const s = GO.detector.signalBars('sensed', 600, 300); assert.ok(s === 3 || s === 4); });

console.log('[classifier] 후보 좁히기 · 다시 나누기 · 인정 규칙');
const fake = [{ id: 'A', tmClass: 'A탑', photoVerify: true, lat: 35, lng: 129 }, { id: 'B', tmClass: 'B탑', photoVerify: true, lat: 35.001, lng: 129 }, { id: 'C', tmClass: 'C탑', photoVerify: true, lat: 36, lng: 129 }, { id: 'D', tmClass: '', photoVerify: false, lat: 35, lng: 129 }];
ok('반경 500m + photoVerify만 후보', () => { const c = GO.classifier.candidatesAt(fake, { lat: 35, lng: 129 }); assert.deepStrictEqual(c.map(x => x.t.id), ['A', 'B']); });
const cands = GO.classifier.candidatesAt(fake, { lat: 35, lng: 129 });
const raw = p => Object.entries(p).map(([className, probability]) => ({ className, probability }));
ok('후보 밖 클래스 제거 후 합이 1', () => { const l = GO.classifier.narrowProbs(raw({ 'A탑': .5, 'B탑': .1, 'C탑': .3, 국보아님: .1 }), cands); assert.ok(!l.some(x => x.className === 'C탑')); assert.ok(Math.abs(l.reduce((s, x) => s + x.prob, 0) - 1) < 1e-9); assert.strictEqual(l[0].className, 'A탑'); assert.ok(Math.abs(l[0].prob - 0.5 / 0.7) < 1e-9); });
ok('성공: 1위 ≥0.80, 2위와 차이 ≥0.20', () => { const r = GO.classifier.decide(GO.classifier.narrowProbs(raw({ 'A탑': .9, 'B탑': .05, 국보아님: .05 }), cands)); assert.strictEqual(r.status, 'success'); assert.strictEqual(r.winner.id, 'A'); });
ok('조금 더 가까이: 1위 0.50~0.80', () => { const r = GO.classifier.decide(GO.classifier.narrowProbs(raw({ 'A탑': .62, 'B탑': .2, 국보아님: .18 }), cands)); assert.strictEqual(r.status, 'retry'); assert.ok(r.message.includes('가까이')); });
ok('1위가 국보아님 / 0.5 미만 → 실패 안내', () => { let r = GO.classifier.decide(GO.classifier.narrowProbs(raw({ 'A탑': .1, 'B탑': .1, 국보아님: .8 }), cands)); assert.strictEqual(r.status, 'fail'); r = GO.classifier.decide(GO.classifier.narrowProbs(raw({ 'A탑': .4, 'B탑': .35, 국보아님: .25 }), cands)); assert.strictEqual(r.status, 'fail'); assert.ok(r.message.includes('잘 보이게')); });
ok('정답이 후보 밖(멀리 있는 국보)이면 수집 안 됨', () => { GO.data.byId.C = fake[2]; const out = GO.classifier.fakePredict({ truth: 'C', quality: 'good' }, fake); const r = GO.classifier.decide(GO.classifier.narrowProbs(out, cands)); assert.notStrictEqual(r.status, 'success'); });
ok('가짜 판별기: 후보 안 정답 → 성공 / 흐릿 → retry / 국보 아님 → 실패', () => { GO.data.byId.A = fake[0]; const f = m => GO.classifier.decide(GO.classifier.narrowProbs(GO.classifier.fakePredict(m, fake), cands)).status; assert.strictEqual(f({ truth: 'A', quality: 'good' }), 'success'); assert.strictEqual(f({ truth: 'A', quality: 'blur' }), 'retry'); assert.strictEqual(f({ truth: null }), 'fail'); });
ok('모델 클래스 점검', () => { const r = GO.classifier.checkClasses(fake, ['A탑', '국보아님']); assert.ok(!r.ok); assert.deepStrictEqual(r.missing, ['B탑', 'C탑']); });

console.log('[missions / 칭호]');
const got = ids => Object.fromEntries(ids.map(i => [i, true]));
ok('칭호 경계 0·3·10·20', () => { const T = GO.missions.titleFor; assert.strictEqual(T(0).name, '견습 탐방가'); assert.strictEqual(T(2).name, '견습 탐방가'); assert.strictEqual(T(3).name, '국보 트레이너'); assert.strictEqual(T(9).name, '국보 트레이너'); assert.strictEqual(T(10).name, '국보 명인'); assert.strictEqual(T(19).name, '국보 명인'); assert.strictEqual(T(20).name, '국보 대가'); });
ok('미션: 첫 수집 / 반구천 2곳', () => { let ev = GO.missions.evaluate(treasures, got(['kr-nt-0285'])); assert.ok(ev.find(m => m.mission.id === 'm-first').done); assert.ok(!ev.find(m => m.mission.id === 'm-bangucheon').done); ev = GO.missions.evaluate(treasures, got(['kr-nt-0285', 'kr-nt-0147'])); assert.ok(ev.find(m => m.mission.id === 'm-bangucheon').done); });
ok('미션: 석탑 3개 / 불국사 2개', () => { const ev = GO.missions.evaluate(treasures, got(['kr-nt-0020', 'kr-nt-0021', 'kr-nt-0030'])); assert.ok(ev.find(m => m.mission.id === 'm-tower').done); assert.ok(ev.find(m => m.mission.id === 'm-bulguksa').done); });
ok('미션: 야외 3 + 박물관 3', () => { const out = treasures.filter(t => t.locationType === 'outdoor').slice(0, 3).map(t => t.id), mus = treasures.filter(t => t.locationType === 'museum').slice(0, 2).map(t => t.id); let ev = GO.missions.evaluate(treasures, got(out.concat(mus))); assert.ok(!ev.find(m => m.mission.id === 'm-both').done); const m3 = treasures.filter(t => t.locationType === 'museum')[2].id; ev = GO.missions.evaluate(treasures, got(out.concat(mus, [m3]))); assert.ok(ev.find(m => m.mission.id === 'm-both').done); });

console.log('[regions] 관문 · 시험');
const collected = new Set();
GO.collection = { ids: () => [...collected], has: id => collected.has(id), hasBadge: () => false };
ok('울산 관문: 2점 모두 모아야 조건 충족', () => { const r = GO.data.regions.find(x => x.id === 'ulsan'); collected.clear(); collected.add('kr-nt-0285'); assert.ok(!GO.regions.gateStatus(r).condMet); collected.add('kr-nt-0147'); assert.ok(GO.regions.gateStatus(r).condMet); });
ok('경주 관문: 지정 6점 + 경주 10점 이상', () => { const r = GO.data.regions.find(x => x.id === 'gyeongju'); collected.clear(); r.gate.requiredIds.forEach(i => collected.add(i)); assert.ok(!GO.regions.gateStatus(r).condMet); treasures.filter(t => t.region === 'gyeongju').slice(0, 20).forEach(t => collected.add(t.id)); assert.ok(GO.regions.gateStatus(r).condMet); });
ok('시험: 수집한 국보 문항 중 3문항, 보기 섞어도 정답 유지', () => { collected.clear(); ['kr-nt-0285', 'kr-nt-0147'].forEach(i => collected.add(i)); const qs = GO.regions.drawQuiz('ulsan'); assert.strictEqual(qs.length, 3); qs.forEach(q => { const orig = GO.data.quiz.find(x => x.id === q.id); assert.strictEqual(q.choices[q.answer], orig.choices[orig.answer]); assert.ok(collected.has(q.treasureId)); }); });
ok('시험: 3문항 중 2문항 이상 맞히면 통과', () => { const qs = [{ answer: 0 }, { answer: 1 }, { answer: 2 }]; assert.ok(GO.regions.grade(qs, [0, 1, 0]).passed); assert.ok(!GO.regions.grade(qs, [0, 0, 0]).passed); assert.ok(GO.regions.grade(qs, [0, 1, 2]).passed); });
ok('시험: 수집하지 않은 국보 문항은 출제 안 됨', () => { collected.clear(); collected.add('kr-nt-0285'); GO.regions.drawQuiz('ulsan').forEach(q => assert.strictEqual(q.treasureId, 'kr-nt-0285')); });

console.log('[recommend] 추천 점수');
ok('아직 없는 시대·종류에 점수, 거리 감점, 문장', () => {
  const got1 = got(['kr-nt-0285']);
  const ev = GO.missions.evaluate(treasures, got1);
  const rec = GO.recommend({ treasures, got: got1, pos: { lat: 35.5384, lng: 129.3114 }, missions: ev, gates: [] });
  assert.strictEqual(rec.length, 3); assert.ok(rec[0].sentence.includes('km') || rec[0].sentence.includes('m 떨어진'));
  rec.forEach(x => assert.ok(!got1[x.t.id]));
  const places = rec.map(x => x.t.place); assert.strictEqual(new Set(places).size, 3, '같은 장소가 3개 모두 차지하지 않는다');
});
ok('onDisplay=false 인 박물관 유물은 제외', () => { const mus = treasures.find(t => t.locationType === 'museum'); const mod = treasures.map(t => t.id === mus.id ? Object.assign({}, t, { onDisplay: false }) : t); const rec = GO.recommend({ treasures: mod, got: {}, pos: { lat: mus.lat, lng: mus.lng }, missions: [], gates: [] }); assert.ok(!rec.some(x => x.t.id === mus.id)); });
ok('조사 처리: 를/을', () => { assert.strictEqual(GO.util.josa('첨성대', '을/를'), '첨성대를'); assert.strictEqual(GO.util.josa('다보탑', '을/를'), '다보탑을'); });

console.log('[detector] 방향 계산 (7-1 실제 방향)');
const D = GO.detector, near = (a, b, e = 0.01) => Math.abs(((a - b + 540) % 360) - 180) < e;
ok('원형 평균: 350°와 10°의 평균은 0°', () => assert.ok(near(D.circularMean([350, 10]), 0)));
ok('원형 평균: 값이 하나면 그대로', () => assert.ok(near(D.circularMean([123]), 123)));
ok('자북→진북 보정: 자북 기준 정북(0°)은 진북 기준 약 351.5°', () => assert.ok(near(D.toTrueNorth(0), 360 + GO.CONFIG.COMPASS.DECLINATION_DEG)));
ok('센서가 있으면 센서 우선', () => { const r = D.chooseHeading({ manual: null, samples: [90, 90], ageMs: 100, pos: { heading: 10, speed: 2 }, demo: false }); assert.strictEqual(r.mode, 'sensor'); assert.ok(near(r.deg, 90)); });
ok('센서가 3초 넘게 끊기면 GPS 이동 방향', () => { const r = D.chooseHeading({ manual: null, samples: [90], ageMs: 5000, pos: { heading: 200, speed: 1.5 }, demo: false }); assert.strictEqual(r.mode, 'gps'); assert.strictEqual(r.deg, 200); });
ok('멈춰 있으면(속도 < 1m/s) GPS 방향을 믿지 않고 북쪽 고정', () => { const r = D.chooseHeading({ manual: null, samples: [], ageMs: 0, pos: { heading: 200, speed: 0.2 }, demo: false }); assert.deepStrictEqual(r, { deg: 0, mode: 'north' }); });
ok('heading이 null(GPS가 방향을 모름)이면 북쪽 고정', () => assert.strictEqual(D.chooseHeading({ manual: null, samples: [], ageMs: 0, pos: { heading: null, speed: null }, demo: false }).mode, 'north'));
ok('시연 모드에서는 슬라이더 값 우선, 가짜 GPS 방향은 무시', () => { assert.strictEqual(D.chooseHeading({ manual: 45, samples: [], ageMs: 0, pos: null, demo: true }).deg, 45); assert.strictEqual(D.chooseHeading({ manual: null, samples: [], ageMs: 0, pos: { heading: 90, speed: 3 }, demo: true }).mode, 'north'); });

console.log('\n통과', n, '개');
