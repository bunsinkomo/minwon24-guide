#!/usr/bin/env python3
"""`/deals/` 에디토리얼 2섹션 + FAQ 2문항 + FAQPage JSON-LD 를 넣고, 4개 언어 문안을 I18N 팩에 보강한다.

6,900원 시트 버튼(`.pt-btn`)의 가드도 함께 복원한다 — `rel="noopener noreferrer sponsored"`,
`utm_source=bykosh&utm_medium=deals`, `target="_blank"`, 44px 터치 타깃, `data-cta-pos="inline"`
(ga.js `cta_click` 의 위치 값).

히어로 바로 뒤에는 「목적별 추천 카드」(겨울 자취 필수템·생활 목적별, `DEALS-PURPOSE` 블록)를
따로 심는다. 이 블록은 기존 20종 카드(data-from="pN")의 이름·가격·정가·할인율·링크를
갱신본 카드에서 다시 읽어 맞추므로, 12:00 갱신으로 가격이 바뀌어도 추천 카드만 옛 값으로 남지 않는다.
새로 넣은 겨울 3종(data-new)은 고정이다.

`deals/index.html`은 매일 12:00 쿠팡 핫딜 갱신이 다시 만들 수 있다.
그때 이 스크립트를 한 번 실행하면(또는 갱신 스크립트의 마지막 단계에 넣으면)
에디토리얼 본문·FAQ 본문뿐 아니라 구조화 데이터의 `FAQPage`(JSON-LD `@graph`)까지 복원된다.
이미 들어 있으면 아무것도 바꾸지 않는다(멱등).

    python3 tools/apply_deals_editorial.py
    python3 tools/apply_deals_editorial.py --check   # 하나라도 없으면 종료 코드 1

FAQPage 의 답변에 들어가는 가격 확인일(`표시된 가격은 YYYY-MM-DD에 …`)은 페이지의
`가격 확인일 YYYY-MM-DD` 칩 값으로 매번 맞춘다. 갱신본이 날짜만 새로 써 놓고
구조화 데이터는 지난 날짜로 남는 일을 막는다.
"""
import argparse
import html as htmlmod
import io
import json
import os
import re
import sys
from urllib.parse import parse_qs, urlparse

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PAGE = os.path.join(ROOT, "deals", "index.html")
EDITORIAL = os.path.join(ROOT, "tools", "deals-editorial.html")
I18N = os.path.join(ROOT, "tools", "deals-editorial-i18n.json")

START = "<!-- DEALS-EDITORIAL:START"
FAQ_START = "<!-- DEALS-EDITORIAL-FAQ:START"
# 목적별 추천 카드(겨울 자취 필수템·생활 목적별) — 히어로 바로 뒤에 들어가는 별도 블록
PURPOSE_START = "<!-- DEALS-PURPOSE:START"
PURPOSE_END = "<!-- DEALS-PURPOSE:END -->"
FOOT_AD = "<!-- DEALS-FOOT-AD -->"
FOOT_AD_ANCHOR = '    <p class="aff-foot" data-i18n="foot.aff">'
FOOT_AD_KO = ('이 페이지는 Google AdSense 광고가 게재될 수 있으며, 광고 쿠키로 맞춤 광고가 표시될 수 있습니다. '
              '쿠키 사용과 맞춤 광고 끄는 방법은 <a href="/privacy.html">개인정보처리방침</a>에 있습니다.')
SCHEMA_START = "<!-- DEALS-FAQ-SCHEMA:START"
SCHEMA_END = "<!-- DEALS-FAQ-SCHEMA:END -->"
LD_OPEN = '<script type="application/ld+json">'
LD_CLOSE = "</script>"
PRICE_DATE_RE = re.compile(r"가격 확인일?\s*(\d{4}-\d{2}-\d{2})")
ANSWER_DATE_RE = re.compile(r"(표시된 가격은 )(\d{4}-\d{2}-\d{2})에")
LANGS = ("en", "zh", "ja")

