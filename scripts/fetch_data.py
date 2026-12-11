# -*- coding: utf-8 -*-
"""
국보몬 GO — 국가유산청 Open API에서 경주·울산 국보 데이터를 받는 스크립트 (개발 단계에서 한 번만 실행)

실행:  python scripts/fetch_data.py
결과:  data/raw/  (받은 원본 XML 그대로)   →   data/treasures.json (가공 결과)   +   docs/data-review.md (검수 목록)

[API 파라미터 — 2026-12-10 실제 응답으로 확인한 값]
  목록  https://www.khs.go.kr/cha/SearchKindOpenapiList.do
  상세  https://www.khs.go.kr/cha/SearchKindOpenapiDt.do   (ccbaKdcd, ccbaAsno, ccbaCtcd)
  ccbaKdcd(종목) = 11  → 국보           (응답의 ccmaName이 '국보')
  ccbaCtcd(시도) = 37  → 경북           (응답의 ccbaCtcdNm이 '경북'; 경주는 ccsiName == '경주시'로 거른다)
                 = 26  → 울산           (응답의 ccbaCtcdNm이 '울산', 2건)
                 ※ 45는 0건이었다(옛 울산 코드로 추정되나 쓰지 않는다).
  ccbaAsno 앞 6자리 = 옛 국보 지정번호 (예: 0000140000000 → 제14호). 응답의 <no>는 목록 순번이라 지정번호가 아니다.

[원칙]
  - API 응답에 없는 값은 지어내지 않는다. 비어 있으면 비워 두고 data-review.md에 '확인 필요'로 적는다.
  - 교사가 손으로 채우는 칸(shortDesc, lookFor, unit, onDisplay, photoVerify, tmClass, verified)은
    다시 실행해도 지워지지 않는다. (기존 treasures.json의 값을 우선 보존)
"""
import json
import os
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET

BASE = "https://www.khs.go.kr/cha"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "data", "treasures.json")
REVIEW = os.path.join(ROOT, "docs", "data-review.md")

KIND_NATIONAL_TREASURE = "11"
TARGETS = [("37", "경주시"), ("26", None)]  # (시도 코드, 시군구 이름 필터 — None이면 전체)

# 앱에서 제외하는 항목 (이유를 data-review.md에 적는다)
EXCLUDE = {
    "0003220000100": "삼국사기(2018-1): 소유자 비공개(이름이 가려져 있음)이고 API 좌표가 없어 방문 대상이 될 수 없음",
}
# 절·동굴 등 '안으로 들어가서 보는' 곳은 museum(실내 소장)으로 둔다. 야외 석조물과 달리 알림 반경이 150m다.
INDOOR_IDS = {
    "kr-nt-0026": "불국사 경내 전각 안에 모셔져 있음",
    "kr-nt-0027": "불국사 경내 전각 안에 모셔져 있음",
}

# 박물관 부지 안이지만 야외에 서 있는 석조물 → outdoor (박물관 주소로 적혀 있어 자동 판정이 museum으로 하기 때문)
OUTDOOR_IDS = {
    "kr-nt-0038": "국립경주박물관 부지 안 야외 전시로 추정(주소가 박물관) — 현장 확인 필요",
}
# 경주·울산 대상 범위(위도 하한, 경도 하한, 위도 상한, 경도 상한). regions.json의 bbox와 같은 범위
BBOX = (35.4, 128.9, 36.1, 129.6)

# 교사가 직접 채우는 칸: 다시 실행해도 보존
CURATED = ["shortDesc", "lookFor", "unit", "onDisplay", "photoVerify", "tmClass", "verified",
           "locationType", "place", "lat", "lng", "category", "era"]


def get(url, retries=3):
    """사이트가 막지 않도록 브라우저 이름을 달고, 실패하면 몇 번 다시 시도한다."""
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (education project)"})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read()
        except Exception as e:  # noqa
            print("  재시도", i + 1, e)
            time.sleep(1.5)
    raise RuntimeError("받기 실패: " + url)


