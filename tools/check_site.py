#!/usr/bin/env python3
"""bykosh.com 배포 전 검수 스크립트.

정적 검사만:      python3 tools/check_site.py
라이브 200 검사:  python3 tools/check_site.py --live
모바일·콘솔 검사: python3 tools/check_site.py --mobile
전체:             python3 tools/check_site.py --live --mobile

--mobile 은 Playwright(chromium)가 필요합니다. 페이지를 로컬에서 띄워
375px·320px 가로 오버플로, 콘솔 에러, 실패한 요청을 확인합니다.
종료 코드 0 = 문제 없음, 1 = 문제 있음(CI·배포 전 게이트로 사용).
"""
import argparse
import html as html_lib
import json
import os
import re
import sys
import threading
import http.server
import socketserver
import subprocess
import urllib.request
from urllib.parse import unquote, urljoin

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = "https://bykosh.com"
GA_ID = "G-7GNNSLXB5Q"
# 사이트맵에 넣지 않는 디렉터리 (noindex·내부용)
# senior-care/: 어르신-자녀 병원 일정 공유 앱 1차 프로토타입 (2026-12-18, feat/senior-care-proto 전용)
NOINDEX_DIRS = ("demo/", "pickle-room/", "senior-care/",
                 # for-c/: 제24회 KPR 공모전 「For C : 5분 체크인」 PPT QR용 단독 프로토타입 (2026-12-25, noindex,nofollow)
                 "for-c/")
# 사이트맵에서 빼고 `noindex, follow`로 두는 페이지.
# 2026-12-13 웹게임 8종 (AdSense 「가치가 별로 없는 콘텐츠」 대응)
# 2026-12-21 클린 모드 P0: 미출시 앱 Notevy 3쪽·법적 고지(/senior-care-privacy/)·island 방침 2쪽,
#                   제휴 링크가 몰린 /deals/(대안 B) — 화면엔 남기고 색인·사이트맵에서만 뺀다.
NOINDEX_PAGES = {
    "night/index.html", "island/index.html", "island/en/index.html", "korea-life/index.html",
    "2126/index.html", "cvs/index.html", "terrasim/index.html", "lab/survive-12s/index.html",
    "notevy/index.html", "notevy/privacy/index.html", "notevy/terms/index.html",
    "senior-care-privacy/index.html", "island/privacy.html", "island/en/privacy.html",
    "deals/index.html",
}
# 사이트맵에 넣지 않는 파일 (리디렉션·검증 파일)
SKIP_PAGES = {"404.html", "juhyu/index.html", "study/index.html", "google6abca4ca311725f2.html"}
# 2026-12-26: 무인민원발급기·민원24 가이드 정리 — 허브(/minwon24/), 시·군 36곳,
# /guides/minwon24-night-guide.html · 설문 패널 가이드(/survey/).
# 2026-12-28: 200 + noindex + 0초 meta refresh 소프트 404 스텁을 삭제해 진짜 HTTP 404가 되도록 했다.
MINWON_CITY_SLUGS = (
    "asan", "cheonan", "seosan", "dangjin", "gongju", "boryeong", "nonsan", "hongseong",
    "yesan", "gyeryong", "buyeo", "taean", "geumsan", "seocheon", "cheongyang",
    "pyeongtaek", "anseong", "osan", "hwaseong", "suwon", "yongin", "siheung", "gimpo",
    "bucheon", "anyang", "seongnam", "paju", "uijeongbu", "gwangmyeong", "gunpo",
    "uiwang", "hanam", "gwacheon", "guri", "namyangju", "yangju",
)
RETIRED_PAGES = {"minwon24/index.html", "guides/minwon24-night-guide.html", "survey/index.html"} | {
    f"{s}/index.html" for s in MINWON_CITY_SLUGS}
RETIRED_URLS = ("/minwon24/", "/guides/minwon24-night-guide.html", "/survey/") + tuple(f"/{s}/" for s in MINWON_CITY_SLUGS)
# GA4를 넣지 않는 예외 (없음 — pickle-room은 NOINDEX_DIRS에서 이미 빠짐)
GA_EXEMPT = set()
# 판매자 목록(Product·Offer) 마크업을 둘 수 있는 페이지 — 자체 결제가 되는 제품 페이지만.
# 래피드·쿠팡처럼 결제가 다른 사이트로 넘어가는 페이지(/ai-office/·/deals/)는
# Google 판매자 목록 기술 지침상 쓸 수 없고, Search Console 경고의 원인이었다.
# (2026-12-07 /deals/ · 2026-12-13 /ai-office/ ‘category’ 값 오류)
PRODUCT_ALLOWED = set()

