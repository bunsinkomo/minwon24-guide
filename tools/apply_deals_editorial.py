#!/usr/bin/env python3
"""`/deals/` 에디토리얼 2섹션 + FAQ 2문항 + FAQPage JSON-LD 를 넣고, 4개 언어 문안을 I18N 팩에 보강한다.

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
import io
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PAGE = os.path.join(ROOT, "deals", "index.html")
EDITORIAL = os.path.join(ROOT, "tools", "deals-editorial.html")
I18N = os.path.join(ROOT, "tools", "deals-editorial-i18n.json")

START = "<!-- DEALS-EDITORIAL:START"
FAQ_START = "<!-- DEALS-EDITORIAL-FAQ:START"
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="없으면 1로 종료")
    args = ap.parse_args()

    html = read(PAGE)
    block, faq = split_parts()
    date = page_price_date(html)

    missing = []
    if START not in html:
        missing.append("에디토리얼 2섹션")
    if FAQ_START not in html:
        missing.append("FAQ 2문항")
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

    if args.check:
        print("deals editorial restore needed: " + " · ".join(missing) if missing else "deals editorial ok")
        return 1 if missing else 0

    before = html
    print("deals editorial already present" if not missing else "deals editorial restore needed: " + " · ".join(missing))

    # 1) 「이렇게 골랐습니다」 위에 두 섹션
    anchor = '\n  <section class="how" aria-labelledby="how-title">'
    if START not in html:
        if anchor not in html:
            print("ERROR: how-title anchor not found", file=sys.stderr)
            return 2
        html = html.replace(anchor, "\n" + block + anchor, 1)

    # 2) FAQ 마지막 details 뒤 — 푸터 앞 가장 가까운 FAQ 컨테이너 닫힘에 넣는다.
    #    푸터와 섹션 사이에 다른 블록(공통 슬림 바·연관 카드 등)이 들어와도 같은 자리를 찾는다.
    if FAQ_START not in html:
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
            if k not in obj[lang]:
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
