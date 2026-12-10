#!/usr/bin/env python3
"""deals/index.html 인라인 base64 상품 이미지를 deals/img/{productId}.webp 로 분리한다.

    python3 tools/split_deals_images.py            # 변환 + HTML 교체
    python3 tools/split_deals_images.py --dry-run  # 결과만 확인

- productId 규칙: 해당 카드의 쿠팡 파트너스 링크 `https://link.coupang.com/a/{code}` 의
  `{code}` (카드마다 1개, 이미지 링크와 CTA가 같은 코드를 쓴다).
- 변환: Pillow, WebP quality 82, method 6, 원본 픽셀 크기 유지(400x400), 메타데이터 제거.
- 상단 카드 4장(idx 0~3)은 eager(첫 장은 fetchpriority=high), 5번째부터 lazy+async.
- 쿠팡 로고·배지 등 <img> 가 아닌 인라인 SVG·아이콘은 건드리지 않는다.
"""
import argparse
import base64
import io
import os
import re
import sys

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PAGE = os.path.join(ROOT, "deals", "index.html")
IMGDIR = os.path.join(ROOT, "deals", "img")
QUALITY = 82
EAGER_COUNT = 4

IMG_RE = re.compile(
    r'<img src="data:image/(?P<fmt>[a-zA-Z+]+);base64,(?P<b64>[A-Za-z0-9+/=]+)"'
    r'(?P<rest>[^>]*)>'
)
CARD_RE = re.compile(r'<article class="card".*?</article>', re.S)
CODE_RE = re.compile(r'https://link\.coupang\.com/a/([A-Za-z0-9]+)')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    html = open(PAGE, encoding="utf-8").read()
    cards = CARD_RE.findall(html)
    imgs = list(IMG_RE.finditer(html))
    if len(cards) != len(imgs):
        sys.exit(f"카드 {len(cards)}개 / 인라인 이미지 {len(imgs)}개 — 개수가 달라 중단")

    os.makedirs(IMGDIR, exist_ok=True)
    total = 0
    replace = []
    for idx, (card, m) in enumerate(zip(cards, imgs)):
        cm = CODE_RE.search(card)
        if not cm:
            sys.exit(f"{idx}번 카드에서 쿠팡 링크 코드를 찾지 못함")
        pid = cm.group(1)
        raw = base64.b64decode(m.group("b64"))
        im = Image.open(io.BytesIO(raw)).convert("RGB")
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=QUALITY, method=6)
        data = buf.getvalue()
        total += len(data)
        out = os.path.join(IMGDIR, f"{pid}.webp")
        if not args.dry_run:
            with open(out, "wb") as f:
                f.write(data)
        if idx == 0:
            lz = 'loading="eager" fetchpriority="high" decoding="async"'
        elif idx < EAGER_COUNT:
            lz = 'loading="eager" decoding="async"'
        else:
            lz = 'loading="lazy" decoding="async"'
        rest = re.sub(r'\s*(loading|decoding|fetchpriority)="[^"]*"', "", m.group("rest"))
        new = f'<img src="img/{pid}.webp"{rest} {lz}>'
        replace.append((m.group(0), new))
        print(f"{idx:2d} {pid:12s} {im.size[0]}x{im.size[1]} {len(raw):7d}B jpeg -> {len(data):6d}B webp")

    for old, new in replace:
        html = html.replace(old, new, 1)

    if not args.dry_run:
        open(PAGE, "w", encoding="utf-8").write(html)
    print(f"\nWebP {len(replace)}개 합계 {total} bytes ({total/1024:.1f} KB)")
    print(f"deals/index.html {len(html.encode('utf-8'))} bytes")


if __name__ == "__main__":
    main()
