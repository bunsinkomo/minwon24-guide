#!/usr/bin/env python3
"""sitemap.xml 을 정보 페이지 중심으로 다시 쓴다 (2026-12-12).

AdSense 「가치가 별로 없는 콘텐츠」 대응 — 게임·실험 페이지가 민원24 허브와 같은
priority 0.9 를 받고 사이트맵 앞쪽에 몰려 있던 구성을, 생활 정보·도구·가이드를
앞세우고 게임은 뒤로 내린다. URL 목록 자체는 그대로 두고(모든 색인 대상 유지)
순서·priority·changefreq 만 조정한다.

    python3 tools/rebuild_sitemap.py           # 다시 쓰기
    python3 tools/rebuild_sitemap.py --check   # 규칙과 다르면 종료 코드 1
"""
import io
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = "https://bykosh.com"
LASTMOD = "2026-12-12"

CITIES = [
    # 충남 15
    "asan", "cheonan", "seosan", "dangjin", "gongju", "boryeong", "nonsan", "hongseong",
    "yesan", "gyeryong", "buyeo", "taean", "geumsan", "seocheon", "cheongyang",
    # 경기 19
    "pyeongtaek", "anseong", "osan", "hwaseong", "suwon", "yongin", "siheung", "gimpo",
    "bucheon", "anyang", "seongnam", "paju", "uijeongbu", "gwangmyeong", "gunpo",
    "uiwang", "hanam", "gwacheon", "guri",
]

# (경로, priority, changefreq) — 정보·도구·가이드 먼저, 게임·실험은 뒤
PAGES = (
    [("/", "1.0", "daily"),
     ("/minwon24/", "0.9", "weekly")]
    + [(f"/{c}/", "0.8", "weekly") for c in CITIES]
    + [("/juhyu-calculator/", "0.8", "weekly"),
       ("/life-roi/", "0.8", "weekly"),
       ("/guides/", "0.8", "weekly"),
       ("/guides/juhyu-guide.html", "0.8", "monthly"),
       ("/guides/minwon24-night-guide.html", "0.8", "monthly"),
       ("/about/", "0.6", "monthly"),
       ("/contact/", "0.5", "yearly"),
       ("/privacy.html", "0.3", "yearly"),
       ("/deals/", "0.7", "daily"),
       ("/survey/", "0.6", "monthly"),
       ("/ai-office/", "0.6", "monthly"),
       ("/notevy/", "0.5", "monthly"),
       ("/notevy/privacy/", "0.3", "yearly"),
       ("/notevy/terms/", "0.3", "yearly"),
       ("/en/korea-wh/", "0.7", "monthly"),
       ("/en/korea-wh/pay/", "0.6", "monthly"),
       ("/ja/korea-wh/", "0.7", "monthly"),
       ("/ja/korea-wh/pay/", "0.6", "monthly"),
       ("/guides/night-strategy.html", "0.6", "monthly"),
       ("/guides/island-survival-guide.html", "0.6", "monthly"),
       ("/night/", "0.5", "monthly"),
       ("/island/", "0.5", "monthly"),
       ("/korea-life/", "0.5", "monthly"),
       ("/2126/", "0.4", "monthly"),
       ("/cvs/", "0.4", "monthly"),
       ("/terrasim/", "0.3", "monthly"),
       ("/island/en/", "0.3", "monthly"),
       ("/lab/survive-12s/", "0.3", "monthly"),
       ]
)


def build():
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for path, prio, freq in PAGES:
        out += ["  <url>",
                f"    <loc>{SITE}{path}</loc>",
                f"    <lastmod>{LASTMOD}</lastmod>",
                f"    <changefreq>{freq}</changefreq>",
                f"    <priority>{prio}</priority>",
                "  </url>"]
    out.append("</urlset>")
    return "\n".join(out) + "\n"


def current_urls():
    s = io.open(os.path.join(ROOT, "sitemap.xml"), encoding="utf-8").read()
    return re.findall(r"<loc>\s*(.*?)\s*</loc>", s, re.S)


def main():
    want = build()
    path = os.path.join(ROOT, "sitemap.xml")
    old = io.open(path, encoding="utf-8").read()
    old_urls = sorted(current_urls())
    new_urls = sorted(f"{SITE}{p}" for p, _, _ in PAGES)
    if "--check" in sys.argv:
        ok = old == want and old_urls == new_urls
        print("sitemap:", "일치" if ok else "재생성 필요")
        if old_urls != new_urls:
            print("  빠진 URL:", sorted(set(old_urls) - set(new_urls)))
            print("  더한 URL:", sorted(set(new_urls) - set(old_urls)))
        return 0 if ok else 1
    io.open(path, "w", encoding="utf-8").write(want)
    print(f"sitemap.xml {len(PAGES)} URL · 정보/도구/가이드 우선 정렬")
    return 0


if __name__ == "__main__":
    sys.exit(main())