# ── 6,900원 급여 시트 버튼(래피드) 가드 ──────────────────────────────
# 매일 12:00 쿠팡 핫딜 갱신본이 페이지를 다시 쓰면 버튼의 rel·UTM·터치 타깃이
# 예전 상태로 되돌아간다. 아래 세 가지를 복원하고, --check 에서는 빠지면 실패한다.
PAY_BTN_TAG = '<a class="pt-btn"'
PAY_BTN_URL = "https://www.latpeed.com/products/mdcw2"
PAY_BTN_REL = ("noopener", "noreferrer", "sponsored")
PAY_UTM = {"utm_source": "bykosh", "utm_medium": "deals"}
# ga.js 의 cta_click 이 읽는 위치 값(2026-12-14 `6529b4a`). 12:00 갱신본이 버튼을 다시 쓰면
# 속성이 사라져도 ga.js 폴백이 'inline' 으로 잡아 주지만, 페이지에 굳혀 두는 편이 낫다.
PAY_CTA_POS = "inline"
TOUCH_MARK = "/* DEALS-TOUCH-44"
TOUCH_CSS = (TOUCH_MARK + " — /deals/ 6,900원 시트 버튼 터치 타깃(최소 44px). "
             "tools/apply_deals_editorial.py 로 복원 */\n"
             ".pt-btn{min-height:44px;padding-top:12px;padding-bottom:12px}")


def read(path):
    with io.open(path, encoding="utf-8") as f:
        return f.read()


def split_parts():
    src = read(EDITORIAL)
    a = src.index(START)
    b = src.index("<!-- DEALS-EDITORIAL:END") + len("<!-- DEALS-EDITORIAL:END -->")
    c = src.index(FAQ_START)
    d = src.index("<!-- DEALS-EDITORIAL-FAQ:END") + len("<!-- DEALS-EDITORIAL-FAQ:END -->")
    return src[a:b].strip(), src[c:d].strip()


def purpose_part():
    """tools/deals-editorial.html 의 목적별 추천 카드 블록(마커 포함)."""
    src = read(EDITORIAL)
    a = src.index(PURPOSE_START)
    b = src.index(PURPOSE_END, a) + len(PURPOSE_END)
    return src[a:b].strip()


def fmt_krw(amount):
    return f"{int(amount):,}원"


def grid_card_info(html):
    """기존 20종 카드에서 pN 키별 이름·가격·정가·할인율·링크를 뽑는다."""
    info = {}
    for m in re.finditer(r'<article class="card"[^>]*>.*?</article>', html, re.S):
        c = m.group(0)
        km = re.search(r'data-i18n="(p\d+)\.name"', c)
        if not km:
            continue
        key = km.group(1)
        nm = re.search(r'<h2[^>]*>(.*?)</h2>', c, re.S)
        am = re.search(r'<strong[^>]*data-amount="(\d+)"[^>]*>([^<]*)</strong>', c)
        wm = re.search(r'data-was-amount="(\d+)"', c)
        pm = re.search(r'<span class="pct"[^>]*>([^<]+)</span>', c)
        hm = re.search(r'<a class="cta" href="([^"]+)"', c)
        if not (nm and am and hm):
            continue
        info[key] = {
            "name": nm.group(1).strip(),
            "amount": am.group(1),
            "price": am.group(2).strip(),
            "was": wm.group(1) if wm else None,
            "pct": pm.group(1).strip() if pm else None,
            "href": hm.group(1),
        }
    return info


def sync_purpose(tpl, html):
    """목적별 추천 카드 중 기존 20종(data-from="pN")의 이름·가격·정가·할인율·링크를
    12:00 갱신본의 카드 값과 맞춘다. 새로 넣은 겨울 3종(data-new)은 그대로 둔다."""
    cards = grid_card_info(html)

    def repl(m):
        open_tag, key, body, close = m.group(1), m.group(2), m.group(3), m.group(4)
        info = cards.get(key)
        if not info:
            return m.group(0)
        body = re.sub(
            r'(<span class="pk-name" data-i18n=")[^"]+("[^>]*>).*?(</span>)',
            lambda mm: mm.group(1) + key + ".name" + mm.group(2) + info["name"] + mm.group(3),
            body, count=1, flags=re.S)
        body = re.sub(
            r'<strong class="pk-price" data-amount="\d+">[^<]*</strong>',
            f'<strong class="pk-price" data-amount="{info["amount"]}">{info["price"]}</strong>',
            body, count=1)
        if info["was"]:
            was_html = f'<s class="pk-was" data-was-amount="{info["was"]}">{fmt_krw(info["was"])}</s>'
            if '<s class="pk-was"' in body:
                body = re.sub(r'<s class="pk-was"[^>]*>[^<]*</s>', was_html, body, count=1)
            else:
                body = re.sub(r'(<strong class="pk-price"[^>]*>[^<]*</strong>)',
                              lambda mm: mm.group(1) + was_html, body, count=1)
        else:
            body = re.sub(r'<s class="pk-was"[^>]*>[^<]*</s>', '', body, count=1)
        if info["pct"]:
            pct_html = f'<span class="pk-pct">{info["pct"]}</span>'
            if 'class="pk-pct"' in body:
                body = re.sub(r'<span class="pk-pct">[^<]*</span>', pct_html, body, count=1)
        else:
            body = re.sub(r'<span class="pk-pct">[^<]*</span>', '', body, count=1)
        body = re.sub(r'(<a class="pk-cta" href=")[^"]+(")',
                      lambda mm: mm.group(1) + info["href"] + mm.group(2), body, count=1)
        return open_tag + body + close

    return re.sub(
        r'(<article class="pk-card[^"]*"[^>]*\bdata-from="(p\d+)"[^>]*>)(.*?)(</article>)',
        repl, tpl, flags=re.S)


