#!/usr/bin/env python3
"""새 가이드 글 /guides/minwon24-night-guide.html 을 만든다 (2026-12-12).

기존 가이드 글(guides/juhyu-guide.html)의 스타일 블록을 그대로 쓰고, 본문은
민원24 시군 34개 페이지에 실린 표 값만으로 새로 쓴 비교·실전 글이다.
AdSense '가치가 별로 없는 콘텐츠' 대응으로 사이트의 '편집 콘텐츠' 축을 보강한다.

    python3 tools/build_minwon_guide.py            # 생성
    python3 tools/build_minwon_guide.py --check    # 있으면 종료 코드 0
"""
import io
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC = os.path.join(ROOT, "guides", "juhyu-guide.html")
DST = os.path.join(ROOT, "guides", "minwon24-night-guide.html")
URL = "https://bykosh.com/guides/minwon24-night-guide.html"
TITLE = "무인민원발급기 24시간 총정리 — 밤·주말에 서류 뽑는 법"
DESC = ("24시간 무인민원발급기라도 법원 점검 시간과 서류별 발급시간에 걸립니다. "
        "충남·경기 34개 시군 표에서 확인한 등기 가능 여부·수수료·시간 제한을 상황별로 정리했습니다.")

ARTICLES = [
    ("밤 11시에 등기부등본이 급할 때 — 점검 시간부터 확인", """<p>등기부등본은 24시간 발급기에서도 <strong>대법원 시스템 점검 시간</strong>에는 나오지 않습니다. 지자체 안내에 공통으로 실리는 정기 점검은 다음과 같습니다. 목요일 밤과 주말 새벽이 가장 위험합니다.</p>
<div class="tblwrap">
  <table>
    <caption>법원 시스템 정기 중단 시간(지자체 안내 공통)</caption>
    <thead><tr><th scope="col">구분</th><th scope="col">중단 일정</th></tr></thead>
    <tbody>
      <tr><td>등기부등본</td><td>매월 첫째·셋째 주 목요일 21:00~익일 06:00<br>매월 둘째 주 토요일 21:00~익일 08:00<br>매월 넷째 주 토요일 23:00~익일 09:00<br>매월 셋째 주 금요일 23:00~익일 06:00</td></tr>
      <tr><td>가족관계등록부·제적</td><td>매주 목요일 21:00~익일 06:00<br>매주 일요일 00:00~02:00<br>1·7월 셋째 주 금요일 22:00~익일 03:00</td></tr>
    </tbody>
  </table>
</div>
<p>이 시간에 걸리면 기기 화면에 '발급 불가'가 뜹니다. 급하면 무인발급기 대신 인터넷등기소(등기)나 전자가족관계등록시스템(가족관계)을 쓰는 편이 빠릅니다. 다만 두 서류 모두 본인 인증이 필요하고, 등기부등본은 수수료가 붙습니다.</p>"""),

    ("24시간이라도 서류마다 시간이 다릅니다", """<p>기기 운영시간과 서류 발급시간은 별개입니다. 같은 24시간 발급기에서도 서류에 따라 문이 닫힙니다.</p>
<ul>
  <li><strong>서천군</strong> — 24시간 발급기 5곳이지만 주민등록등본·토지·차량 서류가 <strong>06:00~24:00</strong>으로 적혀 있습니다. 기기는 열려 있어도 새벽 0~6시에는 아무것도 나오지 않습니다.</li>
  <li><strong>금산군</strong> — 24시간으로 적힌 발급기가 없습니다. 가장 늦은 곳이 군청 <strong>07:00~23:00</strong>이고, 등기·가족관계는 평일 09:00~18:00만입니다.</li>
  <li><strong>청양군</strong> — 24시간은 군청 정문 한 곳이고, 새벽 <strong>3:00~5:00</strong>에는 재부팅으로 잠시 멈춥니다.</li>
  <li><strong>국세 증명</strong> — 납세증명·소득금액증명 같은 국세 서류는 대부분 <strong>08:00~22:00</strong>(오산은 09:00~22:00)에만 나옵니다. 새벽에 급하면 나오지 않습니다.</li>
</ul>
<p>그래서 밤에 갈 때는 "기기가 열려 있나"보다 <strong>"내가 뽑을 서류가 지금 나오나"</strong>를 먼저 봐야 합니다. 각 시군 페이지의 '24시간 발급기' 표와 수수료 표 비고가 이 값을 담고 있습니다.</p>"""),

    ("등기부등본이 안 나오는 발급기가 있습니다", """<p>발급기 이름만 보고 가면 헛걸음하는 대표적인 경우입니다. 시군 표에 등기부등본 칸이 X로 적힌 곳들입니다.</p>
<ul>
  <li><strong>부여군청 중앙현관</strong> — 365일 24시간이지만 등기부등본이 안 됩니다. 바로 옆 부여읍 행정복지센터(사비로 36)는 됩니다.</li>
  <li><strong>아산시청 별관</strong> — 같은 주소(시민로 456)의 본관은 등기가 되고 별관은 안 됩니다. 배방읍은 4호기만 등기가 됩니다.</li>
  <li><strong>계룡대 제1·2정문</strong> — 군부대 안이라 출입 절차가 필요하고, 등기부등본도 나오지 않습니다.</li>
  <li><strong>서산의료원·서산중앙병원·공군 제20전투비행단</strong> — 가족관계·등기 모두 미발급입니다.</li>
</ul>
<p>반대 사례도 있습니다. <strong>평택의 병원 3곳</strong>(굿모닝병원·성모병원·PMC박병원)은 가족관계증명서는 안 되고 <strong>등기부등본은 됩니다</strong>. 병원 발급기는 지역마다 정반대라, 표의 두 칸을 모두 봐야 합니다.</p>"""),

    ("수수료는 지역마다 다릅니다", """<p>무인민원발급기 수수료는 자치단체 조례를 따릅니다. 같은 서류인데 지역에 따라 값이 다릅니다.</p>
<div class="tblwrap">
  <table>
    <caption>시군별로 눈에 띄는 수수료(각 시군 표 기준)</caption>
    <thead><tr><th scope="col">지역</th><th scope="col">주민등록등본</th><th scope="col">등기부등본</th><th scope="col">비고</th></tr></thead>
    <tbody>
      <tr><td>부여군</td><td>150원(관내)</td><td>1,000원</td><td>34개 지역 중 등본이 가장 쌈. 다른 지역은 대개 200원</td></tr>
      <tr><td>오산시</td><td>무료</td><td>1,000원</td><td>등기는 현금만</td></tr>
      <tr><td>예산군</td><td>무료</td><td>1,000원</td><td>등기만 유료, 나머지 대부분 무료</td></tr>
      <tr><td>청양군</td><td>무료</td><td>1,000원</td><td>등기는 군청·읍면만</td></tr>
      <tr><td>태안군·보령시</td><td>200원</td><td>1,400원</td><td>태안은 등기 현금만</td></tr>
      <tr><td>수원시</td><td>무료</td><td>1,400원</td><td>등기 현금 결제</td></tr>
    </tbody>
  </table>
</div>
<p>등기부등본은 1,000원인 곳과 1,400원인 곳이 갈립니다. 현금만 받는 기기도 있으니, 심야에 등기를 뽑을 때는 <strong>1,000원권과 500원권</strong>을 함께 챙기는 편이 안전합니다.</p>"""),

    ("상황별로 어디를 고를까", """<div class="tblwrap">
  <table>
    <caption>상황별 선택</caption>
    <thead><tr><th scope="col">상황</th><th scope="col">고를 곳</th><th scope="col">이유</th></tr></thead>
    <tbody>
      <tr><td>밤 11시, 등기부등본</td><td>시청·구청·읍면동 발급기</td><td>병원·터미널·군부대는 등기가 안 되는 경우가 많음. 목요일 21시 이후는 점검 확인</td></tr>
      <tr><td>새벽, 주민등록등본</td><td>옥외부스가 있는 시청·읍면</td><td>서천처럼 06시 이전 제한이 있는 곳은 피함</td></tr>
      <tr><td>주말 낮, 가족관계</td><td>24시간 옥외부스 또는 휴일 운영 읍면</td><td>태안·보령·금산 등은 휴일 09:00~18:00 운영</td></tr>
      <tr><td>인감증명·여권</td><td>민원실 창구(평일)</td><td>무인발급기에서 발급 불가. 여권은 야간창구 운영 지자체 확인</td></tr>
      <tr><td>시험·취업 서류(졸업·성적·병적)</td><td>24시간 발급기</td><td>교육·병적 증명은 무료이고 시간 제한이 적음</td></tr>
    </tbody>
  </table>
</div>
<p>지역별로 더 자세한 표는 <a href="/minwon24/">민원24 가이드</a>에서 시군을 골라 보세요. 34개 시군 모두 발급기별 운영시간·등기 가능 여부·수수료를 표로 정리해 두었습니다.</p>"""),

    ("방문 전 30초 체크", """<ul class="check">
  <li>오늘 요일과 시각이 <strong>법원 점검 시간</strong>에 걸리는지 봅니다(목요일 21시~금요일 06시, 토요일 밤).</li>
  <li>뽑을 서류가 그 기기에서 <strong>나오는 서류</strong>인지 표의 칸을 확인합니다(등기 X인 곳이 많습니다).</li>
  <li>수수료와 <strong>결제 수단</strong>을 확인합니다. 현금만 받는 기기가 있습니다.</li>
  <li>옥외부스라면 <strong>겨울철 결로·고장</strong> 여부를 시청 대표전화로 확인합니다.</li>
  <li>본인 확인이 필요한 서류는 <strong>신분증</strong>과 지문을 준비합니다.</li>
</ul>
<div class="warn"><strong>참고</strong> — 이 글의 값은 bykosh.com 민원24 시군 34개 페이지에 정리한 지자체 공개 표(2026년 12월 확인)에서 옮긴 것입니다. 운영시간·수수료는 조례와 시설 사정으로 바뀔 수 있으니, 방문 전에 해당 지자체 안내를 한 번 더 확인하세요.</div>"""),
]