problems = {"links": [], "sitemap": [], "canonical": [], "noindex": [], "ga": [], "jsonld": [], "head": [], "redirect": []}


def walk_html():
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if not d.startswith(".") and d not in ("tools", "node_modules")]
        for fn in filenames:
            if fn.endswith(".html"):
                yield os.path.join(dirpath, fn)


def rel(path):
    return os.path.relpath(path, ROOT).replace(os.sep, "/")


def url_to_file(url):
    """https://bykosh.com/x/ → 파일 경로. 확장자 없는 경로는 디렉터리 index.html."""
    if not url.startswith(SITE):
        return None
    p = url[len(SITE):] or "/"
    p = p.split("#")[0].split("?")[0]
    target = os.path.join(ROOT, unquote(p).lstrip("/"))
    if p.endswith("/") or os.path.isdir(target):
        target = os.path.join(target, "index.html")
    return target


# 2027-01-01 AdSense 1단계 수술(단일 컨셉 압축): 매니페스트가 active 이면 hide_urls 를
# 임시 `noindex, follow` 페이지로 취급해 사이트맵 누락·noindex 정합성을 검사한다.
PHASE1_MANIFEST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "adsense_phase1_restore_manifest.json")


def _phase1():
    try:
        with open(PHASE1_MANIFEST, encoding="utf-8") as f:
            d = json.load(f)
        return d if d.get("active") else None
    except (OSError, ValueError):
        return None


PHASE1 = _phase1()
if PHASE1:
    for _u in PHASE1["hide_urls"]:
        if _u == "/":
            continue
        if _u.endswith("/"):
            NOINDEX_PAGES.add(_u.lstrip("/") + "index.html")
        else:
            NOINDEX_PAGES.add(_u.lstrip("/"))


def read_sitemap():
    path = os.path.join(ROOT, "sitemap.xml")
    if not os.path.exists(path):
        problems["sitemap"].append("sitemap.xml 없음")
        return []
    xml = open(path, encoding="utf-8").read()
    locs = re.findall(r"<loc>\s*(.*?)\s*</loc>", xml, re.S)
    dups = sorted({u for u in locs if locs.count(u) > 1})
    if dups:
        problems["sitemap"].append(f"중복 URL: {dups}")
    retired_urls = {SITE + u for u in RETIRED_URLS}
    phase1_hidden = {SITE + u for u in (PHASE1["hide_urls"] if PHASE1 else [])}
    for loc in locs:
        if loc in retired_urls:
            problems["sitemap"].append(f"정리된 URL이 사이트맵에 남음: {loc}")
        if loc in phase1_hidden:
            problems["sitemap"].append(f"1단계 noindex 페이지가 사이트맵에 있음: {loc}")
        target = url_to_file(loc)
        if target is None:
            problems["sitemap"].append(f"도메인 불일치: {loc}")
        elif not os.path.exists(target):
            problems["sitemap"].append(f"파일 없음: {loc}")
    return locs


def check_links():
    for path in walk_html():
        r = rel(path)
        if r.startswith(NOINDEX_DIRS) and r.endswith("pickle-room/index.html"):
            pass
        html = open(path, encoding="utf-8").read()
        body = re.sub(r"<script.*?</script>|<style.*?</style>|<!--.*?-->", "", html, flags=re.S | re.I)
        for m in re.finditer(r'(?:href|src)="([^"]+)"', body):
            raw = m.group(1).strip()
            if raw.startswith(("mailto:", "tel:", "data:", "javascript:", "//", "#")):
                continue
            url = raw
            if raw.startswith(SITE):
                url = raw[len(SITE):] or "/"
            elif raw.startswith(("http://", "https://")):
                continue
            url = url.split("#")[0].split("?")[0]
            if not url:
                continue
            if url.startswith("/"):
                target = os.path.join(ROOT, unquote(url).lstrip("/"))
            else:
                target = os.path.normpath(os.path.join(os.path.dirname(path), unquote(url)))
            if url.endswith("/") or os.path.isdir(target):
                target = os.path.join(target, "index.html")
            if not os.path.exists(target):
                problems["links"].append(f"{r}: {raw}")
        if re.search(r'href="(?:/|\.\./|\./)?[^"]*index\.html"', body):
            problems["canonical"].append(f"{r}: index.html 링크")


