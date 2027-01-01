#!/usr/bin/env python3
"""bykosh.com AdSense 2R 보완(phase2-polish, 2027-01-01) 적용 스크립트.

1단계 수술(adsense_phase1.py) 뒤 `main 44f55cf` 상태에 한 번만 실행한다. 모든 변경의
원문을 `tools/adsense_phase1_restore_manifest.json` 의 `phase2_20270101` 블록에 기록해
`tools/adsense_phase1_restore.py` 가 2R 변경 → 1단계 수술 순서로 되돌릴 수 있게 한다.

항목
1. /about/ 구정체성·구수치·AI 반복 문구 정리 (head meta·JSON-LD·main 전체 교체)
2. 유지 13쪽 활성 DOM(<template data-bk-p1> 밖)의 noindex 내부 링크 → <span> 평문 전환
   (about 은 1번 전면 개정으로 함께 소멸, 나머지 12쪽 95개)
3. "무료 계산기 26종" 등 공개 범위(핵심 계산기 8종)와 어긋나는 수치 문구 정리
4. #deep-guide·#editorial-standard <details open> → <section>+<h2> 시맨틱 노출
5. robots.txt /deals/ 주석 오탈자 수정 (상시)
6. /unemployment-calculator/ 정적 DOM 초기 결과를 JS 초기 계산값과 1:1 일치 (상시)
"""
import io
import json
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MANIFEST_PATH = os.path.join(ROOT, "tools", "adsense_phase1_restore_manifest.json")
P2_KEY = "phase2_20270101"

KEEP_PAGES = [
    "index.html", "juhyu-calculator/index.html", "net-pay-calculator/index.html",
    "severance-calculator/index.html", "unemployment-calculator/index.html",
    "year-end-tax-calculator/index.html", "health-dependent-calculator/index.html",
    "jeonse-wolse-calculator/index.html", "youth-benefit-calculator/index.html",
    "2027-changes/index.html", "about/index.html", "contact/index.html", "privacy.html",
]
CALC_PAGES = [p for p in KEEP_PAGES if p.endswith("-calculator/index.html")]

TEMPLATE_RE = re.compile(r'<template\b[^>]*\bdata-bk-p1="[^"]*"[^>]*>.*?</template>', re.S)
ANCHOR_RE = re.compile(r'<a\b([^>]*)>(.*?)</a>', re.S)

# ---------------------------------------------------------------------------
# 1) /about/ 새 본문
# ---------------------------------------------------------------------------
ABOUT_TITLE = "bykosh 소개 | 2027 알바·자취·사회초년생 돈·제도 계산기 8종"
ABOUT_DESC = ("bykosh.com은 2027년 알바·자취·사회초년생의 돈과 제도를 다루는 개인 운영 사이트입니다. "
              "주휴수당·실수령액·퇴직금·실업급여·연말정산·건강보험 피부양자·전월세·청년 지원금 계산기 8종과 "
              "2027년 달라지는 제도 44개를 1차 법령·고시 원문으로 확인해 정리했습니다.")
ABOUT_OG_DESC = ("2027 알바·자취·사회초년생 돈·제도 — 계산기 8종과 2027년 달라지는 제도 44개를 "
                 "1차 법령·고시 원문으로 확인해 정리한 bykosh.com의 소개와 편집 원칙.")
ABOUT_TW_DESC = ("2027 알바·자취·사회초년생 돈·제도 계산기 8종과 2027년 달라지는 제도 44개. "
                 "1차 법령·고시 원문 확인 기준과 운영 방식을 정리했습니다.")

