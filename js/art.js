/* ============================================================
 * art.js — 직접 그린 단순 그림(SVG): 탁본 실루엣, 지붕 마커, 마패, 시연용 샘플 그림
 * 모두 이 프로젝트에서 직접 만든 도형이라 저작권 문제가 없습니다.
 * (Node에서도 불러와 samples/·assets/ 이미지를 만드는 데 씁니다: scripts/make_assets.js)
 * ============================================================ */
(function (GO) {
  'use strict';

  // 종류별 실루엣 — viewBox 0 0 100 100, 색은 currentColor
  var SHAPES = {
    '석탑':
      '<rect x="12" y="90" width="76" height="4" rx="2"/><rect x="24" y="78" width="52" height="12"/>' +
      '<rect x="30" y="72" width="40" height="6"/><rect x="36" y="60" width="28" height="12"/>' +
      '<path d="M26 60L74 60L66 52L34 52Z"/><rect x="40" y="44" width="20" height="8"/>' +
      '<path d="M32 44L68 44L62 37L38 37Z"/><rect x="43" y="31" width="14" height="6"/>' +
      '<path d="M37 31L63 31L58 25L42 25Z"/><rect x="48.5" y="9" width="3" height="16"/><circle cx="50" cy="13" r="3.2"/>',
    '불상':
      '<circle cx="50" cy="34" r="27" fill="none" stroke="currentColor" stroke-width="2.5"/>' +
      '<circle cx="50" cy="18" r="4.5"/><circle cx="50" cy="31" r="11"/>' +
      '<path d="M28 88Q27 52 50 45Q73 52 72 88Z"/><ellipse cx="50" cy="89" rx="34" ry="6"/>',
    '범종':
      '<rect x="45" y="6" width="10" height="14" rx="4"/><path d="M33 30Q33 20 50 20Q67 20 67 30L76 78Q50 88 24 78Z"/>' +
      '<rect x="22" y="80" width="56" height="5" rx="2.5"/><rect x="48" y="86" width="4" height="8"/>',
    '금관':
      '<path d="M18 72L18 48L30 26L39 48L50 18L61 48L70 26L82 48L82 72Z"/><rect x="14" y="72" width="72" height="9" rx="3"/>' +
      '<circle cx="30" cy="56" r="2.5" fill="#fff" fill-opacity=".7"/><circle cx="50" cy="52" r="2.5" fill="#fff" fill-opacity=".7"/>' +
      '<circle cx="70" cy="56" r="2.5" fill="#fff" fill-opacity=".7"/>',
    '모자':
      '<path d="M24 78Q22 40 50 22Q78 40 76 78Z"/><rect x="20" y="76" width="60" height="8" rx="3"/>',
    '허리띠':
      '<rect x="8" y="30" width="84" height="12" rx="3"/><rect x="14" y="33" width="8" height="6" fill="#fff" fill-opacity=".6"/>' +
      '<rect x="30" y="33" width="8" height="6" fill="#fff" fill-opacity=".6"/><rect x="46" y="33" width="8" height="6" fill="#fff" fill-opacity=".6"/>' +
      '<rect x="62" y="33" width="8" height="6" fill="#fff" fill-opacity=".6"/><rect x="78" y="33" width="8" height="6" fill="#fff" fill-opacity=".6"/>' +
      '<path d="M22 42V74M34 42V82M46 42V70M58 42V84M70 42V72M82 42V78" stroke="currentColor" stroke-width="3"/>' +
      '<circle cx="22" cy="76" r="4"/><circle cx="34" cy="84" r="4"/><circle cx="46" cy="72" r="4"/><circle cx="58" cy="86" r="4"/><circle cx="70" cy="74" r="4"/><circle cx="82" cy="80" r="4"/>',
    '목걸이':
      '<path d="M16 22Q50 96 84 22" fill="none" stroke="currentColor" stroke-width="4"/>' +
      '<circle cx="30" cy="52" r="6"/><circle cx="50" cy="70" r="6"/><circle cx="70" cy="52" r="6"/><path d="M50 76Q44 92 52 94Q58 84 50 76Z"/>',
    '항아리':
      '<path d="M38 12H62L60 30Q82 44 78 70Q74 90 50 90Q26 90 22 70Q18 44 40 30Z"/>' +
      '<circle cx="34" cy="50" r="3" fill="#fff" fill-opacity=".7"/><circle cx="66" cy="54" r="3" fill="#fff" fill-opacity=".7"/>',
    '기마':
      '<path d="M16 62Q16 46 34 44L66 44Q78 44 80 56L84 70L78 70L74 58L66 58L66 82L58 82L58 62L40 62L40 82L32 82L32 62Z"/>' +
      '<path d="M66 44L76 30L88 32L84 40L74 44Z"/><circle cx="48" cy="30" r="7"/><rect x="45" y="36" width="8" height="12"/><path d="M52 24L66 8" stroke="currentColor" stroke-width="3"/>',
    '말':
      '<path d="M14 58Q14 44 32 42L64 42Q78 42 80 56L84 70L78 70L74 58L66 58L66 84L58 84L58 62L40 62L40 84L32 84L32 62Z"/>' +
      '<path d="M64 42L74 26L88 28L84 38L74 44Z"/><path d="M12 56Q4 50 6 38" fill="none" stroke="currentColor" stroke-width="4"/>' +
      '<path d="M34 44Q44 20 60 30Q50 36 44 44Z" opacity=".7"/>',
    '비석':
      '<path d="M34 22Q50 6 66 22L66 42L34 42Z"/><path d="M42 18Q50 24 58 18" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2"/>' +
      '<rect x="37" y="42" width="26" height="24"/><ellipse cx="46" cy="76" rx="32" ry="12"/><circle cx="84" cy="70" r="7"/>' +
      '<rect x="22" y="82" width="7" height="8" rx="2"/><rect x="58" y="82" width="7" height="8" rx="2"/>',
    '암각화':
      '<path d="M8 92L12 28Q28 8 70 12L92 26L90 92Z" fill-opacity=".30"/>' +
      '<path d="M22 56Q36 40 54 52Q62 56 70 46L74 52Q66 64 56 62Q40 60 22 72Z"/><path d="M62 40V30M62 30L56 26M62 30L68 26" stroke="currentColor" stroke-width="2.5" fill="none"/>' +
      '<path d="M26 34L34 30L42 34L40 44L28 44Z"/><path d="M30 80Q38 74 46 80Q56 86 66 78L70 82Q58 92 44 86Q34 84 30 80Z"/><circle cx="76" cy="66" r="4"/>',
    '건축':
      '<path d="M6 46Q30 44 50 12Q70 44 94 46L90 52H10Z"/><rect x="18" y="52" width="64" height="30"/>' +
      '<rect x="26" y="56" width="6" height="26" fill="#fff" fill-opacity=".45"/><rect x="47" y="56" width="6" height="26" fill="#fff" fill-opacity=".45"/>' +
      '<rect x="68" y="56" width="6" height="26" fill="#fff" fill-opacity=".45"/><rect x="10" y="82" width="80" height="8"/>',
    '천문':
      '<rect x="36" y="14" width="28" height="7"/><rect x="40" y="9" width="6" height="5"/><rect x="54" y="9" width="6" height="5"/>' +
      '<path d="M40 21H60L66 44Q74 62 76 88H24Q26 62 34 44Z"/><rect x="43" y="50" width="14" height="14" fill="#fff" fill-opacity=".6"/>' +
      '<rect x="14" y="88" width="72" height="6" rx="2"/>',
    '회화':
      '<rect x="12" y="14" width="76" height="72" rx="4" fill-opacity=".25"/><path d="M26 58Q26 48 38 47L58 47Q68 47 70 56L73 66L68 66L65 58L60 58L60 74L55 74L55 62L42 62L42 74L37 74L37 62Z"/>' +
      '<path d="M58 47L65 36L75 38L72 45Z"/><path d="M24 56Q18 52 20 44" fill="none" stroke="currentColor" stroke-width="3"/>',
    '기록유산':
      '<rect x="22" y="12" width="56" height="76" rx="4"/><path d="M32 30H68M32 44H68M32 58H58" stroke="#fff" stroke-opacity=".7" stroke-width="3"/>',
    '사리함':
      '<path d="M28 44L50 22L72 44Z"/><rect x="32" y="44" width="36" height="34"/><rect x="26" y="78" width="48" height="8" rx="2"/>' +
      '<rect x="48" y="12" width="4" height="10"/><circle cx="50" cy="11" r="3"/>',
    '기본':
      '<rect x="18" y="18" width="64" height="64" rx="8"/><text x="50" y="64" font-size="42" text-anchor="middle" fill="#fff" fill-opacity=".85" font-family="serif">寶</text>'
  };

  /** 국보 한 점에 어울리는 실루엣 이름을 고른다 (이름 → 종류 순서) */
  function shapeKey(t) {
    var n = t.name || '';
    if (/신종|동종|범종/.test(n)) return '범종';
    if (/금관|관식/.test(n)) return '금관';
    if (/관모/.test(n)) return '모자';
    if (/허리띠/.test(n)) return '허리띠';
    if (/목걸이/.test(n)) return '목걸이';
    if (/장경호|항아리/.test(n)) return '항아리';
    if (/뿔잔|기마/.test(n)) return '기마';
    if (/천마도/.test(n)) return '말';
    if (/사리장엄/.test(n)) return '사리함';
    if (SHAPES[t.category]) return t.category;
    return '기본';
  }

  /** 실루엣 SVG 문자열 */
  function silhouette(t, extraClass) {
    return '<svg class="sil ' + (extraClass || '') + '" viewBox="0 0 100 100" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + SHAPES[shapeKey(t)] + '</svg>';
  }

  /** 지도 표식: 기와지붕 모양. state = 'none'(미수집) | 'got'(수집) | 'near'(근처) */
  function roofMarker(state) {
    return '<div class="roof ' + state + '"><svg viewBox="0 0 40 34" width="36" height="31" xmlns="http://www.w3.org/2000/svg">' +
      '<path class="roof-top" d="M1 17Q12 16 20 3Q28 16 39 17L36 21H4Z"/>' +
      '<rect class="roof-body" x="8" y="21" width="24" height="9"/>' +
      '<rect class="roof-door" x="17" y="23" width="6" height="7"/>' +
      '<rect class="roof-base" x="4" y="30" width="32" height="3" rx="1"/></svg></div>';
  }

  /** 마패(조선 암행어사의 마패 모티프) 배지. horses = 새긴 말의 수, locked = 잠김 */
  function mapae(horses, color, label, locked) {
    var c = locked ? '#9a9a9a' : color;
    var plate = locked ? '#d9d6cf' : '#e9c777';
    var edge = locked ? '#b5b2aa' : '#a87a1c';
    var hs = '';
    var n = Math.max(1, Math.min(5, horses || 1));
    for (var i = 0; i < n; i++) {
      var cx = 100 + (i - (n - 1) / 2) * 24;
      hs += '<g transform="translate(' + (cx - 11) + ' 92) scale(.22)" fill="' + edge + '">' +
        '<path d="M14 58Q14 44 32 42L64 42Q78 42 80 56L84 70L78 70L74 58L66 58L66 84L58 84L58 62L40 62L40 84L32 84L32 62Z"/>' +
        '<path d="M64 42L74 26L88 28L84 38L74 44Z"/></g>';
    }
    return '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + (label || '마패') + '">' +
      '<circle cx="100" cy="100" r="92" fill="' + plate + '" stroke="' + edge + '" stroke-width="6"/>' +
      '<circle cx="100" cy="100" r="78" fill="none" stroke="' + edge + '" stroke-width="2" stroke-dasharray="3 5"/>' +
      '<rect x="88" y="6" width="24" height="20" rx="6" fill="' + edge + '"/><circle cx="100" cy="16" r="5" fill="#fff" fill-opacity=".8"/>' +
      '<text x="100" y="78" font-size="26" text-anchor="middle" fill="' + c + '" font-family="serif" font-weight="700">馬牌</text>' + hs +
      '<text x="100" y="150" font-size="17" text-anchor="middle" fill="' + c + '" font-family="sans-serif" font-weight="700">' + (label || '') + '</text>' +
      (locked ? '<text x="100" y="176" font-size="13" text-anchor="middle" fill="#8a877f" font-family="sans-serif">준비 중</text>' : '') +
      '</svg>';
  }

  /**
   * 시연용 '사진' — 진짜 사진이 아니라 직접 그린 그림입니다.
   * kind: 'good'(또렷) | 'blur'(흐릿·멀리) | 'none'(국보 아님: 'building'|'field'|'street')
   */
  function sampleScene(t, kind, noneType) {
    var W = 640, H = 480, id = 's' + Math.floor(Math.random() * 1e6);
    var sky = '<defs><linearGradient id="' + id + 'g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ec9ea"/><stop offset="1" stop-color="#e9f3fa"/></linearGradient>' +
      (kind === 'blur' ? '<filter id="' + id + 'b"><feGaussianBlur stdDeviation="7"/></filter>' : '') + '</defs>' +
      '<rect width="' + W + '" height="' + H + '" fill="url(#' + id + 'g)"/>' +
      '<circle cx="540" cy="80" r="34" fill="#fff5c2" fill-opacity=".9"/>' +
      '<path d="M0 330Q120 280 240 320T480 310T640 300V480H0Z" fill="#8fb98f"/>' +
      '<path d="M0 370Q160 340 320 372T640 360V480H0Z" fill="#6f9f6f"/>';
    var body, cap;
    if (kind === 'none') {
      cap = { building: '평범한 건물 사진(국보 아님)', field: '들판 풍경 사진(국보 아님)', street: '거리 사진(국보 아님)' }[noneType] || '국보 아님';
      if (noneType === 'building') {
        body = '<rect x="170" y="160" width="300" height="210" fill="#c9c2b6"/><rect x="170" y="150" width="300" height="14" fill="#8e8579"/>' +
          [0, 1, 2, 3].map(function (i) { return [0, 1, 2].map(function (j) { return '<rect x="' + (192 + i * 70) + '" y="' + (182 + j * 56) + '" width="40" height="36" fill="#7fa6c2"/>'; }).join(''); }).join('');
      } else if (noneType === 'street') {
        body = '<rect x="0" y="360" width="640" height="120" fill="#6c6c70"/><path d="M0 420H640" stroke="#fff" stroke-width="5" stroke-dasharray="40 30"/>' +
          '<rect x="60" y="230" width="14" height="140" fill="#555"/><rect x="40" y="224" width="54" height="12" fill="#555"/><rect x="430" y="300" width="140" height="64" rx="10" fill="#d2382f"/><circle cx="460" cy="368" r="14" fill="#222"/><circle cx="540" cy="368" r="14" fill="#222"/>';
      } else {
        body = '<path d="M80 340L130 250L180 340Z" fill="#4f7a4f"/><path d="M170 340L230 230L290 340Z" fill="#3f6a3f"/><circle cx="420" cy="300" r="40" fill="#5a8a5a"/><rect x="415" y="320" width="10" height="50" fill="#6b4a2b"/>';
      }
    } else {
      cap = '시연용 그림: ' + t.name + (kind === 'blur' ? ' (멀리서 흐릿하게)' : '');
      body = '<g transform="translate(170 40) scale(3)" color="#6d6a62" fill="currentColor">' + SHAPES[shapeKey(t)] + '</g>';
      if (kind === 'blur') body = '<g filter="url(#' + id + 'b)" opacity=".85"><g transform="translate(250 130) scale(1.4)" color="#7b786f" fill="currentColor">' + SHAPES[shapeKey(t)] + '</g></g>';
    }
    var label = '<rect x="0" y="440" width="640" height="40" fill="#2b2b2b" fill-opacity=".72"/><text x="320" y="466" font-size="19" text-anchor="middle" fill="#fff" font-family="sans-serif">' + cap + ' · 직접 그린 그림</text>';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">' + sky + body + label + '</svg>';
  }

  GO.art = { silhouette: silhouette, roofMarker: roofMarker, mapae: mapae, sampleScene: sampleScene, shapeKey: shapeKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = GO.art;
})(globalThis.GO = globalThis.GO || {});
