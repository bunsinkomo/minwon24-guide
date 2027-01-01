#!/usr/bin/env python3
"""bykosh.com AdSense 통과용 1단계 수술(2027-01-01) 적용 스크립트.

- 단일 컨셉(`2027 알바·자취·사회초년생 돈/제도`)으로 홈·사이트맵 압축
- 비핵심 29 URL 임시 `noindex, follow` (파일 삭제 0, 되돌리기 가능)
- 홈의 비핵심 카드/섹션은 `<template data-bk-p1="...">` 로 감싸 화면·DOM에서만 숨김
- 핵심 계산기 9쪽의 닫힌 `<details>` 를 `open` 으로 전환
- 모든 변경의 원문(meta robots before, text_edits before/after, details 원래 태그)을
  `tools/adsense_phase1_restore_manifest.json` 에 기록 → `tools/adsense_phase1_restore.py` 로 1커밋 복구

한 번만 실행한다(되돌리기는 restore 스크립트). 실행 후
`python3 tools/rebuild_sitemap.py` 와 `python3 tools/apply_site_kit.py` 를 이어서 돌린다.
"""
import io
import json
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MANIFEST_PATH = os.path.join(ROOT, "tools", "adsense_phase1_restore_manifest.json")

NEW_ROBOTS = "noindex, follow"

NEW_TITLE = "bykosh — 2027 알바·자취·사회초년생 돈·제도 계산기"
NEW_DESC = ("2027 알바·자취·사회초년생을 위한 주휴수당·실수령액·퇴직금·실업급여·연말정산·"
            "건강보험 피부양자·전월세·청년 지원금 계산기 8종과 2027년 달라지는 제도 총정리. "
            "1차 법령·고시 원문을 확인해 만든 무료 도구입니다.")
NEW_OG_DESC = ("2027 알바·자취·사회초년생의 주휴수당·실수령액·퇴직금·실업급여·연말정산·"
               "건강보험 피부양자·전월세·청년 지원금 계산기 8종. 1차 법령·고시 확인, 로그인 없이 무료.")
NEW_TW_DESC = ("2027 알바·자취·사회초년생 돈·제도 — 주휴수당·실수령액·퇴직금·실업급여·연말정산·"
               "건강보험 피부양자·전월세·청년 지원금 계산기 8종.")
NEW_OG_ALT = "bykosh — 2027 알바·자취·사회초년생 돈·제도 계산기"

# ---------------------------------------------------------------------------
# 홈 새 블록 (단일 컨셉)
# ---------------------------------------------------------------------------
NEW_HERO = """    <!-- BK-P1-NEW:hero:START -->
    <section class="hero" aria-labelledby="hero-title">
      <span class="mesh" aria-hidden="true"></span>
      <p class="eyebrow">bykosh · 2027 알바·자취·사회초년생 돈·제도</p>
      <h1 id="hero-title">2027 알바·자취·사회초년생의 돈과 제도</h1>
      <p class="hero-lead">주휴수당·실수령액·퇴직금·실업급여·연말정산·건강보험 피부양자·전월세·청년 지원금까지 — 2027년에 시행되는 최저임금·요율·법령을 1차 고시와 법령 원문에서 확인해 계산기에 넣었습니다. 설치·로그인 없이 바로 쓰고, 각 페이지에 기준 확인일과 출처를 적습니다.</p>
      <div class="hero-actions">
        <a class="btn btn-light" href="/juhyu-calculator/">주휴수당 계산하기 <span aria-hidden="true">→</span></a>
        <a class="btn btn-ghost" href="/2027-changes/">2027 달라지는 제도 보기</a>
      </div>
      <ul class="hero-facts">
        <li>설치·로그인 없음</li>
        <li>1차 법령·고시 원문 확인</li>
        <li>모바일 최적화</li>
      </ul>
    </section>
    <!-- BK-P1-NEW:hero:END -->"""