def purpose_insert_index(html):
    """목적별 추천 카드를 넣을 자리 — 히어로 바로 뒤(급여 시트 배너 앞)."""
    i = html.find('<section class="paytool"')
    if i >= 0:
        return i
    i = html.find('<section class="hero"')
    if i >= 0:
        j = html.find('</section>', i)
        if j >= 0:
            return j + len('</section>')
    j = html.find('<main>')
    if j >= 0:
        return j + len('<main>')
    return -1


def schema_parts():
    """tools/deals-editorial.html 의 FAQPage 노드 템플릿(JSON 문자열)."""
    src = read(EDITORIAL)
    a = src.index(SCHEMA_START)
    a = src.index("-->", a) + len("-->")  # 마커 주석은 여러 줄일 수 있다
    b = src.index(SCHEMA_END)
    return src[a:b].strip()


def page_price_date(html):
    m = PRICE_DATE_RE.search(html)
    return m.group(1) if m else None


def ld_json_spans(html):
    """(start, end, inner) — <script type="application/ld+json"> 블록들."""
    spans = []
    pos = 0
    while True:
        s = html.find(LD_OPEN, pos)
        if s < 0:
            return spans
        e = html.find(LD_CLOSE, s)
        if e < 0:
            return spans
        spans.append((s, e + len(LD_CLOSE), html[s + len(LD_OPEN):e]))
        pos = e + len(LD_CLOSE)


def rewrite_block(html, start, end, obj):
    """JSON-LD 블록 하나만 다시 쓰되, <script> 안쪽 앞뒤 줄바꿈·들여쓰기는 그대로 둔다."""
    inner = html[start + len(LD_OPEN):end - len(LD_CLOSE)]
    stripped = inner.strip()
    lead = inner[:len(inner) - len(inner.lstrip())]
    trail = inner[len(inner.rstrip()):]
    body = json.dumps(obj, indent=1, ensure_ascii=False)
    if not stripped:
        lead, trail = "\n", "\n"
    elif not trail:
        trail = ""
    return html[:start + len(LD_OPEN)] + lead + body + trail + html[end - len(LD_CLOSE):]


def find_faq_node(obj):
    if isinstance(obj, dict):
        if obj.get("@type") == "FAQPage":
            return obj
        for v in obj.values():
            found = find_faq_node(v)
            if found is not None:
                return found
    elif isinstance(obj, list):
        for v in obj:
            found = find_faq_node(v)
            if found is not None:
                return found
    return None


def sync_answer_date(node, date):
    """FAQPage 답변의 '표시된 가격은 YYYY-MM-DD에' 를 페이지 날짜로 맞춘다."""
    changed = False
    for q in node.get("mainEntity", []) or []:
        ans = q.get("acceptedAnswer")
        if not isinstance(ans, dict):
            continue
        text = ans.get("text")
        if not isinstance(text, str):
            continue
        new = ANSWER_DATE_RE.sub(lambda m: m.group(1) + date + "에", text, count=1)
        if new != text:
            ans["text"] = new
            changed = True
    return changed


def faq_answer_date(node):
    for q in node.get("mainEntity", []) or []:
        ans = q.get("acceptedAnswer")
        if isinstance(ans, dict) and isinstance(ans.get("text"), str):
            m = ANSWER_DATE_RE.search(ans["text"])
            if m:
                return m.group(2)
    return None


