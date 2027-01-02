#!/usr/bin/env python3
"""bykosh.com AdSense 1단계 수술 복구 스크립트 (승인 후 1커밋).

`tools/adsense_phase1_restore_manifest.json` 의 기록을 그대로 되돌린다.

0. (2027-01-01 3R 확장) `p3_edits_20270101` 이 active 면 reversible_edits(privacy.html §3 공개 13 URL 기준 정리·1.5R 홈 스킵링크·contact 구문구)를
   before 로 되돌린다 — 게임·비핵심 계산기가 다시 공개되므로 저장 정보 안내와 홈·문의 문구도 원래대로 복원한다.
   permanent_edits(severance 기본일·정적 DOM 동기화·날짜 통일·클린 모드 문구)는 되돌리지 않는다.
0-2. (2027-01-01 2R 확장) `phase2b_20270101`·`phase2_20270101` 이 active 면 2R 보완 변경을 먼저 되돌린다
   — 2R deep-guide 추가분·reversible text_edits(phase2b), about 전면 개정, noindex 내부 링크
     평문(<span>) 전환, CSS 별칭·acc-open 보강, #deep-guide·#editorial-standard 시맨틱 전환,
     "26종" 수치 문구(phase2).
   (robots.txt 주석·unemployment 정적 DOM 동기화·코랩 2R 상시 정확성 수정은 되돌리지 않는다.)
1. `<template data-bk-p1="...">...</template>` 감싸기 해제(홈 카드·섹션·푸터 링크)
2. `<!-- BK-P1-NEW:...:START -->...END -->` 새 홈 블록 제거
3. text_edits(after→before) 되돌리기 — 홈 title/description/JSON-LD/FAQ, 푸터 문구
4. details `open` 원래 태그로 원복
5. meta robots `noindex, follow` → 원래 값 복원
6. manifest `active=false`

이어서 아래를 실행하면 사이트맵 42 URL·공통 nav·연관 카드까지 원 상태로 돌아간다:
    python3 tools/rebuild_sitemap.py
    python3 tools/apply_site_kit.py
    python3 tools/check_site.py
"""
import io
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MANIFEST_PATH = os.path.join(ROOT, "tools", "adsense_phase1_restore_manifest.json")

TEMPLATE_RE = re.compile(r'<template\b[^>]*\bdata-bk-p1="[^"]*"[^>]*>(.*?)</template>', re.S)
NEWBLOCK_RE = re.compile(r'^[ \t]*<!-- BK-P1-NEW:[a-z0-9-]+:START -->\n.*?<!-- BK-P1-NEW:[a-z0-9-]+:END -->\n', re.S | re.M)
# 2027-01-01 코랩 7adaacc9 선이식 블록(심화 해설·편집 기준 박스·누락 카드) — 복구 때 통째로 제거
BLOCK7A_RE = re.compile(r'^[ \t]*<!-- BK-7A:[^\n]*:START -->\n.*?^[ \t]*<!-- BK-7A:[^\n]*:END -->\n', re.S | re.M)

def read(path):
    with io.open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def write(path, text):
    with io.open(os.path.join(ROOT, path), "w", encoding="utf-8") as f:
        f.write(text)


def walk_html():
    out = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if not d.startswith(".") and d not in ("tools", "node_modules")]
        for fn in filenames:
            if fn.endswith(".html"):
                out.append(os.path.relpath(os.path.join(dirpath, fn), ROOT).replace(os.sep, "/"))
    return sorted(out)


def undo_p3(m, errors):
    """3R P2 정리 중 되돌릴 항목(privacy.html §3)을 before로 되돌린다.
    permanent_edits는 되돌리지 않는다."""
    p3 = m.get("p3_edits_20270101")
    if not p3 or not p3.get("active"):
        return None
    reverted = 0
    for e in reversed(p3.get("reversible_edits", [])):
        path = e["file"]
        s = read(path)
        if e["after"] not in s:
            errors.append(f"p3 after 없음: {path} ({e.get('id')} {e.get('part')})")
            continue
        write(path, s.replace(e["after"], e["before"], 1))
        reverted += 1
    if errors:
        return reverted
    p3["active"] = False
    p3["restored_at"] = "2027-01-01"
    return reverted