ABOUT_MAIN = """  <main id="main">
    <h1>bykosh 소개</h1>
    <p class="doc-sub">bykosh.com · 개인 운영 · 최종 수정 2027년 1월 1일</p>

    <p class="lead">
      bykosh.com은 <strong>2027년 알바·자취·사회초년생의 돈과 제도</strong>를 계산기와 표로 정리한 개인 운영 사이트입니다.
      주휴수당·실수령액·퇴직금·실업급여·연말정산·건강보험 피부양자·전월세·청년 지원금 계산기 8종과
      「2027년 달라지는 내 돈·세금·복지 총정리」를 회원가입이나 설치 없이 바로 쓸 수 있습니다.
    </p>

    <h2>1. 공개한 계산기와 정리</h2>
    <p>2027년 1월 1일 기준으로 아래 9개 페이지를 운영합니다. 각 페이지에 기준 확인일과 근거 법령·고시를 적었습니다.</p>
    <div class="inv">
      <div class="inv-row">
        <span class="inv-k">핵심 계산기 8종</span>
        <p class="inv-v">
          알바 급여·주휴수당(<a href="/juhyu-calculator/">/juhyu-calculator/</a>),
          4대보험 vs 3.3% 실수령액(<a href="/net-pay-calculator/">/net-pay-calculator/</a>),
          퇴직금·미사용 연차수당(<a href="/severance-calculator/">/severance-calculator/</a>),
          실업급여·구직급여(<a href="/unemployment-calculator/">/unemployment-calculator/</a>),
          연말정산 환급금(<a href="/year-end-tax-calculator/">/year-end-tax-calculator/</a>),
          2027 건강보험 피부양자 자격·탈락(<a href="/health-dependent-calculator/">/health-dependent-calculator/</a>),
          전세 vs 월세 손익 비교(<a href="/jeonse-wolse-calculator/">/jeonse-wolse-calculator/</a>),
          2027 청년 지원금 통합(<a href="/youth-benefit-calculator/">/youth-benefit-calculator/</a>)
        </p>
        <a class="inv-go" href="/#tools">계산기 모음 →</a>
      </div>
      <div class="inv-row">
        <span class="inv-k">2027 총정리</span>
        <p class="inv-v">「2027년 달라지는 내 돈·세금·복지 총정리」 — 2027년 시행이 확정됐거나 발표된 변화 44개를 확정·발표안으로 구분해 정리하고, 내 조건 필터와 확인 체크리스트를 붙였습니다(<a href="/2027-changes/">/2027-changes/</a>).</p>
        <a class="inv-go" href="/2027-changes/">2027 총정리 보기 →</a>
      </div>
      <div class="inv-row">
        <span class="inv-k">운영 안내</span>
        <p class="inv-v">사이트 소개(<a href="/about/">/about/</a>) · 문의(<a href="/contact/">/contact/</a>) · 개인정보처리방침(<a href="/privacy.html">/privacy.html</a>)</p>
      </div>
    </div>

    <h2>2. 어떻게 만드나요</h2>
    <p>모든 페이지는 직접 작성한 정적 HTML·CSS·JavaScript로 만들어 GitHub Pages에 올립니다. 콘텐츠 기준은 다음 네 가지입니다.</p>
    <ul>
      <li><strong>원문 확인</strong> — 국가법령정보센터·고용노동부·보건복지부·국세청·금융위원회의 법령·고시·보도자료 원문을 열어 보고 계산식과 표로 옮깁니다. 블로그나 검색 요약만 보고 쓰지 않습니다.</li>
      <li><strong>확인 날짜 표기</strong> — 최저임금·요율·상한처럼 바뀔 수 있는 값은 페이지마다 기준 확인일과 근거 조문·고시 번호를 함께 적습니다.</li>
      <li><strong>확정과 발표안 구분</strong> — 공포·고시로 정해진 값만 ‘확정’으로 적고, 정부 발표안·입법예고·국회 대기 값은 따로 표시합니다.</li>
      <li><strong>틀린 것은 고칩니다</strong> — 오류를 알려 주시면 원문을 다시 확인해 수정하고 확인 날짜를 갱신합니다. 정정 요청은 <a href="/contact/">문의</a>로 받습니다.</li>
    </ul>

    <h2>3. 어떤 기준으로 확인하나요</h2>
    <p>숫자마다 아래 1차 출처를 직접 열어 확인하고, 확인한 날짜를 페이지에 적습니다.</p>
    <div class="inv">
      <div class="inv-row">
        <span class="inv-k">최저임금·주휴수당</span>
        <p class="inv-v">고용노동부 고시 제2026-60호(2026-08-05)의 2027년 시간급 <strong>10,700원</strong>(월 209시간 환산 2,236,300원)과 근로기준법 제18조③·제55조, 같은 법 시행령 제7조의 주휴·가산 조항을 확인했습니다.</p>
      </div>
      <div class="inv-row">
        <span class="inv-k">4대보험·건강보험</span>
        <p class="inv-v">2027년 근로자 부담은 국민연금 5.0% · 건강보험 3.595%(7.19%의 절반) · 장기요양 0.4997%(대통령령 제37003호) · 고용보험 1.0%로 합계 10.0947%입니다. 건강보험 보수월액 상한 9,431,580원은 보건복지부 고시 제2026-280호로 확인했습니다.</p>
      </div>
      <div class="inv-row">
        <span class="inv-k">실업급여·퇴직금</span>
        <p class="inv-v">2027년 1월 1일 이후 이직자부터 1일 하한 68,480원·상한 70,568원(고용보험법 시행령 제68조, 대통령령 제37052호, 2026-12-31 공포)을 적용합니다. 기준은 신청일이 아니라 이직일입니다.</p>
      </div>
      <div class="inv-row">
        <span class="inv-k">세금·연말정산·지원금</span>
        <p class="inv-v">소득세법·조세특례제한법·지방세법 조문과 국세청·금융위원회·보건복지부 원문으로 확인합니다. 예로 월세 세액공제 한도 1,400만 원과 청년 17%(조세특례제한법 제95조의2①, 법률 제22152호)는 확인했고, 청년의 구체적 범위는 시행령에서 정하는 값이라 정부 발표 기준을 발표안으로 따로 표시합니다.</p>
      </div>
    </div>

    <h2>4. 운영 방식</h2>
    <ul>
      <li>서버가 없는 정적 사이트입니다. 계산기에 입력한 값은 서버로 보내지 않고 브라우저 안에서만 계산하며, 페이지를 닫으면 남지 않습니다.</li>
      <li>개인정보를 입력받는 회원 기능이 없습니다. 문의 메일을 보내실 때 적어 주신 주소와 내용은 답변 목적으로만 쓰고, 답변이 끝나면 보관할 이유가 없는 내용은 삭제합니다. 자세한 내용은 <a href="/privacy.html">개인정보처리방침</a>에 있습니다.</li>
      <li>내용이 바뀌면 첫 화면과 <a href="/sitemap.xml">사이트맵</a>을 함께 갱신하고, 페이지의 최종 수정일과 기준 확인일을 고칩니다.</li>
    </ul>

    <h2>5. 비용과 광고</h2>
    <p>도메인과 호스팅 같은 운영비는 광고로 충당합니다. Google AdSense 등 맞춤형 광고가 게재될 수 있으며, 광고가 게재될 때 쓰이는 쿠키와 맞춤 광고를 끄는 방법은 <a href="/privacy.html">개인정보처리방침</a>에 정리해 두었습니다.</p>
    <ul>
      <li><strong>광고 클릭을 요구하지 않습니다</strong> — 광고를 눌러 달라거나, 광고와 무관한 버튼처럼 꾸미는 배치는 하지 않습니다.</li>
      <li><strong>계산 결과와 광고는 무관합니다</strong> — 계산기 값은 어떤 광고가 표시되는지에 따라 바뀌지 않습니다.</li>
    </ul>

    <h2>6. 이 사이트가 하지 않는 일</h2>
    <ul>
      <li>법률·세무·노무 상담을 대신하지 않습니다. 급여 계산기는 참고용이며, 실제 급여·보험료·환급액은 근로계약서와 회사 규정, 개인 조건에 따라 달라질 수 있습니다.</li>
      <li>이름·연락처·계좌 같은 개인정보를 모으거나 판매하지 않습니다.</li>
    </ul>

    <h2>7. 운영자와 연락</h2>
    <p>운영: <strong>bykosh</strong> (개인 운영, 1인 제작)</p>
    <p>오류 신고, 정정 요청, 광고 문의는 <a href="/contact/">문의 페이지</a>에 정리한 메일 주소로 보내 주세요.</p>

    <h2>8. 업데이트 기록</h2>
    <ul>
      <li><strong>2027-01-01</strong> — 사이트를 2027년 알바·자취·사회초년생 돈·제도에 맞춰 정리했습니다. 공개 범위를 핵심 계산기 8종과 「2027년 달라지는 내 돈·세금·복지 총정리」로 좁히고, 각 계산기의 기준 확인일을 2027-01-01로 맞췄습니다.</li>
      <li><strong>2026-12-31</strong> — 2027년 시행이 확정된 기준을 계산기에 반영했습니다. 장기요양보험료율 0.9994%(대통령령 제37003호, 2026-12-29 공포), 고용보험료율 2.0%(근로자 1.0%), 실업급여 상한 70,568원(대통령령 제37052호), 건강보험료 2027년 상·하한(고시 제2026-280호)입니다.</li>
      <li><strong>2026-12-08</strong> — 소개·문의 페이지를 만들고 전체 페이지 푸터에 연결했습니다.</li>
    </ul>

    <div class="next">
      <a class="primary" href="/contact/">문의하기 →</a>
      <a href="/privacy.html">개인정보처리방침</a>
      <a href="/">2027 생활 계산기 보러 가기</a>
    </div>
  </main>"""