def patch_schema(html, node_text, date):
    """FAQPage JSON-LD 를 넣거나 날짜를 맞춘다. (html, 상태문자열) 반환."""
    node = json.loads(node_text)
    spans = ld_json_spans(html)
    for start, end, block in spans:
        try:
            obj = json.loads(block)
        except ValueError:
            continue
        if not isinstance(obj, dict) or "@graph" not in obj:
            continue
        existing = find_faq_node(obj)
        if existing is not None:
            if date and sync_answer_date(existing, date):
                return rewrite_block(html, start, end, obj), "date synced"
            return html, "schema present"
        obj["@graph"].append(node)
        return rewrite_block(html, start, end, obj), "schema restored"

    # @graph JSON-LD 가 아예 없는 갱신본 — head 끝에 구조화 데이터를 새로 넣는다.
    head_end = html.find("</head>")
    if head_end < 0:
        raise SystemExit("ERROR: </head> not found, cannot add FAQPage JSON-LD")
    newblock = (
        "<!-- 구조화 데이터: FAQPage (tools/apply_deals_editorial.py 복원) -->\n"
        + LD_OPEN + "\n"
        + json.dumps({"@context": "https://schema.org", "@graph": [node]}, indent=1, ensure_ascii=False)
        + "\n" + LD_CLOSE + "\n"
    )
    return html[:head_end] + newblock + html[head_end:], "schema added"


def pay_btn_span(html):
    """6,900원 시트 버튼(<a class="pt-btn" …>) 의 (start, end). 없으면 None."""
    s = html.find(PAY_BTN_TAG)
    if s < 0:
        return None
    e = html.find(">", s)
    if e < 0:
        return None
    return s, e + 1


def tag_attr(tag, name):
    m = re.search(r'\b' + name + r'="([^"]*)"', tag)
    return m.group(1) if m else None


def pay_href_ok(href_raw):
    if not href_raw:
        return False
    u = urlparse(htmlmod.unescape(href_raw))
    base = urlparse(PAY_BTN_URL)
    if u.scheme != "https" or u.netloc != base.netloc or u.path != base.path:
        return False
    q = parse_qs(u.query)
    return all(q.get(k, [""])[0] == v for k, v in PAY_UTM.items())


def pay_rel_ok(rel_raw):
    if not rel_raw:
        return False
    return set(htmlmod.unescape(rel_raw).split()) >= set(PAY_BTN_REL)


def pt_btn_touch_ok(html):
    """`.pt-btn{…}` 규칙 중 min-height 가 44px 이상인 것이 있는지."""
    for m in re.finditer(r'\.pt-btn\s*\{([^}]*)\}', html):
        mm = re.search(r'min-height:\s*(\d+)px', m.group(1))
        if mm and int(mm.group(1)) >= 44:
            return True
    return False


def pay_btn_missing(html):
    """버튼의 세 가지 가드 중 빠진 것 목록(비어 있으면 정상)."""
    span = pay_btn_span(html)
    if span is None:
        return ["6,900원 시트 버튼 없음"]
    tag = html[span[0]:span[1]]
    missing = []
    if not pay_rel_ok(tag_attr(tag, "rel")):
        missing.append("6,900원 시트 버튼 rel=noopener noreferrer sponsored")
    if not pay_href_ok(tag_attr(tag, "href")):
        missing.append("6,900원 시트 버튼 utm_source=bykosh&utm_medium=deals")
    if not pt_btn_touch_ok(html):
        missing.append("6,900원 시트 버튼 44px 터치 타깃")
    if tag_attr(tag, "data-cta-pos") != PAY_CTA_POS:
        missing.append("6,900원 시트 버튼 data-cta-pos=inline")
    return missing


def normalize_pay_href(href_raw):
    """래피드 시트 URL 로 고정하고 utm_source=bykosh·utm_medium=deals 를 보장한다."""
    plain = htmlmod.unescape(href_raw or "")
    u = urlparse(plain)
    keep = []
    for part in u.query.split("&"):
        if not part:
            continue
        if part.split("=")[0] in PAY_UTM:
            continue
        keep.append(part)
    query = "&".join([f"{k}={v}" for k, v in PAY_UTM.items()] + keep)
    return f"{PAY_BTN_URL}?{query}" if query else PAY_BTN_URL


