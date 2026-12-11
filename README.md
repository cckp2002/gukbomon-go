# 국보몬 GO

근처 국보를 알려 주고, 직접 찍은 사진을 AI가 확인해 도감에 모아 주는 역사 탐방 웹앱 (경주·울산 국보 33점).
교육대학원 「AI 기초와 활용」 기말 프로젝트. 순수 HTML + CSS + JavaScript, 서버·키·로그인 없음.

- 프로젝트 명세: [CLAUDE.md](CLAUDE.md)
- 설명서 초안: [docs/설명서_초안.md](docs/설명서_초안.md)
- **해야 할 일(교사)**: [docs/data-review.md](docs/data-review.md) → [docs/티처블머신_안내.md](docs/티처블머신_안내.md) → [docs/배포_안내.md](docs/배포_안내.md)

## 내 컴퓨터에서 열어 보기
```
python scripts/dev_server.py
```
브라우저에서 `http://localhost:8765` 를 엽니다. 첫 화면의 **"시연 모드로 둘러보기"**로 모든 기능을 현장 없이 체험할 수 있습니다.

## 폴더
| 위치 | 내용 |
|---|---|
| `index.html`, `css/`, `js/` | 앱 (모듈별 역할은 각 파일 맨 위 주석) |
| `js/config.js` | **모든 규칙의 기준 숫자** (반경, 확률 기준, 칭호, 추천 점수 …) |
| `data/` | `treasures.json`(국보), `regions.json`(관문), `quiz.json`(시험 문항) |
| `model/gyeongju-ulsan/` | 티처블 머신 모델 3개 파일을 넣는 곳 (지금은 비어 있음) |
| `samples/`, `assets/` | 시연용 그림, 마패·아이콘 (직접 그린 그림, `scripts/make_assets.js`로 생성) |
| `scripts/` | `fetch_data.py`(국보 데이터 받기), `test_rules.js`(규칙 테스트), `dev_server.py`, `make_assets.js` |
| `docs/` | 설명서 초안, 안내 문서, 프롬프트 기록, 데이터 검수 목록 |

## 규칙 테스트
```
node scripts/test_rules.js
```
근처 알림·탐지 단계·후보 좁히기·수집 인정·미션·관문 시험·추천 규칙이 명세대로 동작하는지 31개 항목을 확인합니다.