NEW_QUICK = """    <!-- BK-P1-NEW:quick:START -->
    <section class="quick" aria-label="자주 쓰는 도구 바로가기">
      <a class="q" href="/juhyu-calculator/">
        <span class="qi qi-won" aria-hidden="true">₩</span>
        <span class="qt">주휴수당 계산기</span>
        <span class="qs">주휴·야간·실수령액</span>
      </a>
      <a class="q" href="/net-pay-calculator/">
        <span class="qi qi-roi" aria-hidden="true">4대</span>
        <span class="qt">4대보험 vs 3.3% 실수령</span>
        <span class="qs">2027 요율 합계 10.0947%</span>
      </a>
      <a class="q" href="/year-end-tax-calculator/">
        <span class="qi qi-deal" aria-hidden="true">환급</span>
        <span class="qt">연말정산 환급금</span>
        <span class="qs">환급액·추가 납부 진단</span>
      </a>
      <a class="q" href="/2027-changes/">
        <span class="qi qi-deal" aria-hidden="true">2027</span>
        <span class="qt">2027 달라지는 제도</span>
        <span class="qs">39개 변화 체크리스트</span>
      </a>
    </section>
    <!-- BK-P1-NEW:quick:END -->"""

NEW_EDITORIAL = """    <!-- BK-P1-NEW:editorial:START -->
    <section class="section" id="editorial" aria-labelledby="editorial-title">
      <div class="head-row">
        <h2 id="editorial-title">bykosh 편집 기준 · 1차 법령/고시 확인일</h2>
        <p>1차 확인일 2027-01-01</p>
      </div>
      <div class="prose">
        <p>bykosh의 2027 생활 계산기는 블로그나 요약 기사가 아니라 <strong>1차 법령·고시 원문</strong>을 직접 확인해 숫자를 넣습니다. 각 계산기 첫 화면과 계산식 아래에 <strong>기준 확인일</strong>과 <strong>근거 조문·고시 번호</strong>를 함께 적고, 값이 바뀌면 원문을 다시 확인해 고친 뒤 확인 날짜를 갱신합니다.</p>
        <ul>
          <li><strong>최저임금</strong> — 고용노동부 고시 제2026-60호(2026-08-05): 2027년 시간급 10,700원, 월 2,236,300원(209시간)</li>
          <li><strong>4대보험(근로자)</strong> — 국민연금 5.0% · 건강보험 3.595%(7.19%의 절반) · 장기요양 0.4997%(대통령령 제37003호) · 고용보험 1.0% = 합계 10.0947%</li>
          <li><strong>실업급여·건강보험</strong> — 2027년 1일 상한 70,568원 · 하한 68,480원(대통령령 제37052호), 건강보험 보수월액 상한 9,431,580원(고시 제2026-280호)</li>
          <li><strong>세금·지원금</strong> — 국세청·보건복지부·금융위원회 원문과 조세특례제한법·지방세법 조문으로 확인하고, 확정과 발표안·미확정을 구분해 표기합니다.</li>
        </ul>
        <p>1차 확인일 <strong>2027-01-01</strong> · 틀린 내용은 <a href="/contact/">문의</a>로 알려 주세요.</p>
      </div>
    </section>
    <!-- BK-P1-NEW:editorial:END -->"""