FAQ = [
    ("24시간 발급기면 등기부등본이 항상 나오나요?",
     "아닙니다. 발급기마다 나오는 서류가 다릅니다. 부여군청 중앙현관, 아산시청 별관, 계룡대, 서산의 병원·군부대 발급기는 24시간이어도 등기부등본이 나오지 않습니다. 반대로 평택의 병원 3곳은 등기만 되고 가족관계증명서는 안 됩니다. 시군 페이지 표의 '등기부' 칸을 먼저 보세요."),
    ("목요일 밤에 왜 등기부등본이 안 나오나요?",
     "등기부등본은 대법원 시스템을 쓰기 때문에 정기 점검 시간에 끊깁니다. 매월 첫째·셋째 주 목요일 21:00~익일 06:00이 대표적이고, 둘째·넷째 주 토요일 밤에도 점검이 있습니다. 가족관계등록부는 매주 목요일 21:00~익일 06:00에 끊깁니다."),
    ("새벽에 주민등록등본을 뽑을 수 있는 곳이 있나요?",
     "지역에 따라 다릅니다. 서천군은 24시간 발급기라도 등본이 06:00~24:00만 나옵니다. 반면 대부분의 시군은 24시간 발급기에서 등본이 언제든 나오고, 오산·예산·청양은 등본 수수료가 무료입니다. 각 시군 페이지의 '24시간 발급기' 표를 확인하세요."),
    ("등기부등본 수수료가 지역마다 다른 이유는 무엇인가요?",
     "무인민원발급기 수수료는 자치단체 조례를 따르기 때문입니다. 등기부등본이 1,000원인 곳과 1,400원인 곳이 갈리고, 주민등록등본도 150원(부여)·200원·무료(오산·예산·청양)로 다릅니다. 방문할 지역의 수수료 표를 먼저 보는 것이 좋습니다."),
]