# ---------------------------------------------------------------------------
# 3) "26종" 수치 문구 정리 (파일, part, before, after, 기대 치환 횟수)
# ---------------------------------------------------------------------------
COUNT_EDITS = [
    ("index.html", "home-changes-card-desc",
     "확정·공포 전 44개 변화를 내 조건만 골라 체크 — 무료 계산기 26종 연결",
     "확정·공포 전 44개 변화를 내 조건만 골라 체크 — 핵심 계산기 8종 연결", 1),
    ("2027-changes/index.html", "twitter-description",
     "무료 계산기 26종으로 연결합니다.",
     "핵심 계산기 8종으로 연결합니다.", 1),
    ("2027-changes/index.html", "stats-chip",
     "<span>무료 계산기 26종 연결</span>",
     "<span>핵심 계산기 8종 연결</span>", 1),
    ("2027-changes/index.html", "dir-heading",
     "내 경우를 바로 계산해 보기 — 무료 계산기 26종</h2>",
     "내 경우를 바로 계산해 보기 — 핵심 계산기 8종과 관련 계산기</h2>", 1),
    ("2027-changes/index.html", "faq-jsonld-and-screen",
     "2027년 기준 계산기 26종 기준표",
     "2027년 기준 핵심 계산기 8종 기준표", 2),
    ("2027-changes/index.html", "method-line",
     "2027년 기준 계산기 26종의 기준표",
     "2027년 기준 핵심 계산기 8종의 기준표", 1),
]