NEW_WEEKLY = """    <!-- BK-P1-NEW:weekly:START -->
    <section class="section" id="weekly" aria-labelledby="weekly-title">
      <div class="head-row">
        <h2 id="weekly-title">2027 알바·자취·사회초년생이 먼저 볼 것</h2>
        <p>2027-01-01 확인 · 1차 고시·법령 기준</p>
      </div>
      <div class="gcards">
        <article class="gcard">
          <h3>2027 최저임금 10,700원, 주 20시간이면 주휴수당은 42,800원</h3>
          <p>2027년 최저임금 시간급은 <b>10,700원</b>입니다(고용노동부 고시 제2026-60호, 2026-08-05). 주휴수당은 ① 4주 평균 소정근로시간 15시간 이상 ② 그 주 개근 ③ 주휴일까지 재직, 세 가지를 모두 채워야 나오고 편의점·카페처럼 <b>5인 미만 사업장에도 적용</b>됩니다.</p>
          <p>금액은 (주 근무시간 ÷ 40) × 8 × 시급. 주 20시간이면 4시간분 <b>42,800원</b>이 붙어 세전 월 1,115,796원이 됩니다.</p>
          <a class="gmore" href="/juhyu-calculator/">내 조건으로 계산하기 →</a>
        </article>
        <article class="gcard">
          <h3>4대보험과 3.3% — 같은 월급, 실수령은 얼마나 다를까</h3>
          <p>2027년 근로자 4대보험은 국민연금 5.0% · 건강보험 3.595% · 장기요양 0.4997% · 고용보험 1.0%로 합계 <b>10.0947%</b>입니다. 3.3% 원천징수(사업소득)는 당장 떼는 돈은 적지만 5월 종합소득세 신고와 건강보험 피부양자 자격에 영향을 줄 수 있습니다.</p>
          <p>같은 월급을 4대보험과 3.3% 중 어느 쪽으로 받을 때 실수령액이 더 많고, 나에게 유리한 조건은 무엇인지 한 화면에서 비교합니다.</p>
          <a class="gmore" href="/net-pay-calculator/">실수령액 비교하기 →</a>
        </article>
        <article class="gcard">
          <h3>2027년 달라지는 건보 피부양자·실업급여·연말정산</h3>
          <p>2027년 1월 1일부터 장기요양보험료율 0.9994%(대통령령 제37003호), 고용보험료율 2.0%, 실업급여 1일 상한 70,568원(대통령령 제37052호)·하한 68,480원이 적용됩니다. 건강보험 피부양자 합산소득 기준과 지역가입자 전환 보험료도 함께 확인해야 합니다.</p>
          <p>2027년에 바뀌는 제도 39개를 확정·공포 전·발표안·미확정으로 구분해 내 조건만 골라 볼 수 있습니다.</p>
          <a class="gmore" href="/2027-changes/">2027 달라지는 제도 보기 →</a>
        </article>
      </div>
    </section>
    <!-- BK-P1-NEW:weekly:END -->"""

NEW_ABOUT = """    <!-- BK-P1-NEW:about:START -->
    <section class="section" id="about" aria-labelledby="about-title">
      <div class="head-row">
        <h2 id="about-title">bykosh는 어떤 사이트인가요</h2>
        <p>2027 알바·자취·사회초년생 돈·제도 · 편집 원칙 · 광고 안내</p>
      </div>
      <div class="prose">
        <p>bykosh는 <strong>2027년 알바·자취·사회초년생의 돈과 제도</strong>를 한곳에 모은 생활 계산기 사이트입니다. 주휴수당·실수령액·퇴직금·실업급여·연말정산·건강보험 피부양자·전월세·청년 지원금 8종 계산기와 「2027년 달라지는 내 돈·세금·복지 총정리」를 설치·회원가입 없이 바로 쓸 수 있습니다.</p>
        <p>모든 페이지는 휴대폰 화면에서 먼저 써 보고 다듬었으며, 계산기에 입력한 값은 서버로 보내지 않고 브라우저 안에서만 계산합니다.</p>
        <h3>어떻게 확인하고 쓰나요</h3>
        <ul>
          <li><strong>1차 원문 확인</strong> — 국가법령정보센터·고용노동부·보건복지부·국세청·금융위원회의 법령·고시·보도자료 원문을 직접 열어 보고 계산식과 표로 옮깁니다.</li>
          <li><strong>확인 날짜 표기</strong> — 요율·상한·기준처럼 바뀔 수 있는 값은 페이지마다 기준 확인일과 근거 조문·고시 번호를 함께 적습니다.</li>
          <li><strong>확정과 발표안 구분</strong> — 시행령·고시로 확정된 값과 정부 발표안·미확정 값을 구분해 표기합니다.</li>
          <li><strong>틀린 것은 고칩니다</strong> — 정정 요청을 받으면 원문을 다시 확인해 수정하고 확인 날짜를 갱신합니다. 정정 창구는 <a href="/contact/">문의</a>입니다.</li>
        </ul>
        <h3>업데이트와 광고</h3>
        <p>사이트 운영비는 광고로 충당하며, Google AdSense 등 맞춤형 광고를 운영·도입할 수 있습니다. 광고가 게재될 때 쓰이는 쿠키와 맞춤 광고를 끄는 방법은 <a href="/privacy.html">개인정보처리방침</a>에 정리해 두었습니다. 페이지가 바뀌면 이 첫 화면과 <a href="/sitemap.xml">사이트맵</a>을 함께 갱신합니다.</p>
        <p><a href="/about/"><strong>사이트 소개 자세히</strong></a> · <a href="/contact/">문의하기</a> · <a href="/privacy.html">개인정보처리방침</a></p>
      </div>
    </section>
    <!-- BK-P1-NEW:about:END -->"""