def style_block():
    src = io.open(SRC, encoding="utf-8").read()
    m = re.search(r"<style>.*?</style>", src, re.S)
    return m.group(0)


def bar_block():
    """공통 슬림 네비(BK-BAR) 블록을 기존 가이드 글에서 그대로 가져온다."""
    src = io.open(SRC, encoding="utf-8").read()
    a = src.index("<!-- BK-BAR:START")
    b = src.index("<!-- BK-BAR:END -->") + len("<!-- BK-BAR:END -->")
    return src[a:b].replace('aria-current="page"', "", 1)


def faq_html():
    return "\n".join(
        f'      <details>\n        <summary>{q}</summary>\n        <p>{a}</p>\n      </details>'
        for q, a in FAQ
    )


def faq_json():
    items = ",\n".join(
        '    {\n      "@type": "Question",\n      "name": %s,\n'
        '      "acceptedAnswer": { "@type": "Answer", "text": %s }\n    }'
        % (json_str(q), json_str(a))
        for q, a in FAQ
    )
    return ('{\n  "@context": "https://schema.org",\n  "@type": "FAQPage",\n'
            '  "mainEntity": [\n' + items + "\n  ]\n}")


def json_str(s):
    import json
    return json.dumps(s, ensure_ascii=False)


def page():
    sections = "\n\n    ".join(
        f'<h2>{i}. {h}</h2>\n    {body}' for i, (h, body) in enumerate(ARTICLES, 1)
    )
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://googleads.g.doubleclick.net https://*.doubleclick.net https://*.google.com https://*.gstatic.com https://adservice.google.com https://www.googletagmanager.com https://*.adtrafficquality.google; style-src 'self' 'unsafe-inline' https://*.google.com https://www.gstatic.com; img-src 'self' data: https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.gstatic.com https://www.google-analytics.com https://*.google-analytics.com https://*.adtrafficquality.google; font-src 'self' data: https://*.gstatic.com https://*.google.com; connect-src 'self' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://googleads.g.doubleclick.net https://*.doubleclick.net https://*.google.com https://*.gstatic.com https://adservice.google.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://*.adtrafficquality.google; frame-src https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://www.google.com https://*.adtrafficquality.google; object-src 'none'; base-uri 'self'">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{TITLE} | bykosh</title>
<meta name="description" content="{DESC}">
<meta name="author" content="bykosh">
<meta name="robots" content="index,follow">
<meta name="google-site-verification" content="ptZsnTQ9row0QLBh8gQFKnQ40yWvyzxS7UQ-XuCHuDs">
<meta name="theme-color" content="#f4f5f7">
<link rel="canonical" href="{URL}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="bykosh">
<meta property="og:title" content="{TITLE}">
<meta property="og:description" content="{DESC}">
<meta property="og:url" content="{URL}">
<meta property="og:locale" content="ko_KR">
<meta property="og:image" content="https://bykosh.com/assets/og-bykosh.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{TITLE}">
<meta name="twitter:description" content="{DESC}">
<meta name="twitter:image" content="https://bykosh.com/assets/og-bykosh.png">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='24' fill='%230a1120'/%3E%3Ctext x='50' y='70' font-size='58' font-family='sans-serif' font-weight='800' text-anchor='middle' fill='white'%3EK%3C/text%3E%3C/svg%3E">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4874652969935583" crossorigin="anonymous"></script>
<script type="application/ld+json">
{{
  "@context": "https://schema.org",
  "@graph": [
    {{
      "@type": "Article",
      "headline": "{TITLE}",
      "description": "{DESC}",
      "inLanguage": "ko",
      "datePublished": "2026-12-12",
      "dateModified": "2026-12-12",
      "author": {{ "@type": "Organization", "name": "bykosh", "url": "https://bykosh.com/" }},
      "publisher": {{ "@type": "Organization", "name": "bykosh", "url": "https://bykosh.com/" }},
      "mainEntityOfPage": {{ "@type": "WebPage", "@id": "{URL}" }}
    }},
    {{
      "@type": "BreadcrumbList",
      "itemListElement": [
        {{ "@type": "ListItem", "position": 1, "name": "bykosh", "item": "https://bykosh.com/" }},
        {{ "@type": "ListItem", "position": 2, "name": "가이드", "item": "https://bykosh.com/guides/" }},
        {{ "@type": "ListItem", "position": 3, "name": "{TITLE}", "item": "{URL}" }}
      ]
    }}
  ]
}}
</script>
<script type="application/ld+json">
{faq_json()}
</script>
{style_block()}
<!-- Google tag (gtag.js) — Google Analytics 4 -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-7GNNSLXB5Q"></script>
<script defer src="/ga.js"></script>
<link rel="stylesheet" href="../assets/site-kit.css">
</head>
<body>
<a class="skip" href="#main">본문으로 바로가기</a>

