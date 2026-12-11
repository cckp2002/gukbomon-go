/* ============================================================
 * config.js — 국보몬 GO 기준값 모음
 * 모든 "규칙(AI ① 규칙으로 판단)"의 숫자는 이 파일 한 곳에만 둡니다.
 * 숫자를 바꾸고 싶으면 여기만 고치면 됩니다. 값마다 '왜 이 값인지'를 적어 두었습니다.
 * ============================================================ */
(function (GO) {
  'use strict';

  GO.CONFIG = {
    // ── 6-1. 근처 알림 ──────────────────────────────────────────
    // 알림 반경(m): 야외 유적은 탑·비석 주변이 넓어서 300m, 박물관·사찰 실내는 건물 안이라 150m
    ALERT_RADIUS: { outdoor: 300, museum: 150 },
    // 같은 국보 알림을 다시 띄우지 않는 시간(분): 같은 자리에서 알림이 계속 울리는 것을 막기 위해
    ALERT_COOLDOWN_MIN: 30,

    // ── 6-2. 사진 판별 ──────────────────────────────────────────
    // 후보 좁히기 반경(m): GPS 오차(수십 m)와 유적 부지 크기를 감안한 값
    CANDIDATE_RADIUS: 500,
    // 수집 인정: 1위 확률이 0.80 이상이고 2위와 0.20 이상 차이 나야 '확실하다'고 본다
    SUCCESS_PROB: 0.80,
    SUCCESS_MARGIN: 0.20,
    // 1위 확률이 0.50~0.80이면 "조금 더 가까이, 정면에서 다시" 안내
    RETRY_PROB: 0.50,
    // 티처블 머신의 '국보 아님' 클래스 이름 (모델의 클래스 이름과 똑같아야 함)
    NONE_CLASS: '국보아님',

    // ── 7-1. 탐지기 단계 (거리 m) ──────────────────────────────
    DETECT: {
      OUT_OF_RANGE: 5000,   // 이보다 멀면 '탐지 범위 밖'
      WEAK_MAX: 5000,       // 5km ~ 1km: 약한 기운
      SENSED_MAX: 1000,     // 1km ~ 알림 반경: 기운 감지
      // 경계에서 단계가 깜빡이지 않도록 '들어갈 때'와 '나갈 때' 거리를 다르게 둔다(히스테리시스)
      EXIT_MARGIN: { found: 50, sensed: 100, weak: 250 },
      BAD_GPS_ACCURACY: 100 // 위치 오차가 100m를 넘으면 단계를 올리지 않고 '위치 신호가 약해요' 표시
    },
    // ── 7-1. 방향 표시(나침반) ─────────────────────────────────
    COMPASS: {
      // 자북 → 진북 보정값(도). 나침반 센서는 '자북'을 가리키지만 GPS 방위각은 '진북' 기준이다.
      // 한국은 자북이 진북보다 서쪽으로 약 8~9° 치우쳐 있다(서편 편각, 부호는 동쪽이 +).
      // 값은 지자기 모델(NOAA/NCEI WMM)의 경주 부근 값을 어림한 것이며, 해마다 조금씩 바뀐다. (교사 확인 필요)
      DECLINATION_DEG: -8.5,
      SMOOTH_SAMPLES: 10,        // 센서 값이 흔들리므로 최근 10개를 평균 내어 부드럽게 움직인다
      STALE_MS: 3000,            // 센서 값이 3초 넘게 안 들어오면 '센서 없음'으로 보고 다음 방법으로 넘어간다
      GPS_HEADING_MIN_SPEED: 1,  // 걷는 속도(약 1m/s) 이상일 때만 GPS 이동 방향(coords.heading)을 믿는다
      UPDATE_MS: 100,            // 센서는 초당 수십 번 오므로 화면은 0.1초에 한 번만 갱신
      IOS_BAD_ACCURACY: 30       // iOS가 알려 주는 나침반 오차가 30°를 넘으면 '보정하세요' 안내
    },
    // 단계별 스캔선이 한 바퀴 도는 시간(초): 가까울수록 빨라진다
    SWEEP_SECONDS: { out: 8, weak: 6, sensed: 3, found: 1.6 },

    // ── 4. 칭호 (수집한 국보 수) ───────────────────────────────
    TITLES: [
      { min: 0, name: '견습 탐방가' },
      { min: 3, name: '국보 트레이너' },
      { min: 10, name: '국보 명인' },
      { min: 20, name: '국보 대가' }
    ],

    // ── 6-3-1. 관문 시험 ───────────────────────────────────────
    QUIZ_COUNT: 3,   // 한 번에 내는 문항 수
    QUIZ_PASS: 2,    // 이 개수 이상 맞히면 통과

    // ── 6-4. 다음 탐방지 추천 점수 ─────────────────────────────
    RECOMMEND: {
      NEW_ERA: 3,          // 아직 하나도 못 모은 시대
      NEW_CATEGORY: 2,     // 아직 없는 종류(석탑·불상 등)
      MISSION_NEED: 2,     // 진행 중인 미션에 필요
      GATE_NEED: 3,        // 열려 있는 관문의 지정 국보
      DIST_PENALTY_PER_KM: 0.2,
      DIST_PENALTY_MAX: 4,
      TOP: 3
    },

    // ── 8. 시연 모드 ───────────────────────────────────────────
    DEMO: {
      START_OFFSET_M: 50,    // '이 국보 근처로 이동' 시 떨어진 거리
      WALK_RATIO: 0.35,      // 한 번 걸을 때 남은 거리의 35%만큼 다가감
      WALK_MIN_M: 150,       // 단, 최소 150m는 이동 (너무 오래 걸리지 않게)
      AUTO_WALK_MS: 1200,    // 자동 걷기 간격
      DEFAULT_START: { lat: 35.5384, lng: 129.3114, label: '울산 시내' } // 울산에서 출발하면 관문 시연이 가장 빠르다
    },

    // ── 기타 ────────────────────────────────────────────────────
    MAP_DEFAULT: { lat: 35.8350, lng: 129.2250, zoom: 11 },  // 지도 첫 화면: 경주
    PHOTO_MAX_SIDE: 800,   // 저장할 사진의 긴 변(px): 브라우저 저장 공간을 아끼기 위해 줄인다
    MODEL_DIR: 'model/gyeongju-ulsan/',
    CDN: {
      LEAFLET_JS: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
      LEAFLET_CSS: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
      TFJS: 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@1.3.1/dist/tf.min.js',
      TM_IMAGE: 'https://cdn.jsdelivr.net/npm/@teachablemachine/image@0.8/dist/teachablemachine-image.min.js'
    }
  };

  /* 작은 도우미 모음 */
  GO.util = {
    /** 한글 받침 유무에 따라 조사를 붙인다: josa('다보탑','을/를') → '다보탑을', josa('첨성대','을/를') → '첨성대를' */
    josa: function (word, pair) {
      var parts = pair.split('/');
      var ch = word.charCodeAt(word.length - 1);
      var hasFinal = ch >= 0xAC00 && ch <= 0xD7A3 && ((ch - 0xAC00) % 28) !== 0;
      // '으로/로'는 ㄹ받침이면 '로'를 쓴다
      if (pair === '으로/로' && hasFinal && (ch - 0xAC00) % 28 === 8) hasFinal = false;
      return word + (hasFinal ? parts[0] : parts[1]);
    },
    esc: function (s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
  };
})(globalThis.GO = globalThis.GO || {});