# 새 FAQ — 화면 <details><summary> 와 JSON-LD FAQPage 가 같은 문장이어야 한다(check_jsonld 1:1)
NEW_FAQ = [
    ("설치하거나 회원가입해야 하나요?",
     "아니요. 모든 계산기는 브라우저에서 바로 실행되고 계정도 만들지 않습니다. 홈 화면에 바로가기를 추가해 두면 앱처럼 열 수 있습니다."),
    ("계산 결과를 그대로 믿어도 되나요?",
     "참고용으로 쓰는 계산기입니다. 급여 기준일이 속한 해의 최저임금(2027년 10,700원)과 고시된 요율표를 적용해 계산하지만, 실제 급여·보험료·환급액은 근로계약서·회사 규정과 개인 조건에 따라 달라질 수 있습니다. 명세서와 금액이 다르면 근로계약서와 출퇴근 기록을 먼저 확인하고, 상담이 필요하면 고용노동부 고객상담센터(1350)에 문의하세요."),
    ("숫자는 언제 기준인가요?",
     "페이지마다 기준 확인일을 적어 두었습니다. 2027-01-01 기준으로 최저임금 10,700원, 4대보험 요율 합계 10.0947%, 실업급여 상한 70,568원·하한 68,480원 등 확정된 고시와 시행령을 반영했습니다. 바뀔 수 있는 값은 원문을 다시 확인해 고치고 확인 날짜를 갱신합니다."),
    ("어떤 계산기를 먼저 쓰면 되나요?",
     "알바와 퇴사, 연말정산, 자취 순서로 주휴수당·4대보험 vs 3.3% 실수령액·퇴직금·실업급여·연말정산·건강보험 피부양자·전월세·청년 지원금 8종 계산기와 2027년 달라지는 제도 총정리를 첫 화면에 모았습니다."),
    ("입력한 급여나 재산 정보가 저장되나요?",
     "아니요. 계산기에 입력한 값은 서버로 전송되지 않고 브라우저 안에서만 계산에 쓰입니다. 페이지를 새로고침하거나 닫으면 입력값은 남지 않습니다."),
    ("사이트에 광고가 붙나요?",
     "도메인과 호스팅 같은 운영비를 충당하려고 Google AdSense 등 맞춤형 광고를 운영·도입할 수 있습니다. 광고가 게재될 때 어떤 쿠키를 쓰는지, 맞춤 광고를 끄는 방법은 개인정보처리방침에 정리해 두었습니다."),
    ("정정 요청은 어디로 하나요?",
     "계산 결과나 기준이 원문과 다르다고 생각되면 문의 페이지로 알려 주세요. 원문을 다시 확인해 수정하고 확인 날짜를 갱신합니다."),
]

KEPT_ITEMLIST = [
    ("알바 급여·주휴수당 계산기", "/juhyu-calculator/"),
    ("4대보험 vs 3.3% 실수령액", "/net-pay-calculator/"),
    ("퇴직금·연차수당 계산기", "/severance-calculator/"),
    ("실업급여(구직급여) 계산기", "/unemployment-calculator/"),
    ("연말정산 환급금 계산기", "/year-end-tax-calculator/"),
    ("2027 건강보험 피부양자 자격·탈락 계산기", "/health-dependent-calculator/"),
    ("전세 vs 월세 손익 비교 계산기", "/jeonse-wolse-calculator/"),
    ("2027 청년 지원금·교통패스·월세·적금 통합 계산기", "/youth-benefit-calculator/"),
    ("2027년 달라지는 내 돈·세금·복지 총정리", "/2027-changes/"),
]

KEPT_CARD_URLS = {
    "/juhyu-calculator/", "/net-pay-calculator/", "/severance-calculator/",
    "/unemployment-calculator/", "/year-end-tax-calculator/", "/health-dependent-calculator/",
    "/jeonse-wolse-calculator/", "/youth-benefit-calculator/", "/2027-changes/",
}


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


def template_wrap(block, kind, ident):
    return f'<template data-bk-p1="{kind}" data-bk-p1-id="{ident}">{block}</template>'