# ---------------------------------------------------------------------------
# 4) <details> → 시맨틱 <section>+<h2> 전환 뒤 필요한 최소 CSS (juhyu 는 기존 규칙 있음)
# ---------------------------------------------------------------------------
ACC_OPEN_CSS = """.sec .acc-open>.acc-sum{display:flex;align-items:center;gap:10px;min-height:52px;padding:15px 18px 4px}
.sec .acc-open>.acc-sum h2{margin:0;font-size:16px;font-weight:800;letter-spacing:-.03em;line-height:1.42}
.sec .acc-open>.acc-body{padding:8px 18px 18px}
.sec .acc-open .info{background:transparent;box-shadow:none;padding:0}
.sec .acc-open .tblwrap{box-shadow:none;border:1px solid var(--line)}"""

# ---------------------------------------------------------------------------
# 5) robots.txt 주석 (상시)
# ---------------------------------------------------------------------------
ROBOTS_BEFORE = '# /deals/ 는 <meta name="robots" content="noindex, follow">를 크롤러가 읽을 수 있도록\n# Disallow 하지 않는다(사이트맵 미포함으로 색인 제외).'
ROBOTS_AFTER = '# /deals/는 Disallow 하지 않는다 — <meta name="robots" content="noindex, follow">를\n# 크롤러가 읽을 수 있게 두고, 사이트맵에서 빼서 색인을 제외한다.'