def undo_phase2b(m, errors):
    """2R 코랩 산출물 반영분 되돌리기 — 추가한 deep-guide 블록과 text_edits만 되돌린다.
    permanent_text_edits(상시 정확성 수정)는 되돌리지 않는다."""
    p2b = m.get("phase2b_20270101")
    if not p2b or not p2b.get("active"):
        return None
    removed = 0
    for e in p2b.get("deep_guide_added", []):
        path = e["file"]
        s = read(path)
        if e["after"] not in s:
            errors.append(f"phase2b deep_guide 없음: {path} ({e.get('marker')})")
            continue
        write(path, s.replace(e["after"] + "\n", "", 1))
        removed += 1
    for e in reversed(p2b.get("text_edits", [])):
        path = e["file"]
        s = read(path)
        want = e.get("occurrences", 1)
        if s.count(e["after"]) != want:
            errors.append(f"phase2b text_edit after 개수 불일치: {path} ({e.get('part')}) {s.count(e['after'])} != {want}")
            continue
        write(path, s.replace(e["after"], e["before"]))
    if errors:
        return removed
    p2b["active"] = False
    p2b["restored_at"] = "2027-01-01"
    return removed


def undo_phase2(m, errors):
    """2R(phase2_20270101) 변경 되돌리기. 상시 수정(permanent_edits)은 건드리지 않는다."""
    p2 = m.get("phase2_20270101")
    if not p2 or not p2.get("active"):
        return None
    stats = {"about": 0, "text": 0, "links": 0, "css": 0, "details": 0}

    def swap(e, count=None):
        path = e["file"]
        s = read(path)
        if e["after"] not in s:
            errors.append(f"phase2 after 없음: {path} ({e.get('part') or e.get('id') or e.get('href') or ''})")
            return False
        if count is not None and s.count(e["after"]) != count:
            errors.append(f"phase2 after 개수 불일치: {path} ({s.count(e['after'])} != {count})")
            return False
        write(path, s.replace(e["after"], e["before"]) if count is not None else s.replace(e["after"], e["before"], 1))
        return True

    for e in reversed(p2.get("about_rewrite", [])):
        if swap(e):
            stats["about"] += 1
    for e in reversed(p2.get("text_edits", [])):
        if swap(e, count=e.get("occurrences", 1)):
            stats["text"] += 1
    for e in reversed(p2.get("link_edits", [])):
        if swap(e):
            stats["links"] += 1
    for e in reversed(p2.get("css_edits", [])):
        if swap(e):
            stats["css"] += 1
    for e in reversed(p2.get("details_converted", [])):
        if swap(e):
            stats["details"] += 1
    if errors:
        return stats
    p2["active"] = False
    p2["restored_at"] = "2027-01-01"
    return stats