def main():
    with io.open(MANIFEST_PATH, encoding="utf-8") as f:
        m = json.load(f)
    if not m.get("active"):
        raise SystemExit("manifest 가 active 가 아닙니다 — 이미 복구된 상태입니다.")
    if m.get("applied_at"):
        raise SystemExit("이미 적용된 manifest 입니다(applied_at 존재). 되돌리기는 adsense_phase1_restore.py.")

    hide_urls = m["hide_urls"]
    keep_urls = set(m["keep_urls"])
    keep_set = keep_urls | {"/"}
    meta_records = []
    text_edits = []
    home_hidden = []
    home_new = []
    details_records = []

    def add_text_edit(path, part, before, after):
        s = read(path)
        if before not in s:
            raise SystemExit(f"text_edit 원문 없음: {path} ({part})")
        write(path, s.replace(before, after, 1))
        text_edits.append({"file": path, "part": part, "before": before, "after": after})

    # ------------------------------------------------------------------
    # 1) 비핵심 29 URL 임시 noindex, follow
    # ------------------------------------------------------------------
    for url in hide_urls:
        path = url_to_file(url)
        s = read(path)
        head_end = s.find("</head>")
        head = s[:head_end]
        mt = re.search(r'<meta\s+name="robots"\s+content="([^"]+)"\s*/?>', head)
        if not mt:
            raise SystemExit(f"{path}: robots meta 없음")
        before = mt.group(1)
        if "noindex" in before:
            raise SystemExit(f"{path}: 이미 noindex ({before})")
        tag_before = mt.group(0)
        tag_after = re.sub(r'content="[^"]+"', f'content="{NEW_ROBOTS}"', tag_before)
        s = s[:mt.start()] + tag_after + s[mt.end():]
        write(path, s)
        meta_records.append({"url": url, "file": path, "before": before, "after": NEW_ROBOTS})

    # ------------------------------------------------------------------
    # 2) 핵심 9쪽: 닫힌 <details> → open
    # ------------------------------------------------------------------
    for path in m["details_open"]["files"]:
        s = read(path)
        tags = re.findall(r"<details\b[^>]*>", s)
        before_tags = list(tags)

        # 속성 순서를 보존하기 위해 <details 뒤에 open 을 넣는다: <details open ...>
        new_tags = []
        for t in before_tags:
            if re.search(r"\bopen\b", t):
                new_tags.append(t)
            else:
                new_tags.append(re.sub(r"^<details\b", "<details open", t, count=1))
        added = sum(1 for a, b in zip(before_tags, new_tags) if a != b)
        # 순서대로 치환
        it = iter(new_tags)
        s2 = re.sub(r"<details\b[^>]*>", lambda mt: next(it), s)
        write(path, s2)
        details_records.append({"file": path, "before_tags": before_tags, "opened": added})

    # ------------------------------------------------------------------
    # 3) 홈(index.html): 비핵심 블록 숨김 + 새 단일 컨셉 블록
    # ------------------------------------------------------------------
    home = read("index.html")

    def find_block(html, start_marker, tag="section"):
        a = html.index(start_marker)
        b = html.index(f"</{tag}>", a) + len(f"</{tag}>")
        line_start = html.rfind("\n", 0, a) + 1
        return line_start, a, b

    home_edits = []  # (start_line, ...) apply sequentially after compute

    # 3-a. text edits (head meta)
    def sub_meta(h, pattern, new_tag, part):
        mt = re.search(pattern, h, re.S)
        if not mt:
            raise SystemExit(f"home meta 없음: {part}")
        before = mt.group(0)
        h = h[:mt.start()] + new_tag + h[mt.end():]
        text_edits.append({"file": "index.html", "part": part, "before": before, "after": new_tag})
        return h

    home = sub_meta(home, r"<title>.*?</title>", f"<title>{NEW_TITLE}</title>", "title")
    home = sub_meta(home, r'<meta name="description" content="[^"]*">',
                    f'<meta name="description" content="{NEW_DESC}">', "description")
    home = sub_meta(home, r'<meta property="og:title" content="[^"]*">',
                    f'<meta property="og:title" content="{NEW_TITLE}">', "og:title")
    home = sub_meta(home, r'<meta property="og:description" content="[^"]*">',
                    f'<meta property="og:description" content="{NEW_OG_DESC}">', "og:description")
    home = sub_meta(home, r'<meta property="og:image:alt" content="[^"]*">',
                    f'<meta property="og:image:alt" content="{NEW_OG_ALT}">', "og:image:alt")
    home = sub_meta(home, r'<meta name="twitter:title" content="[^"]*">',
                    f'<meta name="twitter:title" content="{NEW_TITLE}">', "twitter:title")
    home = sub_meta(home, r'<meta name="twitter:description" content="[^"]*">',
                    f'<meta name="twitter:description" content="{NEW_TW_DESC}">', "twitter:description")

    # 3-b. JSON-LD: WebSite 설명 + ItemList 9개 + FAQPage 7문항
    ld_re = re.compile(r'(<script type="application/ld\+json">\n)(.*?)(\n</script>)', re.S)
    ldm = ld_re.search(home)
    if not ldm:
        raise SystemExit("home JSON-LD 없음")
    ld_old = ldm.group(0)
    data = json.loads(ldm.group(2))
    graph = data.get("@graph", [])
    for node in graph:
        t = node.get("@type")
        if t == "WebSite":
            node["description"] = "2027 알바·자취·사회초년생 돈·제도를 1차 법령·고시 원문으로 확인해 만든 생활 계산기 사이트"
        elif t == "ItemList":
            node["name"] = "bykosh 2027 알바·자취·사회초년생 돈·제도 계산기"
            node["itemListElement"] = [
                {"@type": "ListItem", "position": i + 1, "name": n, "url": "https://bykosh.com" + u}
                for i, (n, u) in enumerate(KEPT_ITEMLIST)
            ]
        elif t == "FAQPage":
            node["mainEntity"] = [
                {"@type": "Question", "name": q,
                 "acceptedAnswer": {"@type": "Answer", "text": a}}
                for q, a in NEW_FAQ
            ]
    new_json = json.dumps(data, ensure_ascii=False, indent=2)
    ld_new = ldm.group(1) + new_json + ldm.group(3)
    home = home.replace(ld_old, ld_new, 1)
    text_edits.append({"file": "index.html", "part": "jsonld", "before": ld_old, "after": ld_new})

    # 3-c. FAQ 섹션 교체 (open details)
    faq_re = re.compile(r'    <section class="section" id="faq" aria-labelledby="faq-title">.*?\n    </section>', re.S)
    fm = faq_re.search(home)
    if not fm:
        raise SystemExit("home FAQ 섹션 없음")
    faq_old = fm.group(0)
    faq_lines = ['    <section class="section" id="faq" aria-labelledby="faq-title">',
                 '      <div class="head-row">',
                 '        <h2 id="faq-title">자주 묻는 질문</h2>',
                 '        <p>궁금할 만한 것들</p>',
                 '      </div>',
                 '      <div class="faq">']
    for q, a in NEW_FAQ:
        faq_lines += ['        <details open>',
                      f'          <summary>{q}</summary>',
                      f'          <p>{a}</p>',
                      '        </details>']
    faq_lines += ['      </div>', '    </section>']
    faq_new = "\n".join(faq_lines)
    home = home.replace(faq_old, faq_new, 1)
    text_edits.append({"file": "index.html", "part": "faq-section", "before": faq_old, "after": faq_new})

    # 3-d. 필터 카운트/라벨 (숨긴 뒤 남는 카드 9개). 복구가 정확하도록 문맥이 드러나는 전체 태그로 기록한다
    for part, before, after in [
        ("filter-count-all",
         '<button type="button" data-filter="all" aria-pressed="true">전체 <span class="fcount">40</span></button>',
         '<button type="button" data-filter="all" aria-pressed="true">전체 <span class="fcount">9</span></button>'),
        ("filter-count-tool",
         '<button type="button" data-filter="tool" aria-pressed="false">생활도구 <span class="fcount">28</span></button>',
         '<button type="button" data-filter="tool" aria-pressed="false">생활도구 <span class="fcount">9</span></button>'),
        ("fnow-initial", '<span class="fnow" id="fnow" aria-live="polite">40개</span>',
         '<span class="fnow" id="fnow" aria-live="polite">9개</span>'),
        ("catalog-aria", 'aria-label="도구·게임·가이드 목록"', 'aria-label="2027 생활 계산기 9종 목록"'),
        ("footer-copy", '<span>게임과 도구를 조금씩 늘려 갑니다 · © 2026–2027</span>',
         '<span>2027 알바·자취·사회초년생 돈·제도 · © 2026–2027</span>'),
    ]:
        if before in home:
            home = home.replace(before, after, 1)
            text_edits.append({"file": "index.html", "part": part, "before": before, "after": after})
        elif part != "footer-copy":
            raise SystemExit(f"home edit 원문 없음: {part}")

    # 3-e. 섹션 숨김(템플릿) + 새 블록 삽입
    def hide_section(html, marker, ident):
        a = html.index(marker)
        b = html.index("</section>", a) + len("</section>")
        line_start = html.rfind("\n", 0, a) + 1
        indent = html[line_start:a]
        inner = html[a:b]
        wrapped = indent + template_wrap(inner, "home-" + ident, ident)
        return html[:line_start] + wrapped + html[b:]

    # hero
    home = hide_section(home, '    <section class="hero" aria-labelledby="hero-title">', "hero")
    home_hidden.append({"id": "hero", "file": "index.html", "what": "기존 홈 히어로(라이프 ROI 링크 포함)"})
    # quick
    home = hide_section(home, '    <section class="quick" aria-label="자주 쓰는 도구 바로가기">', "quick")
    home_hidden.append({"id": "quick", "file": "index.html", "what": "기존 빠른 도구 4개(라이프 ROI·건강보험료 비교 링크)"})
    # weekly
    home = hide_section(home, '    <section class="section" id="weekly" aria-labelledby="weekly-title">', "weekly")
    home_hidden.append({"id": "weekly", "file": "index.html", "what": "기존 이번 주 생활 가이드 카드 3장(라이프 ROI·가이드 링크)"})
    # about
    home = hide_section(home, '    <section class="section" id="about" aria-labelledby="about-title">', "about")
    home_hidden.append({"id": "about", "file": "index.html", "what": "기존 홈 소개(게임·전체 계산기 설명)"})
    # global
    home = hide_section(home, '    <section class="section" id="global" aria-labelledby="global-title">', "global")
    home_hidden.append({"id": "global", "file": "index.html", "what": "For Global Visitors(영·일 워홀 링크)"})
    # shop
    home = hide_section(home, '    <section class="section" id="shop" aria-labelledby="shop-title">', "shop")
    home_hidden.append({"id": "shop", "file": "index.html", "what": "디지털 템플릿 4종(판매 랜딩·외부 결제 링크)"})

    # 필터 버튼 2개(웹게임·가이드)와 앵커 2개
    nhidden_filter = 0
    for fid in ("game", "guide"):
        pat = re.compile(r'<button type="button" data-filter="%s"[^>]*>.*?</button>' % fid, re.S)
        mm = pat.search(home)
        if not mm:
            raise SystemExit(f"filter button 없음: {fid}")
        home = home.replace(mm.group(0), template_wrap(mm.group(0), "home-filter", "filter-" + fid), 1)
        home_hidden.append({"id": "filter-" + fid, "file": "index.html", "what": f"{fid} 필터 버튼"})
        nhidden_filter += 1
    for aid in ("games", "guides"):
        s_a = f'    <span id="{aid}" class="anchor" aria-hidden="true"></span>'
        if s_a not in home:
            raise SystemExit(f"anchor 없음: {aid}")
        home = home.replace(s_a, "    " + template_wrap(s_a.strip(), "home-anchor", "anchor-" + aid), 1)
        home_hidden.append({"id": "anchor-" + aid, "file": "index.html", "what": f"#{aid} 앵커"})

    # 카탈로그 카드: 핵심 9개만 남기고 나머지 template
    card_re = re.compile(r'<a class="c" href="(/[^"]*)"[^>]*>.*?</a>', re.S)
    hidden_cards = []

    def card_repl(mt):
        href = mt.group(1)
        if href in KEPT_CARD_URLS:
            return mt.group(0)
        slug = href.strip("/").replace("/", "-").replace(".html", "") or "home"
        hidden_cards.append(href)
        return template_wrap(mt.group(0), "home-card", "card-" + slug)

    home = card_re.sub(card_repl, home)
    for href in hidden_cards:
        home_hidden.append({"id": "card-" + href.strip("/").replace("/", "-").replace(".html", ""),
                            "file": "index.html", "what": f"카탈로그 카드 {href}"})

    # 새 블록 삽입: 각 숨긴 섹션 템플릿 바로 앞에 넣는다.
    def insert_before_template(html, ident, new_block):
        needle = f'<template data-bk-p1="home-{ident}" data-bk-p1-id="{ident}">'
        idx = html.index(needle)
        line_start = html.rfind("\n", 0, idx) + 1
        return html[:line_start] + new_block + "\n" + html[line_start:]

    home = insert_before_template(home, "hero", NEW_HERO)
    home = insert_before_template(home, "quick", NEW_QUICK)
    home = insert_before_template(home, "weekly", NEW_WEEKLY)
    home = insert_before_template(home, "about", NEW_ABOUT)
    # editorial 은 quick 템플릿 뒤에 넣는다
    qneedle = 'data-bk-p1-id="quick">'
    qidx = home.index("</template>", home.index(qneedle)) + len("</template>")
    home = home[:qidx] + "\n" + NEW_EDITORIAL + home[qidx:]
    home_new = ["hero", "quick", "editorial", "weekly", "about"]
    write("index.html", home)

    # ------------------------------------------------------------------
    # 4) 유지 13쪽 푸터의 비핵심 링크 숨김 + 푸터 문구 정리
    # ------------------------------------------------------------------
    footer_wrapped = 0
    for path in m["footer_hidden"]["files"]:
        s = read(path)
        fm = re.search(r"<footer\b[^>]*>.*?</footer>", s, re.S)
        if not fm:
            raise SystemExit(f"{path}: footer 없음")
        foot = fm.group(0)

        def a_repl(mt):
            nonlocal footer_wrapped
            tag = mt.group(0)
            href = re.search(r'href="([^"]+)"', tag)
            if not href:
                return tag
            u = href.group(1).split("#")[0].split("?")[0]
            if u.startswith("/") and u not in keep_set:
                footer_wrapped += 1
                slug = u.strip("/").replace("/", "-").replace(".html", "") or "home"
                return template_wrap(tag, "footer-link", "foot-" + slug)
            return tag

        foot_new = re.sub(r'<a\b[^>]*href="[^"]+"[^>]*>.*?</a>', a_repl, foot, flags=re.S)
        s = s[:fm.start()] + foot_new + s[fm.end():]
        write(path, s)
        if path != "index.html":
            fb = "© 2026–2027 bykosh · 게임과 도구를 조금씩 늘려 갑니다"
            fa = "© 2026–2027 bykosh · 2027 알바·자취·사회초년생 돈·제도"
            if fb in s:
                s = s.replace(fb, fa, 1)
                write(path, s)
                text_edits.append({"file": path, "part": "footer-copy", "before": fb, "after": fa})

    # ------------------------------------------------------------------
    # 5) manifest 기록
    # ------------------------------------------------------------------
    # apply_site_kit.py 가 연관 카드를 갈아 끼우기 전의 원문 BK-REL 블록을 보관한다
    # (특히 year-end-tax 는 자체 저작 연관 카드라 복구 때 그대로 돌려놔야 한다).
    rel_original = {}
    for path in m["rel_override"]:
        s = read(path)
        a = s.find("<!-- BK-REL:START")
        if a < 0:
            raise SystemExit(f"{path}: BK-REL 없음")
        b = s.find("<!-- BK-REL:END -->", a) + len("<!-- BK-REL:END -->")
        rel_original[path] = s[a:b]
    m["rel_override_original"] = rel_original
    m["applied_at"] = "2027-01-01"
    m["meta_robots"] = meta_records
    m["details_open"]["records"] = details_records
    m["home_hidden_blocks"] = home_hidden
    m["home_new_blocks"] = home_new
    m["text_edits"] = text_edits
    m["footer_hidden"]["wrapped_links"] = footer_wrapped
    with io.open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(m, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print("meta robots:", len(meta_records))
    print("details opened:", sum(r["opened"] for r in details_records), "in", len(details_records), "files")
    print("home hidden blocks:", len(home_hidden), "(cards:", len(hidden_cards), ")")
    print("text edits:", len(text_edits))
    print("footer hidden links:", footer_wrapped)


if __name__ == "__main__":
    main()