def check_head(locs):
    sitemap_set = set(locs)
    for path in walk_html():
        r = rel(path)
        html = open(path, encoding="utf-8").read()
        head = html.split("</head>")[0] if "</head>" in html else html
        robots = re.search(r'name="robots"\s+content="([^"]+)"', head)
        is_noindex = bool(robots and "noindex" in robots.group(1))
        if r == "index.html":
            page_url = f"{SITE}/"
        elif r.endswith("/index.html"):
            page_url = f"{SITE}/{r[:-len('index.html')]}"
        else:
            page_url = f"{SITE}/{r}"
        in_sitemap = page_url in sitemap_set

        if r.startswith(NOINDEX_DIRS) and not is_noindex:
            problems["noindex"].append(f"{r}: demo/pickle-room은 noindex여야 함")
        if r in NOINDEX_PAGES:
            if not is_noindex:
                problems["noindex"].append(f"{r}: noindex 페이지는 noindex여야 함")
            if in_sitemap:
                problems["sitemap"].append(f"{r}: noindex 페이지가 사이트맵에 있음")
        if (r.startswith(NOINDEX_DIRS) or r in SKIP_PAGES) and in_sitemap:
            problems["sitemap"].append(f"{r}: noindex 페이지가 사이트맵에 있음")
        if r not in SKIP_PAGES and not r.startswith(NOINDEX_DIRS) and r not in NOINDEX_PAGES:
            if not in_sitemap and (r.endswith("index.html") or not r.endswith(".html")):
                problems["sitemap"].append(f"{r}: 사이트맵 누락")

        for m in re.finditer(r'<link rel="canonical" href="([^"]+)"', head):
            u = m.group(1)
            if not u.startswith(SITE + "/") or u.endswith("index.html"):
                problems["canonical"].append(f"{r}: canonical {u}")
        for m in re.finditer(r'<meta property="og:url" content="([^"]+)"', head):
            u = m.group(1)
            if not u.startswith(SITE + "/") or u.endswith("index.html"):
                problems["canonical"].append(f"{r}: og:url {u}")

        if r in SKIP_PAGES or r.startswith(NOINDEX_DIRS):
            continue
        if GA_ID not in html and r not in GA_EXEMPT:
            problems["ga"].append(r)
        if "<title>" not in head or '<meta name="description"' not in head:
            problems["head"].append(f"{r}: title/description 누락")