def main():
    with io.open(MANIFEST_PATH, encoding="utf-8") as f:
        m = json.load(f)
    if not m.get("active"):
        print("이미 복구됨(active=false) — 아무것도 하지 않습니다.")
        return 1
    errors = []

    # 0) 3R 되돌리기 (있으면 — privacy.html §3 reversible)
    p3_reverted = undo_p3(m, errors)
    if errors:
        print("3R(p3) 되돌리기 실패 항목:")
        for e in errors:
            print(" -", e)
        return 1
    if p3_reverted is not None:
        print(f"p3 되돌림: {p3_reverted}건 · p3 active=false (permanent_edits 유지)")

    # 0-2) 2R 보완 되돌리기 (있으면 — phase2b 추가분 → phase2 변경분 순서)
    p2b_removed = undo_phase2b(m, errors)
    if errors:
        print("2R(phase2b) 되돌리기 실패 항목:")
        for e in errors:
            print(" -", e)
        return 1
    if p2b_removed is not None:
        print(f"phase2b 되돌림: deep_guide {p2b_removed}개 제거 · phase2b active=false (permanent_text_edits 유지)")
    p2_stats = undo_phase2(m, errors)
    if errors:
        print("2R 되돌리기 실패 항목:")
        for e in errors:
            print(" -", e)
        return 1
    if p2_stats is not None:
        print(f"phase2 되돌림: about {p2_stats['about']} · text {p2_stats['text']} · links {p2_stats['links']} · "
              f"css {p2_stats['css']} · details {p2_stats['details']} · phase2 active=false")

    # 1·2) 템플릿 해제 + 새 블록 제거
    unwrapped = removed = 0
    for path in walk_html():
        s = read(path)
        orig = s
        s, n1 = TEMPLATE_RE.subn(r"\1", s)
        s, n2 = NEWBLOCK_RE.subn("", s)
        s, n3 = BLOCK7A_RE.subn("", s)
        if s != orig:
            write(path, s)
        unwrapped += n1
        removed += n2 + n3

    # 2b) 7adaacc9 선이식 CSS 제거 (assets/site-kit.css)
    css_path = os.path.join(ROOT, "assets", "site-kit.css")
    if os.path.exists(css_path):
        cs = read("assets/site-kit.css")
        cs2 = re.sub(r'\n*/\* BK-7A:css:START[^\n]*\*/\n.*?/\* BK-7A:css:END \*/\n?', '', cs, flags=re.S)
        if cs2 != cs:
            with io.open(css_path, "w", encoding="utf-8") as f:
                f.write(cs2.rstrip("\n") + "\n")

    # 3) text_edits 되돌리기 (역순)
    edited_files = set()
    for e in reversed(m.get("text_edits", [])):
        path = e["file"]
        s = read(path)
        if e["after"] not in s:
            errors.append(f"text_edit after 없음: {path} ({e['part']})")
            continue
        write(path, s.replace(e["after"], e["before"], 1))
        edited_files.add(path)

    # 4) details 원래 태그로
    for rec in m.get("details_open", {}).get("records", []):
        path = rec["file"]
        s = read(path)
        tags = re.findall(r"<details\b[^>]*>", s)
        if len(tags) != len(rec["before_tags"]):
            errors.append(f"details 개수 불일치: {path} ({len(tags)} != {len(rec['before_tags'])})")
            continue
        it = iter(rec["before_tags"])
        s = re.sub(r"<details\b[^>]*>", lambda mt: next(it), s)
        write(path, s)

    # 5) meta robots 복원
    for rec in m.get("meta_robots", []):
        path = rec["file"]
        s = read(path)
        want = f'<meta name="robots" content="{rec["before"]}">'
        got = f'<meta name="robots" content="{rec["after"]}">'
        if got not in s:
            errors.append(f"robots after 없음: {path}")
            continue
        write(path, s.replace(got, want, 1))

    # 6) 연관 카드 원문(BK-REL) 복원 — phase1 전 원래 블록 그대로
    for path, orig in (m.get("rel_override_original") or {}).items():
        s = read(path)
        a = s.find("<!-- BK-REL:START")
        b = s.find("<!-- BK-REL:END -->", a) + len("<!-- BK-REL:END -->")
        if a < 0 or b < len("<!-- BK-REL:END -->"):
            errors.append(f"BK-REL 마커 없음: {path}")
            continue
        write(path, s[:a] + orig + s[b:])

    if errors:
        print("복구 실패 항목:")
        for e in errors:
            print(" -", e)
        return 1

    m["active"] = False
    m["restored_at"] = "2027-01-01"
    m["restore_note_phase2"] = "phase2_20270101 active=false 처리 후 1단계 수술 복구 완료"
    with io.open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(m, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(f"template 해제 {unwrapped}개 · 새 블록 제거 {removed}개 · text_edits {len(m.get('text_edits', []))}건 · "
          f"details {sum(r['opened'] for r in m.get('details_open', {}).get('records', []))}개 · "
          f"meta robots {len(m.get('meta_robots', []))}개 복원 · active=false")
    print("이어서: python3 tools/rebuild_sitemap.py && python3 tools/apply_site_kit.py && python3 tools/check_site.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