# ---------------------------------------------------------------------------
# 6) /unemployment-calculator/ 정적 DOM 초기값 = JS 초기 계산값 (Playwright 실측, 상시)
# ---------------------------------------------------------------------------
UNEMP_SYNC = [
    ("badgeYear", '<span class="rb" id="badgeYear">2026년 이직 기준</span>',
     '<span class="rb" id="badgeYear">2027년 이직 기준 · 확정 기준</span>'),
    ("unempBig", '<span id="unempBig">12,258,000</span>', '<span id="unempBig">12,326,400</span>'),
    ("unempSub", '<p class="rsub" id="unempSub">1일 68,100원(상한액) × 소정급여일수 180일</p>',
     '<p class="rsub" id="unempSub">1일 68,480원(하한액 적용) × 소정급여일수 180일</p>'),
    ("gridDaily", '<span class="v" id="gridDaily">68,100원</span>', '<span class="v" id="gridDaily">68,480원</span>'),
    ("gridMonth", '<span class="v" id="gridMonth">2,043,000원</span>', '<span class="v" id="gridMonth">2,054,400원</span>'),
    ("gridApply", '<span class="v good" id="gridApply">상한액 적용</span>', '<span class="v good" id="gridApply">하한액 적용</span>'),
    ("unempWarn", '<div class="warnbox" id="unempWarn"></div>',
     '<div class="warnbox" id="unempWarn"><b>하한액 적용</b> — 평균임금의 60%(68,478원)가 최저구직급여일액(10,700원 × 80% × 8시간 = 68,480원)보다 낮아 하한액으로 계산했습니다.<br><b>2027년 기준</b> — 최저임금 10,700원 확정(고용노동부 고시 제2026-60호)으로 하한액은 8시간 기준 68,480원, 상한액은 70,568원(기초일액 상한 117,614원 × 60%, 고용보험법 시행령 §68, 대통령령 제37052호, 2026-12-31 공포·2027-01-01 시행)입니다. 2026-12-31 이전 이직자는 2027년에 급여를 받아도 종전 상한 68,100원·하한 66,048원이 적용됩니다.<br><b>대기기간 7일</b> — 실업 신고일부터 7일은 구직급여가 지급되지 않습니다(고용보험법 제49조). 소정급여일수에서 차감되지는 않습니다.<br><b>수급기간 12개월</b> — 이직일 다음 날부터 12개월 안에 소정급여일수를 모두 받아야 합니다(제48조). 4주 단위 실업인정을 받아야 지급됩니다.</div>'),
    ("dAvg", '<span class="v num" id="dAvg">115,385원</span>', '<span class="v num" id="dAvg">114,130원</span>'),
    ("dBase", '<span class="v num" id="dBase">113,500원</span>', '<span class="v num" id="dBase">114,130원</span>'),
    ("dRate", '<span class="v num" id="dRate">68,100원</span>', '<span class="v num" id="dRate">68,478원</span>'),
    ("dUpperLbl", '<span class="k" id="dUpperLbl">2026년 1일 상한액</span>', '<span class="k" id="dUpperLbl">2027년 1일 상한액</span>'),
    ("dUpper", '<span class="v num" id="dUpper">68,100원</span>', '<span class="v num" id="dUpper">70,568원</span>'),
    ("dLowerLbl", '<span class="k" id="dLowerLbl">2026년 1일 하한액 <span class="opt">8시간</span></span>',
     '<span class="k" id="dLowerLbl">2027년 1일 하한액 <span class="opt">8시간</span></span>'),
    ("dLower", '<span class="v num" id="dLower">66,048원</span>', '<span class="v num" id="dLower">68,480원</span>'),
    ("dBasis", '<span class="v" id="dBasis">상한액 적용</span>', '<span class="v" id="dBasis">하한액 적용</span>'),
    ("dDaily", '<span class="v num" id="dDaily">68,100원</span>', '<span class="v num" id="dDaily">68,480원</span>'),
    ("dTotal", '<span class="v num" id="dTotal">12,258,000원</span>', '<span class="v num" id="dTotal">12,326,400원</span>'),
    ("eReason", '<span id="eReason">비자발적 이직(권고사직·계약만료·해고 등)</span>',
     '<span id="eReason">비자발적 이직(권고사직·계약만료·정리해고 등)</span>'),
    ("chkDays", '<div class="checkline" id="chkDays">', '<div class="checkline ok" id="chkDays">'),
    ("days3m", '<input id="days3m" type="text" inputmode="numeric" value="91"',
     '<input id="days3m" type="text" inputmode="numeric" value="92"'),
]


def read(path):
    with io.open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def write(path, text):
    with io.open(os.path.join(ROOT, path), "w", encoding="utf-8") as f:
        f.write(text)


def url_to_file(url):
    if url == "/":
        return "index.html"
    if url.endswith("/"):
        return url.lstrip("/") + "index.html"
    return url.lstrip("/")


def robots_map():
    out = {}
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if not d.startswith(".") and d not in ("tools", "node_modules", "deliverables")]
        for fn in filenames:
            if not fn.endswith(".html"):
                continue
            p = os.path.relpath(os.path.join(dirpath, fn), ROOT).replace(os.sep, "/")
            s = read(p)
            head = s[:s.find("</head>")] if "</head>" in s else s
            mt = re.search(r'<meta\s+name="robots"\s+content="([^"]+)"', head)
            out[p] = mt.group(1) if mt else None
    return out


def resolve_target(href, src_file):
    h = href.split("#")[0].split("?")[0].strip()
    if not h or h.startswith(("http://", "https://", "mailto:", "tel:", "data:", "javascript:", "//")):
        return None
    if h.startswith("/"):
        path = h.lstrip("/")
    else:
        base = os.path.dirname(src_file)
        path = os.path.normpath(os.path.join(base, h)).replace(os.sep, "/")
    if h.endswith("/") or path == "" or os.path.isdir(os.path.join(ROOT, path)):
        path = (path.rstrip("/") + "/index.html").lstrip("/")
    return path


