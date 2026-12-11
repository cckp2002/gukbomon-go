/* ============================================================
 * missions.js — 미션·칭호 판정 (AI ① 규칙)
 * 미션은 코드가 아니라 아래 '데이터'로 정의합니다. 새 미션은 목록에 한 줄 추가하면 됩니다.
 *   rule.type = 'count' : 조건(filter)에 맞는 국보를 n점 모으기
 *   rule.type = 'ids'   : 지정한 국보를 모두 모으기
 *   rule.type = 'all'   : 여러 규칙(rules)을 모두 만족하기
 *   filter 항목: era(시대 목록), category(종류 목록), locationType, placeIncludes(소재지·이름에 들어 있는 글자), region
 * ============================================================ */
(function (GO) {
  'use strict';

  var MISSIONS = [
    { id: 'm-first', name: '첫 국보 수집', desc: '국보를 1점 모으세요.', rule: { type: 'count', n: 1 } },
    { id: 'm-silla', name: '신라 천 년의 보물', desc: '신라·통일신라 시대 국보를 5점 모으세요.',
      rule: { type: 'count', n: 5, filter: { era: ['신라', '통일신라'] } } },
    { id: 'm-tower', name: '석탑 순례', desc: '석탑을 3점 모으세요.',
      rule: { type: 'count', n: 3, filter: { category: ['석탑'] } } },
    { id: 'm-bulguksa', name: '불국사 두 보물', desc: '불국사의 국보를 2점 모으세요.',
      rule: { type: 'count', n: 2, filter: { placeIncludes: '불국사' } } },
    { id: 'm-bangucheon', name: '반구천의 암각화 완성', desc: '울산 반구대 암각화와 천전리 명문과 암각화를 모두 모으세요.',
      rule: { type: 'ids', ids: ['kr-nt-0285', 'kr-nt-0147'] } },
    { id: 'm-both', name: '야외와 박물관 모두', desc: '야외 유적 3곳과 박물관·사찰 소장 유물 3점을 모으세요.',
      rule: { type: 'all', rules: [
        { type: 'count', n: 3, filter: { locationType: 'outdoor' } },
        { type: 'count', n: 3, filter: { locationType: 'museum' } }
      ] } }
  ];

  function matches(t, f) {
    if (!f) return true;
    if (f.era && f.era.indexOf(t.era) < 0) return false;
    if (f.category && f.category.indexOf(t.category) < 0) return false;
    if (f.locationType && t.locationType !== f.locationType) return false;
    if (f.region && t.region !== f.region) return false;
    if (f.placeIncludes && ((t.place || '') + (t.name || '')).indexOf(f.placeIncludes) < 0) return false;
    return true;
  }

  /** 규칙 하나를 평가: { cur, total, done, need(t) } — need는 '아직 안 모은 이 국보가 도움이 되는가' */
  function evalRule(rule, treasures, got) {
    if (rule.type === 'count') {
      var m = treasures.filter(function (t) { return got[t.id] && matches(t, rule.filter); }).length;
      var cur = Math.min(m, rule.n);
      return { cur: cur, total: rule.n, done: cur >= rule.n,
        need: function (t) { return !got[t.id] && cur < rule.n && matches(t, rule.filter); } };
    }
    if (rule.type === 'ids') {
      var c = rule.ids.filter(function (id) { return got[id]; }).length;
      return { cur: c, total: rule.ids.length, done: c >= rule.ids.length,
        need: function (t) { return rule.ids.indexOf(t.id) >= 0 && !got[t.id]; } };
    }
    if (rule.type === 'all') {
      var subs = rule.rules.map(function (r) { return evalRule(r, treasures, got); });
      return {
        cur: subs.reduce(function (s, x) { return s + x.cur; }, 0),
        total: subs.reduce(function (s, x) { return s + x.total; }, 0),
        done: subs.every(function (x) { return x.done; }),
        need: function (t) { return subs.some(function (x) { return x.need(t); }); }
      };
    }
    return { cur: 0, total: 1, done: false, need: function () { return false; } };
  }

  /** 모든 미션의 진행 상황. got = { 국보id: true } */
  function evaluate(treasures, got) {
    return MISSIONS.map(function (m) {
      var r = evalRule(m.rule, treasures, got);
      return { mission: m, cur: r.cur, total: r.total, done: r.done, need: r.need };
    });
  }

  /** 칭호: 수집 수 → 이름, 다음 칭호까지 남은 수 */
  function titleFor(count) {
    var T = GO.CONFIG.TITLES, idx = 0;
    for (var i = 0; i < T.length; i++) if (count >= T[i].min) idx = i;
    var next = T[idx + 1] || null;
    return { name: T[idx].name, index: idx, next: next ? next.name : null, remain: next ? next.min - count : 0 };
  }

  GO.missions = { LIST: MISSIONS, evaluate: evaluate, titleFor: titleFor, matches: matches };
})(globalThis.GO = globalThis.GO || {});