def check_jsonld():
    """JSON-LD 블록을 파싱해 문법을 확인하고, 허용되지 않은 페이지의 Product 마크업을 잡는다.

    무료 도구·게임의 `Offer`(price 0, WebApplication/VideoGame 안)는 판매자 목록 대상이 아니라 그대로 둔다.
    `FAQPage`의 질문은 화면의 `<details><summary>`와 문장이 같아야 한다
    (Google은 화면에 없는 FAQ 구조화 데이터를 허용하지 않는다 — 2026-12-13 asan·cheonan 불일치 수정).
    """
    spans_re = re.compile(r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', re.S | re.I)
    faq_open_re = re.compile(
        r'<(section|div)\b[^>]*\b(?:id="faq"|class="[^"]*\bfaq\b[^"]*")[^>]*>', re.I)
    summary_re = re.compile(r'<summary[^>]*>(.*?)</summary>', re.S)

    def faq_region(doc):
        """id/class가 faq인 컨테이너를 같은 태그 깊이로 끊어서 돌려준다(중첩 <section> 안전)."""
        m = faq_open_re.search(doc)
        if not m:
            return None
        tag = m.group(1).lower()
        depth = 0
        for t in re.finditer(r'<(/?)%s\b[^>]*>' % tag, doc[m.start():], re.I):
            if t.group(0).startswith('</'):
                depth -= 1
                if depth == 0:
                    return doc[m.start():m.start() + t.end()]
            else:
                depth += 1
        return doc[m.start():]

    def plain(s):
        return re.sub(r'\s+', '', html_lib.unescape(re.sub(r'<[^>]+>', '', s)))

    def walk(node):
        if isinstance(node, dict):
            yield node
            for v in node.values():
                yield from walk(v)
        elif isinstance(node, list):
            for v in node:
                yield from walk(v)

    for path in walk_html():
        r = rel(path)
        html = open(path, encoding="utf-8").read()
        faq_sec = faq_region(html)
        visible_q = [plain(s) for s in summary_re.findall(faq_sec)] if faq_sec else []
        for i, m in enumerate(spans_re.finditer(html)):
            try:
                data = json.loads(m.group(1))
            except ValueError as e:
                problems["jsonld"].append(f"{r} #{i}: JSON 파싱 실패 {str(e)[:60]}")
                continue
            for node in walk(data):
                if node.get("@type") != "FAQPage":
                    continue
                entities = node.get("mainEntity") or []
                if isinstance(entities, dict):
                    entities = [entities]
                names = [plain(str(n.get("name", ""))) for n in entities if isinstance(n, dict)]
                missing_ans = sum(1 for n in entities if isinstance(n, dict)
                                  and not (n.get("acceptedAnswer") or {}).get("text"))
                if missing_ans:
                    problems["jsonld"].append(f"{r}: FAQPage acceptedAnswer {missing_ans}건 누락")
                if not faq_sec or not visible_q:
                    continue  # 화면 FAQ 컨테이너를 특정할 수 없는 페이지는 비교하지 않는다
                if len(names) != len(visible_q):
                    problems["jsonld"].append(
                        f"{r}: FAQPage {len(names)}문항 ≠ 화면 FAQ {len(visible_q)}문항")
                else:
                    extra = [n for n in names if n not in visible_q]
                    if extra:
                        problems["jsonld"].append(
                            f"{r}: FAQPage 질문이 화면 summary와 다름 → {extra[0][:40]}")
            if r in PRODUCT_ALLOWED:
                continue
            types = set()
            for node in walk(data):
                t = node.get("@type")
                for name in (t if isinstance(t, list) else [t]):
                    if name == "Product":
                        types.add(name)
            if types:
                problems["jsonld"].append(
                    f"{r}: Product 마크업 — 자체 결제 페이지가 아니면 넣지 않는다"
                    " (PRODUCT_ALLOWED 참고)"
                )


def check_retired_absent():
    """정리된 39개 경로의 스텁 파일이 저장소에 남아 200으로 서빙되지 않는지 확인한다(진짜 404)."""
    bad = []
    for p in sorted(RETIRED_PAGES):
        if os.path.exists(os.path.join(ROOT, p)):
            bad.append(f"{p}: 정리된 페이지 파일이 남아 있음(진짜 404여야 함)")
    return bad


def check_retired_links():
    """살아남은 페이지에 정리된 민원24·무인민원발급기 페이지 링크가 남지 않았는지 확인한다."""
    bad = []
    pat = re.compile(r'href=["\'](?:https://bykosh\.com)?(%s)["\']'
                     % "|".join(re.escape(u) for u in RETIRED_URLS))
    for path in walk_html():
        r = rel(path)
        body = re.sub(r"<!--.*?-->", "", open(path, encoding="utf-8").read(), flags=re.S)
        m = pat.search(body)
        if m:
            bad.append(f"{r}: 정리된 페이지 링크 남음 ({m.group(0)[:60]})")
    return bad


def check_live(locs):
    bad = []
    for url in locs:
        try:
            req = urllib.request.Request(url, method="GET", headers={"User-Agent": "bykosh-check/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                code = resp.status
        except Exception as e:  # noqa: BLE001
            code = getattr(e, "code", "ERR")
        if code != 200:
            bad.append(f"{url} → {code}")
    problems["links"].extend(f"live {b}" for b in bad)
    return len(locs)


OVERFLOW_JS = """
() => {
  const vw = document.documentElement.clientWidth;
  const bad = [];
  const inScrollable = (el) => {
    let p = el.parentElement;
    while (p) {
      const s = getComputedStyle(p);
      if (['auto', 'scroll', 'hidden', 'clip'].includes(s.overflowX)) return true;
      p = p.parentElement;
    }
    return false;
  };
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.right > vw + 1 && !inScrollable(el)) {
      bad.push({tag: el.tagName.toLowerCase(), cls: (el.className || '').toString().slice(0, 50),
                right: Math.round(r.right), text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40)});
    }
  }
  return {vw, scrollWidth: document.documentElement.scrollWidth, offenders: bad.slice(0, 5)};
}
"""


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass


def check_senior_care_departed(browser, port, widths):
    """0.5.5-rc5: 「가는 중」 배지 + 카카오맵·네이버지도 링크가 있는 자녀 카드가 375·320px에서 넘치지 않는지 확인한다."""
    import datetime as _dt
    from zoneinfo import ZoneInfo

    fails = []
    app_js = open(os.path.join(ROOT, "senior-care", "app.js"), encoding="utf-8").read()
    css = open(os.path.join(ROOT, "senior-care", "style.css"), encoding="utf-8").read()
    for needle, label in (
        ("departedAt", "app.js departedAt 매핑 누락"),
        ("https://map.kakao.com/link/search/", "app.js 카카오맵 링크 누락"),
        ("https://map.naver.com/p/search/", "app.js 네이버지도 링크 누락"),
    ):
        if needle not in app_js:
            fails.append(f"senior-care/app.js: {label}")
    if ".child-status.is-departed" not in css:
        fails.append("senior-care/style.css: .child-status.is-departed 스타일 누락")
    if fails:
        return fails

    today = _dt.datetime.now(ZoneInfo("Asia/Seoul")).strftime("%Y-%m-%d")
    now_iso = _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    for width in widths:
        ctx = browser.new_context(viewport={"width": width, "height": 800})
        page = ctx.new_page()
        try:
            url = f"http://127.0.0.1:{port}/senior-care/?demo=1"
            page.goto(url, wait_until="load", timeout=25000)
            page.evaluate("""({today, now}) => {
              localStorage.setItem('seniorCareProto.v1', JSON.stringify({
                invite: null,
                schedules: [{
                  id: 'sc-check', hospital: 'OO대학교병원', dept: '내과', date: today, time: '14:00',
                  prep: '신분증 · 아침 금식', createdAt: now, ackedAt: now, departedAt: now,
                }],
              }));
              sessionStorage.setItem('seniorCareProto.role.v1', 'child');
            }""", {"today": today, "now": now_iso})
            page.goto(url, wait_until="load", timeout=25000)
            page.wait_for_timeout(300)
            state = page.evaluate("""() => ({
              departed: document.querySelectorAll('#childList .child-status.is-departed').length,
              maps: document.querySelectorAll('#childList .child-map-link').length,
              text: (document.querySelector('#childList .child-status')?.textContent || '').trim(),
            })""")
            if state["departed"] != 1:
                fails.append(f"{width}px /senior-care/(가는 중 카드): 「가는 중」 배지 미표시 {state}")
            if state["maps"] != 2:
                fails.append(f"{width}px /senior-care/(가는 중 카드): 지도 링크 2종 미표시 {state}")
            data = page.evaluate(OVERFLOW_JS)
            if data["offenders"]:
                fails.append(f"{width}px /senior-care/(가는 중 카드): 가로 오버플로 {data['offenders']}")
            if data["scrollWidth"] > data["vw"] + 1:
                fails.append(f"{width}px /senior-care/(가는 중 카드): scrollWidth {data['scrollWidth']} > {data['vw']}")
        except Exception as e:  # noqa: BLE001
            fails.append(f"{width}px /senior-care/(가는 중 카드): 검사 실패 {str(e)[:80]}")
        ctx.close()
    return fails


def check_mobile(paths, widths=(375, 320)):
    # 워크스페이스에 받아 둔 chromium 공유 라이브러리가 있으면 먼저 찾게 한다.
    for up in (os.path.dirname(ROOT), os.path.dirname(os.path.dirname(ROOT))):
        libdir = os.path.join(up, ".libs", "usr/lib/x86_64-linux-gnu")
        if os.path.isdir(libdir):
            os.environ["LD_LIBRARY_PATH"] = libdir + ":" + os.environ.get("LD_LIBRARY_PATH", "")
            break
    from playwright.sync_api import sync_playwright

    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--disable-dev-shm-usage"])
        for width in widths:
            ctx = browser.new_context(viewport={"width": width, "height": 800})
            page = ctx.new_page()
            for path in paths:
                errs, failed = [], []
                page.on("console", lambda m, e=errs: e.append(m.text[:100]) if m.type == "error" else None)
                # 처리되지 않은 예외는 console 이벤트가 아니라 pageerror 로만 온다(2026-12-12 juhyu 계산기 사고).
                page.on("pageerror", lambda e, err=errs: err.append("pageerror: " + str(e)[:120]))
                page.on("requestfailed", lambda r, f=failed: f.append(r.url) if "127.0.0.1" in r.url else None)
                try:
                    page.goto(f"http://127.0.0.1:{port}{path}", wait_until="load", timeout=25000)
                    page.wait_for_timeout(400)
                    data = page.evaluate(OVERFLOW_JS)
                except Exception as e:  # noqa: BLE001
                    failures.append(f"{width}px {path}: 로드 실패 {str(e)[:80]}")
                    continue
                if data["offenders"]:
                    failures.append(f"{width}px {path}: 가로 오버플로 {data['offenders']}")
                if data["scrollWidth"] > data["vw"] + 1:
                    failures.append(f"{width}px {path}: scrollWidth {data['scrollWidth']} > {data['vw']}")
                real_errs = [e for e in errs if "googletagmanager" not in e and "googlesyndication" not in e]
                if real_errs:
                    failures.append(f"{width}px {path}: 콘솔 에러 {real_errs[:2]}")
                if failed:
                    failures.append(f"{width}px {path}: 요청 실패 {failed[:2]}")
            ctx.close()
        if any(p.rstrip("/") == "/senior-care" for p in paths):
            failures.extend(check_senior_care_departed(browser, port, widths))
        browser.close()
    httpd.shutdown()
    problems["head"].extend(failures)
    return failures


def check_deals_editorial():
    """매일 12:00 쿠팡 핫딜 갱신본이 /deals/ 에디토리얼·FAQ 본문·FAQPage JSON-LD 를 지웠는지 확인한다.
    지워졌으면 tools/apply_deals_editorial.py 로 복원한 뒤 배포해야 한다."""
    path = os.path.join(ROOT, "deals", "index.html")
    if not os.path.exists(path):
        return
    # 판정은 복원 스크립트 한 곳에서 한다(--check): 에디토리얼 2섹션·FAQ 2문항·FAQPage JSON-LD·가격 확인일 불일치.
    chk = subprocess.run(
        [sys.executable, os.path.join(ROOT, "tools", "apply_deals_editorial.py"), "--check"],
        capture_output=True, text=True,
    )
    if chk.returncode != 0:
        msg = (chk.stdout or chk.stderr).strip() or "apply_deals_editorial.py --check 실패"
        problems["head"].append(
            f"deals/index.html: {msg} — python3 tools/apply_deals_editorial.py 로 복원 후 배포"
        )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true", help="사이트맵 URL을 실제로 요청해 HTTP 200 확인")
    ap.add_argument("--mobile", action="store_true", help="Playwright로 375·320px 오버플로·콘솔 확인")
    ap.add_argument("--paths", help="--mobile 대상 경로 제한 (쉼표 구분, 예: /,/deals/)")
    args = ap.parse_args()

    print(f"ROOT {ROOT}")
    locs = read_sitemap()
    check_links()
    check_head(locs)
    check_jsonld()
    check_deals_editorial()
    problems["redirect"].extend(check_retired_absent())
    problems["redirect"].extend(check_retired_links())
    print(f"사이트맵 {len(locs)} URL · HTML {sum(1 for _ in walk_html())}개 검사")

    if args.live:
        n = check_live(locs)
        print(f"라이브 {n} URL 요청 완료")

    if args.mobile:
        if args.paths:
            paths = [p.strip() for p in args.paths.split(",") if p.strip()]
        else:
            paths = [u[len(SITE):] or "/" for u in locs if not u.endswith(".html")]
            # 사이트맵에서 뺀 noindex 페이지도 화면은 계속 쓰는 페이지라 모바일 검사는 유지한다.
            for p in sorted(NOINDEX_PAGES):
                screen = "/" + (p[:-len("index.html")] if p.endswith("index.html") else p)
                if screen not in paths:
                    paths.append(screen)
        fails = check_mobile(paths)
        print(f"모바일 {len(paths)}페이지 × 375·320px 검사 완료")

    total = 0
    for key, items in problems.items():
        if items:
            print(f"\n## {key} ({len(items)})")
            for it in items[:40]:
                print(" -", it)
            total += len(items)

    print("\n결과:", "통과 (문제 0)" if total == 0 else f"문제 {total}건")
    sys.exit(0 if total == 0 else 1)


if __name__ == "__main__":
    main()