def text(el, tag):
    """XML 요소 안의 글자를 꺼낸다. 없으면 빈 문자열."""
    if el is None:
        return ""
    t = el.find(tag)
    return re.sub(r"\s+", " ", (t.text or "")).strip() if t is not None else ""


def fetch_list(ctcd):
    items, page = [], 1
    while True:
        url = f"{BASE}/SearchKindOpenapiList.do?ccbaKdcd={KIND_NATIONAL_TREASURE}&ccbaCtcd={ctcd}&pageUnit=100&pageIndex={page}"
        raw = get(url)
        with open(os.path.join(RAW, f"list_{ctcd}_p{page}.xml"), "wb") as f:
            f.write(raw)
        root = ET.fromstring(raw)
        got = root.findall("item")
        items += got
        total = int(text(root, "totalCnt") or 0)
        if len(items) >= total or not got:
            break
        page += 1
    return items


def fetch_detail(ctcd, asno):
    url = f"{BASE}/SearchKindOpenapiDt.do?ccbaKdcd={KIND_NATIONAL_TREASURE}&ccbaAsno={asno}&ccbaCtcd={ctcd}"
    path = os.path.join(RAW, f"detail_{ctcd}_{asno}.xml")
    if os.path.exists(path):  # 이미 받았으면 다시 받지 않는다
        with open(path, "rb") as f:
            raw = f.read()
    else:
        raw = get(url)
        with open(path, "wb") as f:
            f.write(raw)
        time.sleep(0.3)
    return ET.fromstring(raw)


def name_of(item):
    return text(item, "ccbaMnm1")


def norm_era(raw):
    """API의 시대 문자열을 앱에서 쓰는 큰 시대 구분으로 줄인다. (첫 번째로 나오는 시대를 기준)"""
    s = raw
    table = [("신석기", "선사"), ("청동기", "선사"), ("철기", "선사"), ("선사", "선사"),
             ("통일신라", "통일신라"), ("신라", "신라"), ("가야", "가야"), ("백제", "백제"), ("고구려", "고구려"),
             ("삼국", "삼국"), ("발해", "발해"), ("고려", "고려"), ("조선", "조선"), ("대한제국", "근대")]
    best, pos = "", 10**6
    for key, val in table:
        i = s.find(key)
        if i != -1 and i < pos:
            best, pos = val, i
    return best


def norm_category(g, b, m, s, name):
    """종류(category): 앱에서 '아직 없는 종류 +2' 계산에 쓰는 간단한 분류."""
    for key, val in [("석탑", "석탑"), ("전탑", "석탑"), ("탑", "석탑"), ("승탑", "승탑"), ("석등", "석등"),
                     ("비", "비석"), ("종", "범종"), ("불상", "불상"), ("불", "불상")]:
        if key in s or (key in ("석탑", "전탑", "승탑", "석등") and key in name):
            return val
    if "회화" in b or "회화" in m:
        return "회화"
    if "기록" in g:
        return "기록유산"
    if "암각화" in name or "암각화" in s:
        return "암각화"
    if "고분" in name or "무덤" in s or "고분" in s:
        return "고분"
    if g == "유적건조물" or "건조물" in g:
        return "건축"
    if "금관" in name or "금" in s or "공예" in b:
        return "공예"
    return s or b or g or ""