def restore_pay_btn(html):
    """버튼 태그의 rel·UTM·target 과 44px 규칙을 되돌린다. (html, 상태문자열)"""
    span = pay_btn_span(html)
    if span is None:
        return html, "pay button missing"
    s, e = span
    tag = html[s:e]
    new = tag

    href = tag_attr(new, "href")
    want_href = normalize_pay_href(href).replace("&", "&amp;")
    if href is None:
        new = new[:2] + f' href="{want_href}"' + new[2:]
    elif href != want_href:
        new = new.replace(f'href="{href}"', f'href="{want_href}"', 1)

    rel = tag_attr(new, "rel")
    if rel is None:
        new = new[:-1] + f' rel="{" ".join(PAY_BTN_REL)}">'
    elif not pay_rel_ok(rel):
        new = new.replace(f'rel="{rel}"', f'rel="{" ".join(PAY_BTN_REL)}"', 1)

    if tag_attr(new, "target") is None:
        new = new[:-1] + ' target="_blank">'

    cta_pos = tag_attr(new, "data-cta-pos")
    if cta_pos is None:
        new = new[:-1] + f' data-cta-pos="{PAY_CTA_POS}">'
    elif cta_pos != PAY_CTA_POS:
        new = new.replace(f'data-cta-pos="{cta_pos}"', f'data-cta-pos="{PAY_CTA_POS}"', 1)

    html = html[:s] + new + html[e:]

    if not pt_btn_touch_ok(html):
        head_end = html.find("</head>")
        style_at = html.rfind("</style>", 0, head_end) if head_end > 0 else -1
        if style_at >= 0:
            html = html[:style_at] + "\n" + TOUCH_CSS + "\n" + html[style_at:]
        elif head_end >= 0:
            html = html[:head_end] + "<style>\n" + TOUCH_CSS + "\n</style>\n" + html[head_end:]
        else:
            return html, "touch css not inserted"
    return html, "pay button restored" if new != tag else "pay button ok"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="없으면 1로 종료")
    args = ap.parse_args()

    html = read(PAGE)
    block, faq = split_parts()
    date = page_price_date(html)
    purpose_want = sync_purpose(purpose_part(), html)

    missing = []
    if START not in html:
        missing.append("에디토리얼 2섹션")
    if FAQ_START not in html:
        missing.append("FAQ 2문항")
    if PURPOSE_START not in html:
        missing.append("목적별 추천 카드")
    else:
        pa = html.index(PURPOSE_START)
        pb = html.index(PURPOSE_END, pa) + len(PURPOSE_END)
        if html[pa:pb].strip() != purpose_want.strip():
            missing.append("목적별 추천 카드 동기화(가격·링크)")
    page_node = None
    for _, _, jsblock in ld_json_spans(html):
        try:
            page_node = find_faq_node(json.loads(jsblock))
        except ValueError:
            page_node = None
        if page_node is not None:
            break
    if FOOT_AD not in html:
        missing.append("푸터 광고 고지(foot.ad)")
    if page_node is None:
        missing.append("FAQPage 구조화 데이터")
    elif date and faq_answer_date(page_node) and faq_answer_date(page_node) != date:
        missing.append(f"FAQPage 날짜 불일치({faq_answer_date(page_node)} ≠ {date})")
    missing.extend(pay_btn_missing(html))

    if args.check:
        print("deals editorial restore needed: " + " · ".join(missing) if missing else "deals editorial ok")
        return 1 if missing else 0

    before = html
    print("deals editorial already present" if not missing else "deals editorial restore needed: " + " · ".join(missing))

    # 0) 목적별 추천 카드 — 히어로 뒤(paytool 배너 앞)에 심고, 갱신본이 바꾼 가격·링크를 기존 20종 카드와 맞춘다.
    if PURPOSE_START in html:
        a = html.index(PURPOSE_START)
        b = html.index(PURPOSE_END, a) + len(PURPOSE_END)
        if html[a:b].strip() != purpose_want.strip():
            html = html[:a] + purpose_want + html[b:]
            print("purpose block synced from tools/deals-editorial.html")
    else:
        at = purpose_insert_index(html)
        if at < 0:
            print("ERROR: purpose block anchor not found", file=sys.stderr)
            return 2
        html = html[:at] + purpose_want + "\n\n  " + html[at:]
        print("purpose block inserted")

    # 1) 「이렇게 골랐습니다」 위에 두 섹션
    anchor = '\n  <section class="how" aria-labelledby="how-title">'
    if START in html:
        # 원본(tools/deals-editorial.html)이 바뀌었으면 페이지 블록도 같은 내용으로 맞춘다.
        a = html.index(START)
        b = html.index("<!-- DEALS-EDITORIAL:END", a) + len("<!-- DEALS-EDITORIAL:END -->")
        current = html[a:b].strip()
        want = block.strip()
        if current != want:
            html = html[:a] + want + html[b:]
            print("editorial block synced from tools/deals-editorial.html")
    else:
        if anchor not in html:
            print("ERROR: how-title anchor not found", file=sys.stderr)
            return 2
        html = html.replace(anchor, "\n" + block + anchor, 1)

    # 2) FAQ 마지막 details 뒤 — 푸터 앞 가장 가까운 FAQ 컨테이너 닫힘에 넣는다.
    #    푸터와 섹션 사이에 다른 블록(공통 슬림 바·연관 카드 등)이 들어와도 같은 자리를 찾는다.
    if FAQ_START in html:
        a = html.index(FAQ_START)
        b = html.index("<!-- DEALS-EDITORIAL-FAQ:END", a) + len("<!-- DEALS-EDITORIAL-FAQ:END -->")
        if html[a:b].strip() != faq.strip():
            html = html[:a] + faq.strip() + html[b:]
            print("editorial FAQ synced")
    else:
        foot_at = html.find('<footer class="site-foot">')
        faq_anchor = None
        if foot_at >= 0:
            for m in re.finditer(r"\n    </div>\n  </section>", html[:foot_at]):
                faq_anchor = m
        if faq_anchor is None:
            print("ERROR: faq end anchor not found", file=sys.stderr)
            return 2
        at = faq_anchor.start()
        html = html[:at] + "\n" + faq + html[at:]

    # 2-2) 푸터 광고 고지 — 갱신본이 푸터를 다시 써도 한 줄은 남긴다.
    if FOOT_AD not in html and FOOT_AD_ANCHOR in html:
        html = html.replace(FOOT_AD_ANCHOR,
                            FOOT_AD + '\n    <p class="foot-ad" data-i18n-html="foot.ad">' + FOOT_AD_KO + '</p>\n' + FOOT_AD_ANCHOR, 1)

    # 2-3) 6,900원 시트 버튼 — rel·UTM·44px 터치 타깃을 되돌린다.
    html, pay_state = restore_pay_btn(html)
    print("pay button:", pay_state)

    # 3) FAQPage JSON-LD — 갱신본이 구조화 데이터를 통째로 지웠으면 @graph 끝에 되돌려 넣는다.
    node_text = schema_parts()
    if "{{PRICE_DATE}}" in node_text:
        if not date:
            print("WARN: 가격 확인일을 페이지에서 찾지 못해 '최근'으로 채웁니다", file=sys.stderr)
        node_text = node_text.replace("{{PRICE_DATE}}", date or "최근")
    html, schema_state = patch_schema(html, node_text, date)
    print("FAQPage JSON-LD:", schema_state)
    if schema_state == "schema present" and not date:
        print("WARN: 가격 확인일을 찾지 못해 구조화 데이터 날짜는 그대로 둡니다", file=sys.stderr)

    # 4) en/zh/ja I18N 팩에 키 보강 (팩 안에 없을 때만)
    tr = json.load(open(I18N, encoding="utf-8"))
    i18n_at = html.find("var I18N")
    obj_at = html.find("{", i18n_at)
    depth = 0
    instr = False
    esc = False
    obj_end = -1
    for k in range(obj_at, len(html)):
        c = html[k]
        if instr:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == '"':
                instr = False
            continue
        if c == '"':
            instr = True
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                obj_end = k + 1
                break
    if obj_at < 0 or obj_end < 0:
        print("ERROR: I18N object not found", file=sys.stderr)
        return 2
    obj = json.loads(html[obj_at:obj_end])
    for lang in LANGS:
        if lang not in obj:
            print("ERROR: I18N pack missing:", lang, file=sys.stderr)
            return 2
        for k, v in tr[lang].items():
            # 목적별 추천(pk.*)은 이 스크립트가 관리하는 새 키라 팩 값이 바뀌면 페이지에도 덮어쓴다.
            if k not in obj[lang] or (k.startswith("pk.") and obj[lang].get(k) != v):
                obj[lang][k] = v
    html = html[:obj_at] + json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + html[obj_end:]

    if html == before:
        print("no change")
        return 0
    with io.open(PAGE, "w", encoding="utf-8") as f:
        f.write(html)
    print("deals/index.html updated")
    return 0


if __name__ == "__main__":
    sys.exit(main())