{bar_block()}

<main class="page" id="main">
  <nav class="crumb" aria-label="위치">
    <a href="/">bykosh</a><span aria-hidden="true">›</span><a href="/minwon24/">민원24 가이드</a><span aria-hidden="true">›</span><span>가이드</span>
  </nav>

  <article>
    <p class="eyebrow">생활 행정 · 2026.12.12 확인</p>
    <h1>{TITLE}</h1>
    <p class="lede">무인민원발급기는 밤에도 열리지만, <strong>모든 서류가 24시간 나오는 것은 아닙니다.</strong> 법원 시스템 점검 시간, 서류별 발급시간, 발급기별 등기 가능 여부가 모두 다릅니다. 이 글은 충남·경기 <strong>34개 시군 표</strong>를 나란히 놓고, 밤과 주말에 서류를 뽑을 때 실제로 갈리는 지점만 정리했습니다.</p>
    <p class="byline">bykosh · 2026년 12월 12일 기준 · 시군 34곳 지자체 공개 표 확인</p>

    <div class="quick">
      <p><strong>30초 요약</strong> — 등기부등본은 <strong>목요일 21:00~금요일 06:00</strong>과 토요일 밤 점검에 끊깁니다. 24시간 발급기라도 <strong>등기가 안 되는 곳</strong>(부여 군청, 아산 별관, 계룡대, 서산 병원·군부대)이 있고, <strong>서천은 등본이 06:00부터</strong>, <strong>금산은 24시간 발급기가 아예 없습니다.</strong> 등기 수수료는 1,000~1,400원으로 갈리고, 현금만 받는 기기도 있습니다.</p>
    </div>

    {sections}

  </article>

  <aside class="cta" aria-labelledby="cta-title">
    <span class="tag">내 지역 찾기</span>
    <h2 id="cta-title">34개 시군 발급기 표 보기</h2>
    <p>발급기별 24시간 여부·등기 가능 여부·수수료를 시군 페이지에 표로 정리했습니다.</p>
    <a class="btn" href="/minwon24/">민원24 가이드 열기 <span aria-hidden="true">→</span></a>
  </aside>

  <section class="faq">
    <h2>무인민원발급기 자주 묻는 질문</h2>
    <p>밤에 서류를 뽑을 때 가장 많이 갈리는 지점만 모았습니다.</p>
{faq_html()}
  </section>

  <nav class="rel" aria-labelledby="rel-title">
    <h2 id="rel-title">함께 보면 좋은 글</h2>
    <ul>
      <li><a href="/guides/juhyu-guide.html">2026 알바 주휴수당 계산 — 주 15시간·3.3% vs 4대보험 <span aria-hidden="true">→</span></a></li>
      <li><a href="/guides/island-survival-guide.html">무인도 생존 시뮬레이터 공략 — 4가지 결말과 구조 확률 <span aria-hidden="true">→</span></a></li>
    </ul>
  </nav>

<footer>
    <div class="foot-links">
      <a href="/">bykosh 허브</a>
      <a href="/minwon24/">민원24 가이드</a>
      <a href="/juhyu-calculator/">주휴수당 계산기</a>
      <a href="/about/">소개</a>
      <a href="/contact/">문의</a>
      <a href="/privacy.html">개인정보처리방침</a>
    </div>
    <p>bykosh 가이드 · 2026년 12월 12일 확인 · 시군 34곳의 지자체 공개 표를 원문으로 확인해 작성했습니다. 페이지에는 Google AdSense 등 맞춤형 광고가 게재될 수 있으며, 쿠키와 맞춤 광고 설정은 개인정보처리방침에서 확인할 수 있습니다.</p>
  </footer>
</main>
</body>
</html>
"""


def main():
    if "--check" in sys.argv:
        print("guide:", "있음" if os.path.exists(DST) else "없음")
        return 0 if os.path.exists(DST) else 1
    io.open(DST, "w", encoding="utf-8").write(page())
    print("wrote", os.path.relpath(DST, ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