def main():
    os.makedirs(RAW, exist_ok=True)
    old = {}
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            old = {t["id"]: t for t in json.load(f)}

    results, review = [], []
    for ctcd, sigungu in TARGETS:
        listed = fetch_list(ctcd)
        print(f"시도 {ctcd}: 목록 {len(listed)}건")
        for it in listed:
            if sigungu and text(it, "ccsiName") != sigungu:
                continue
            asno = text(it, "ccbaAsno")
            d = fetch_detail(ctcd, asno)
            item = d.find("item")
            name = text(item, "ccbaMnm1")
            no = int(asno[:6])
            sub = asno[6:]
            tid = f"kr-nt-{no:04d}" + ("" if set(sub) <= {"0"} else "-" + sub.strip("0"))
            lat = text(d, "latitude") or text(it, "latitude")
            lng = text(d, "longitude") or text(it, "longitude")
            if asno in EXCLUDE:
                review.append(("제외", f"{name_of(item)} — {EXCLUDE[asno]}"))
                print("  제외:", name_of(item))
                continue
            if not lat or not lng or float(lat) == 0 or float(lng) == 0:  # API가 0.0을 주는 경우가 있다 → 좌표 없음으로 본다
                lat, lng = "", ""
            elif not (BBOX[0] <= float(lat) <= BBOX[2] and BBOX[1] <= float(lng) <= BBOX[3]):
                # 범위 밖(예: 서울 좌표)이면 잘못된 좌표로 보고 비운다 → 아래에서 소장처 좌표로 보정
                review.append(("좌표 이상", f"{name_of(item)} — API 좌표({lat}, {lng})가 대상 지역 밖이라 버림"))
                lat, lng = "", ""
            addr = text(item, "ccbaLcad")
            admin = text(item, "ccbaAdmin")
            era_raw = text(item, "ccceName")
            desc = (item.find("content").text or "").strip() if item is not None and item.find("content") is not None else ""
            desc = re.sub(r"[ \t]+", " ", desc)
            museum = any(k in (addr + admin + name) for k in ["박물관", "연구소"])
            if f"kr-nt-{no:04d}" in INDOOR_IDS:
                museum = True
            if f"kr-nt-{no:04d}" in OUTDOOR_IDS:
                museum = False
            t = {
                "id": tid,
                "name": name,
                "nameHanja": text(item, "ccbaMnm2"),
                "oldNumber": f"제{no}호" + ("" if set(sub) <= {"0"} else "-" + sub.strip("0")),
                "category": norm_category(text(item, "gcodeName"), text(item, "bcodeName"), text(item, "mcodeName"),
                                          text(item, "scodeName"), name),
                "era": norm_era(era_raw),
                "eraRaw": era_raw,
                "address": addr,
                "lat": float(lat) if lat else None,
                "lng": float(lng) if lng else None,
                "region": "ulsan" if ctcd == "26" else "gyeongju",
                "locationType": "museum" if museum else "outdoor",
                "place": admin,
                "onDisplay": None,
                "shortDesc": "",
                "lookFor": "",
                "unit": "",
                "officialDescription": desc,
                "imageUrl": text(item, "imageUrl"),
                "source": "국가유산청 국가유산포털",
                "photoVerify": False,
                "tmClass": "",
                "verified": False,
                            }
            # 교사가 채운 값은 보존
            if tid in old:
                for k in CURATED:
                    if k in old[tid] and old[tid][k] not in (None, ""):
                        t[k] = old[tid][k]
                    elif k in ("photoVerify", "verified", "onDisplay") and k in old[tid]:
                        t[k] = old[tid][k]
            results.append(t)
            print("  ", tid, name, t["category"], t["era"], t["locationType"])

    # 좌표가 없는 항목은 같은 소장처(place)의 다른 항목 좌표를 빌려 온다. (박물관 소장 유물은 소장처 좌표를 쓰는 것이 원칙)
    fixed = []
    for r in results:
        if r["lat"] is None:
            mate = next((o for o in results if o["place"] == r["place"] and o["lat"] is not None), None)
            if mate:
                r["lat"], r["lng"] = mate["lat"], mate["lng"]
                fixed.append(f"{r['id']} {r['name']} — 같은 소장처({r['place']}) 항목 {mate['id']}의 좌표를 빌려 옴")
    results.sort(key=lambda x: (x["region"], x["id"]))
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    print("저장:", OUT, len(results), "건")

    # ── 검수 목록 작성 ──
    lines = ["# 데이터 검수 체크리스트", "",
             "`scripts/fetch_data.py`가 자동으로 만든 목록입니다. 교사가 확인한 뒤 `data/treasures.json`을 고칩니다.",
             "(다시 실행해도 shortDesc·lookFor·unit·onDisplay·photoVerify·tmClass·verified·locationType 등 손으로 고친 값은 보존됩니다.)", "",
             f"- 전체 {len(results)}건 (경주 {sum(1 for r in results if r['region']=='gyeongju')}, 울산 {sum(1 for r in results if r['region']=='ulsan')})", ""]
    lines += ["## 0. 자동 처리 내역", ""]
    lines += [f"- {k}: {v}" for k, v in review] or ["- 제외한 항목 없음"]
    lines += [f"- 좌표 보정: {x}" for x in fixed]
    lines += [f"- 야외(outdoor) 지정: {k} — {v}" for k, v in OUTDOOR_IDS.items()]
    lines += [f"- 실내(museum) 지정: {k} — {v}" for k, v in INDOOR_IDS.items()]
    lines += ["- 소재지(API의 시도·시군구) 기준이라, '경주 ○○'이라는 이름이어도 서울 국립중앙박물관 등 다른 지역 소장품은 포함하지 않음", ""]
    miss = [r for r in results if r["lat"] is None or r["lng"] is None]
    lines += ["## 1. 좌표 누락 (확인 필요)", ""] + ([f"- {r['id']} {r['name']}" for r in miss] or ["- 없음"]) + [""]
    lines += ["## 2. 박물관·실내 소장으로 추정된 항목 (locationType=museum) — 좌표가 소장처인지, 상설 전시 중인지(onDisplay) 확인", ""]
    for r in results:
        if r["locationType"] == "museum":
            lines.append(f"- [ ] {r['id']} {r['name']} — 주소: {r['address'] or '(없음)'} / 좌표: {r['lat']}, {r['lng']} / onDisplay: {r['onDisplay']}")
    lines += ["", "## 3. 시대를 자동으로 분류하지 못한 항목 (era 비어 있음)", ""]
    lines += [f"- {r['id']} {r['name']} — 원문 시대: {r['eraRaw'] or '(없음)'}" for r in results if not r["era"]] or ["- 없음"]
    lines += ["", "## 4. 주소가 비어 있는 항목", ""]
    lines += [f"- {r['id']} {r['name']}" for r in results if not r["address"]] or ["- 없음"]
    lines += ["", "## 5. 전체 목록 (종류·시대·위치 구분)", "", "| id | 이름 | 종류 | 시대 | 구분 | 소재지/관리 |", "|---|---|---|---|---|---|"]
    for r in results:
        lines.append(f"| {r['id']} | {r['name']} | {r['category']} | {r['era']} | {r['locationType']} | {r['place']} |")
    lines += ["", "## 6. 교사가 할 일", "",
              "- [x] 모든 항목의 `shortDesc`, `lookFor` 검수 후 `verified: true` (2026-12-11 `docs/검수표.html`로 33건 검수 완료)",
              "- [x] 사진 인증 대상 17점 확정 (티처블 머신 모델을 이 17점 + 국보아님으로 학습함)",
              "- [x] 경주 관문 지정 국보 6점 확정 (다보탑·삼층석탑·첨성대·감은사지 쌍탑·금관총 금관·성덕대왕신종)",
              "- [x] `data/quiz.json` 19문항 검수 후 `verified: true`",
              "- [ ] 박물관 소장 유물 15점의 `onDisplay`(상설 전시 여부) 확인 — 지금은 모두 null(미확인). false로 바꾸면 추천에서 제외됨",
              "- [ ] `unit`(관련 교과 단원) 입력 — 선택 사항, 지금은 모두 비어 있음 (비어 있어도 앱은 동작함)",
              "- [ ] 국립경주박물관 앞뜰의 고선사지 삼층석탑(kr-nt-0038)을 야외로 둔 것이 맞는지 현장 확인"]
    with open(REVIEW, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("저장:", REVIEW)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