def main():
    with io.open(MANIFEST_PATH, encoding="utf-8") as f:
        m = json.load(f)
    if m.get(P2_KEY):
        raise SystemExit("phase2_20270101 기록이 이미 있습니다 — 재실행하지 않습니다.")
    if not m.get("active"):
        raise SystemExit("phase1 manifest 가 active 가 아닙니다.")

    robots = robots_map()
    rec = {
        "applied_at": "2027-01-01", "active": True, "branch": "adsense/phase2-polish-20270101",
        "base": "origin/main 44f55cf",
        "note": ("2R 보완. about_rewrite·link_edits·css_edits·details_converted·text_edits 는 "
                 "adsense_phase1_restore.py 가 phase2 되돌리기로 복원하고, permanent_edits 는 복구 후에도 유지한다."),
        "about_rewrite": [], "link_edits": [], "css_edits": [], "details_converted": [],
        "text_edits": [], "permanent_edits": {}, "counts": {},
    }

    # ------------------------------------------------------------------
    # 1) about/index.html
    # ------------------------------------------------------------------
    s = read("about/index.html")
    about_edits = [
        ("title", "<title>bykosh 소개 | 생활 계산기·가이드를 만드는 원칙과 운영 방식</title>",
         f"<title>{ABOUT_TITLE}</title>"),
        ("description",
         '<meta name="description" content="bykosh.com은 게임 8종과 생활 계산기 26종·2027 총정리 허브를 직접 만들어 운영하는 개인 사이트입니다. 무엇을 어떤 원칙으로 만드는지, 광고·수익 구조와 연락 방법을 정리했습니다.">',
         f'<meta name="description" content="{ABOUT_DESC}">'),
        ("og:title", '<meta property="og:title" content="bykosh 소개 | 생활 계산기·가이드를 만드는 원칙과 운영 방식">',
         f'<meta property="og:title" content="{ABOUT_TITLE}">'),
        ("og:description",
         '<meta property="og:description" content="게임·생활 도구·생활 정보를 직접 만들어 운영하는 개인 사이트 bykosh.com의 소개와 편집 원칙, 운영 방식.">',
         f'<meta property="og:description" content="{ABOUT_OG_DESC}">'),
        ("twitter:title", '<meta name="twitter:title" content="bykosh 소개 | 생활 계산기·가이드를 만드는 원칙과 운영 방식">',
         f'<meta name="twitter:title" content="{ABOUT_TITLE}">'),
        ("twitter:description",
         '<meta name="twitter:description" content="게임·생활 도구·공공 정보를 직접 만들어 운영하는 개인 사이트의 소개와 편집 원칙.">',
         f'<meta name="twitter:description" content="{ABOUT_TW_DESC}">'),
        ("jsonld-about",
         '"description": "bykosh.com의 소개, 콘텐츠 제작·검수 원칙, 운영 방식과 연락 방법"',
         '"description": "bykosh.com의 소개, 2027 알바·자취·사회초년생 돈·제도 계산기 8종, 콘텐츠 제작·검수 원칙과 운영 방식"'),
        ("jsonld-org",
         '"description": "게임·생활 도구·공공 정보 안내를 직접 만들어 운영하는 개인 프로젝트"',
         '"description": "2027 알바·자취·사회초년생의 돈과 제도를 1차 법령·고시 원문으로 확인해 계산기로 만드는 개인 프로젝트"'),
    ]
    for part, before, after in about_edits:
        if s.count(before) != 1:
            raise SystemExit(f"about {part}: 원문 {s.count(before)}회")
        s = s.replace(before, after, 1)
        rec["about_rewrite"].append({"file": "about/index.html", "part": part, "before": before, "after": after})
    mt = re.search(r'<main id="main">.*?</main>', s, re.S)
    if not mt:
        raise SystemExit("about: <main id=\"main\"> 블록 없음")
    orig_main = mt.group(0)
    s = s[:mt.start()] + ABOUT_MAIN + s[mt.end():]
    rec["about_rewrite"].append({"file": "about/index.html", "part": "main", "before": orig_main, "after": ABOUT_MAIN})
    write("about/index.html", s)

    # ------------------------------------------------------------------
    # 2) 유지 13쪽 활성 DOM → noindex 링크 평문(<span>) 전환 (about 제외)
    # ------------------------------------------------------------------
    link_count = 0
    for f in KEEP_PAGES:
        if f == "about/index.html":
            continue
        s = read(f)
        tpl_spans = [mm.span() for mm in TEMPLATE_RE.finditer(s)]
        alt_spans = [mm.span() for mm in re.finditer(r'<div class=[\'"]altlinks[\'"]>.*?</div>', s, re.S)]
        dir_spans = []
        if f == "2027-changes/index.html":
            for mm in re.finditer(r'<div class="dir">', s):
                dir_spans.append((mm.start(), s.index('</div>', mm.start()) + len('</div>')))

        def inside(pos, spans):
            return any(a <= pos < b for a, b in spans)

        edits = []
        for am in ANCHOR_RE.finditer(s):
            attrs, inner = am.group(1), am.group(2)
            hm = re.search(r'\shref="([^"]+)"', attrs)
            if not hm:
                continue
            if inside(am.start(), tpl_spans):
                continue
            href = hm.group(1)
            target = resolve_target(href, f)
            if not target:
                continue
            rob = robots.get(target)
            if not (rob and "noindex" in rob):
                continue
            new_attrs = attrs[:hm.start()] + attrs[hm.end():]
            cm = re.search(r'\sclass="([^"]*)"', new_attrs)
            if cm:
                pass
            elif inside(am.start(), alt_spans):
                new_attrs = ' class="alt-item"' + new_attrs
            elif inside(am.start(), dir_spans):
                new_attrs = ' class="dir-item"' + new_attrs
            else:
                # 인라인 본문 링크: 링크 전용 인라인 style 은 제거
                new_attrs = re.sub(r'\sstyle="[^"]*"', '', new_attrs)
            before = am.group(0)
            after = f"<span{new_attrs}>{inner}</span>"
            edits.append((am.start(), am.end(), before, after, href))
        for start, end, before, after, href in reversed(edits):
            s = s[:start] + after + s[end:]
        if edits:
            write(f, s)
        for start, end, before, after, href in sorted(edits):
            rec["link_edits"].append({"file": f, "href": href, "before": before, "after": after})
            link_count += 1

    # CSS: .dir a / .altlinks a 태그 선택자에 span 별칭 추가
    css_targets = {
        "2027-changes/index.html": [
            (".dir a{display:block;", ".dir a,.dir .dir-item{display:block;"),
            (".dir a b{display:block;", ".dir a b,.dir .dir-item b{display:block;"),
        ],
    }
    ALT_CSS = [
        (".altlinks a{display:flex;", ".altlinks a,.altlinks .alt-item{display:flex;"),
        (".altlinks a b{color:var(--brand-d);", ".altlinks a b,.altlinks .alt-item b{color:var(--brand-d);"),
    ]
    for f in ("net-pay-calculator/index.html", "severance-calculator/index.html",
              "unemployment-calculator/index.html", "year-end-tax-calculator/index.html"):
        css_targets[f] = list(ALT_CSS)
    for f, pairs in css_targets.items():
        s = read(f)
        for before, after in pairs:
            if s.count(before) != 1:
                raise SystemExit(f"CSS 원문 {f}: {before!r} {s.count(before)}회")
            s = s.replace(before, after, 1)
            rec["css_edits"].append({"file": f, "before": before, "after": after})
        write(f, s)

    # ------------------------------------------------------------------
    # 3) "26종" → 공개 범위(핵심 계산기 8종)
    # ------------------------------------------------------------------
    for f, part, before, after, times in COUNT_EDITS:
        s = read(f)
        if s.count(before) != times:
            raise SystemExit(f"26종 문구 {f} {part}: {s.count(before)}회 != {times}")
        s = s.replace(before, after)
        write(f, s)
        rec["text_edits"].append({"file": f, "part": part, "before": before, "after": after, "occurrences": times})

    # ------------------------------------------------------------------
    # 4) #deep-guide·#editorial-standard <details open> → <section>+<h2>
    # ------------------------------------------------------------------
    conv = 0
    for f in CALC_PAGES:
        s = read(f)
        for bid in ("deep-guide", "editorial-standard"):
            sm = re.search(r'<section[^>]*\bid="' + bid + r'"[^>]*>\s*\n[ \t]*<details class="acc" open>\n', s)
            if not sm:
                continue
            d_start = s.index('<details class="acc" open>', sm.start())
            d_end = s.index('</details>', d_start) + len('</details>')
            before = s[d_start:d_end]
            sm2 = re.search(r'<summary><h2 id="' + bid + r'-h">(.*?)</h2><span class="chev" aria-hidden="true"></span></summary>', before)
            if not sm2:
                raise SystemExit(f"{f} {bid}: summary 없음")
            title = sm2.group(1)
            after = before.replace('<details class="acc" open>', '<div class="acc acc-open">', 1)
            after = after.replace(sm2.group(0), f'<div class="acc-sum"><h2 id="{bid}-h">{title}</h2></div>', 1)
            if not after.endswith('</details>'):
                raise SystemExit(f"{f} {bid}: details 닫힘 아님")
            after = after[:-len('</details>')] + '</div>'
            if '<details' in after or '</details' in after or '<summary' in after:
                raise SystemExit(f"{f} {bid}: 내부 details 잔존")
            s = s[:d_start] + after + s[d_end:]
            rec["details_converted"].append({
                "file": f, "id": bid,
                "before": before, "after": after,
            })
            conv += 1
        # juhyu 외 7쪽은 .sec .acc-open CSS 가 없어 최소 규칙 보강
        if ".sec .acc-open>.acc-sum" not in s:
            if s.count("</style>") != 1:
                raise SystemExit(f"{f}: </style> 개수 {s.count('</style>')}")
            css_before = "</style>"
            css_after = "/* 2027-01-01 2R: #deep-guide·#editorial-standard 를 details 대신 section+h2 로 노출 */\n" + ACC_OPEN_CSS + "\n</style>"
            s = s.replace(css_before, css_after, 1)
            rec["css_edits"].append({"file": f, "before": css_before, "after": css_after})
        write(f, s)

    # ------------------------------------------------------------------
    # 5) robots.txt 주석 (상시)
    # ------------------------------------------------------------------
    rs = read("robots.txt")
    if rs.count(ROBOTS_BEFORE) != 1:
        raise SystemExit("robots.txt 주석 원문 없음")
    write("robots.txt", rs.replace(ROBOTS_BEFORE, ROBOTS_AFTER, 1))
    rec["permanent_edits"]["robots_comment"] = {"file": "robots.txt", "before": ROBOTS_BEFORE, "after": ROBOTS_AFTER,
                                                 "what": "/deals/ 주석 오탈자 수정(상시)"}

    # ------------------------------------------------------------------
    # 6) /unemployment-calculator/ 정적 DOM 초기값 = JS 초기 계산값 (상시)
    # ------------------------------------------------------------------
    us = read("unemployment-calculator/index.html")
    um = re.search(r'<input id="unempDate"[^>]*>', us)
    unemp_date_value = re.search(r'value="([^"]+)"', um.group(0)).group(1) if um else None
    sync_recs = []
    for ident, before, after in UNEMP_SYNC:
        if us.count(before) != 1:
            raise SystemExit(f"unemployment {ident}: 원문 {us.count(before)}회")
        us = us.replace(before, after, 1)
        sync_recs.append({"id": ident, "before": before, "after": after})
    write("unemployment-calculator/index.html", us)
    rec["permanent_edits"]["unemployment_sync"] = {
        "file": "unemployment-calculator/index.html",
        "what": "정적 DOM 초기 결과를 JS 초기 계산값과 1:1 일치(Playwright 실측 기준) — 2027-01-01 기본 이직일 기준",
        "unempDate_value_before": unemp_date_value,
        "unempDate_note": "main 44f55cf 시점에 이미 2027-01-01 (JS reset 도 2027-01-01) — 추가 변경 없음",
        "items": sync_recs,
    }

    rec["counts"] = {
        "about_rewrite_edits": len(rec["about_rewrite"]),
        "link_edits": len(rec["link_edits"]),
        "link_edits_by_file": {f: sum(1 for e in rec["link_edits"] if e["file"] == f) for f in KEEP_PAGES if any(e["file"] == f for e in rec["link_edits"])},
        "css_edits": len(rec["css_edits"]),
        "details_converted": len(rec["details_converted"]),
        "text_edits": len(rec["text_edits"]),
        "unemployment_sync_items": len(sync_recs),
    }
    m[P2_KEY] = rec
    pe = m.setdefault("permanent_edits", [])
    pe.append({"file": "robots.txt", "what": "2R: /deals/ 주석 오탈자 수정(상시, 되돌리지 않음)"})
    pe.append({"file": "unemployment-calculator/index.html", "what": "2R: 정적 DOM 초기값을 2027-01-01 JS 초기 계산값과 1:1 동기화(상시, 되돌리지 않음)"})
    pe.append({"file": "tools/adsense_phase2.py", "what": "2R 적용 스크립트(기록용)"})
    pe.append({"file": "tools/adsense_phase1_restore.py", "what": "2R: phase2 변경 되돌리기 단계 추가"})

    with io.open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(m, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(json.dumps(rec["counts"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
