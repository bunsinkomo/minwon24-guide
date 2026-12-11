#!/usr/bin/env python3
"""`/deals/` 에디토리얼 2섹션 + FAQ 2문항을 넣고, 4개 언어 문안을 I18N 팩에 보강한다.

`deals/index.html`은 매일 12:00 쿠팡 핫딜 갱신이 다시 만들 수 있다.
그때 이 스크립트를 한 번 실행하면(또는 갱신 스크립트의 마지막 단계에 넣으면) 에디토리얼이 복원된다.
이미 들어 있으면 아무것도 바꾸지 않는다(멱등).

    python3 tools/apply_deals_editorial.py
    python3 tools/apply_deals_editorial.py --check   # 없으면 종료 코드 1
"""
import argparse
import io
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PAGE = os.path.join(ROOT, "deals", "index.html")
EDITORIAL = os.path.join(ROOT, "tools", "deals-editorial.html")
I18N = os.path.join(ROOT, "tools", "deals-editorial-i18n.json")

START = "<!-- DEALS-EDITORIAL:START"
FAQ_START = "<!-- DEALS-EDITORIAL-FAQ:START"
LANGS = ("en", "zh", "ja")


def read(path):
    with io.open(path, encoding="utf-8") as f:
        return f.read()


def write(path, text):
    with io.open(path, "w", encoding="utf-8") as f:
        f.write(text)


def split_parts():
    src = read(EDITORIAL)
    a = src.index(START)
    b = src.index("<!-- DEALS-EDITORIAL:END") + len("<!-- DEALS-EDITORIAL:END -->")
    c = src.index(FAQ_START)
    d = src.index("<!-- DEALS-EDITORIAL-FAQ:END") + len("<!-- DEALS-EDITORIAL-FAQ:END -->")
    return src[a:b].strip(), src[c:d].strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="없으면 1로 종료")
    args = ap.parse_args()

    html = read(PAGE)
    block, faq = split_parts()
    missing = (START not in html) or (FAQ_START not in html)
    if args.check:
        print("editorial missing" if missing else "editorial present")
        return 1 if missing else 0
    if not missing:
        print("editorial already present")

    # 1) 「이렇게 골랐습니다」 위에 두 섹션
    anchor = '\n  <section class="how" aria-labelledby="how-title">'
    if START not in html:
        if anchor not in html:
            print("ERROR: how-title anchor not found", file=sys.stderr)
            return 2
        html = html.replace(anchor, "\n" + block + anchor, 1)

    # 2) FAQ 마지막 details 뒤
    faq_anchor = "\n    </div>\n  </section>\n\n  <footer class=\"site-foot\">"
    if FAQ_START not in html:
        if faq_anchor not in html:
            print("ERROR: faq end anchor not found", file=sys.stderr)
            return 2
        html = html.replace(faq_anchor, "\n" + faq + faq_anchor, 1)

    # 3) en/zh/ja I18N 팩에 키 보강 (팩 안에 없을 때만)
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

    write(PAGE, html)
    print("editorial restored")
    return 0


if __name__ == "__main__":
    sys.exit(main())
