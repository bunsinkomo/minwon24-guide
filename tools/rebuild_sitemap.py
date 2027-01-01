#!/usr/bin/env python3
"""sitemap.xml 을 정보 페이지 중심으로 다시 쓴다 (2026-12-12).

AdSense 「가치가 별로 없는 콘텐츠」 대응 — 게임·실험 페이지가 민원24 허브와 같은
priority 0.9 를 받고 사이트맵 앞쪽에 몰려 있던 구성을, 생활 정보·도구·가이드를
앞세우고 게임은 뒤로 내린다. 2026-12-13부터는 게임 8종을 `noindex, follow`로 돌리고
사이트맵에서 아예 빼서, 색인되는 URL은 정보·도구·가이드만 남긴다.
2026-12-21 클린 모드(P0): 미출시 앱(Notevy 3쪽)·법적 고지(/senior-care-privacy/),
제휴 링크가 몰린 /deals/(대안 B)도 `noindex, follow`로 돌리고 사이트맵에서 뺀다.
2026-12-26: 무인민원발급기·민원24 가이드 정리 — /minwon24/ 허브, 시·군 36곳,
/guides/minwon24-night-guide.html, 설문 패널 가이드(/survey/)는 사이트맵에서 뺀다(42 URL).
2026-12-28: 위 39개 경로의 소프트 404 스텁 파일을 삭제해 진짜 HTTP 404가 된다(사이트맵 변동 없음).

    python3 tools/rebuild_sitemap.py           # 다시 쓰기
    python3 tools/rebuild_sitemap.py --check   # 규칙과 다르면 종료 코드 1
"""
import io
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SITE = "https://bykosh.com"
LASTMOD = "2026-12-15"

# 2027-01-01 AdSense 1단계 수술(단일 컨셉 압축): 복구 매니페스트가 active 이면 사이트맵을
# 유지 13 URL(핵심 계산기 8 + /2027-changes/ + /·/about/·/contact/·/privacy.html)로 압축한다.
# 승인 후 tools/adsense_phase1_restore.py 로 active 를 끄고 manifest 를 풀면 42 URL 로 돌아온다.
PHASE1_MANIFEST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "adsense_phase1_restore_manifest.json")


def _phase1():
    try:
        with io.open(PHASE1_MANIFEST, encoding="utf-8") as f:
            data = json.load(f)
        return data if data.get("active") else None
    except (OSError, ValueError):
        return None


PHASE1 = _phase1()
# 이번 실행에서 실제로 고친 URL만 lastmod를 올린다. 전체를 매번 올리면 lastmod 신호가
# 무의미해지므로(Google은 신뢰할 수 없는 lastmod를 무시한다) 페이지별로 따로 적는다.
LASTMOD_BY_PATH = {
    "/en/korea-wh/": "2026-12-26",
    "/en/korea-wh/pay/": "2026-12-22",
    "/ai-office/": "2026-12-25",
    "/refund-calculator/": "2026-12-25",
    "/case-01/": "2026-12-25",
    # 2026-12-19: 양주시 17단계 신설 + 36개 지역 동기화(허브·소개·문의·방침·야간 가이드·가이드)
    "/yangju/": "2026-12-24",
    "/minwon24/": "2026-12-24",
    "/about/": "2026-12-26",
    "/contact/": "2026-12-26",
    # 2026-12-22 13라운드: /contact/ 최종 수정일·정정 안내 문구·중복 링크 정리, /about/ 중복 링크 정리
    "/privacy.html": "2026-12-26",
    "/guides/minwon24-night-guide.html": "2026-12-24",
    "/guides/juhyu-guide.html": "2026-12-25",
    # 2026-12-24 8시간 자율가동 1라운드: BreadcrumbList JSON-LD 보강(계산기 3·허브·가이드 3) + juhyu WebApplication url
    "/guides/night-strategy.html": "2026-12-24",
    "/guides/island-survival-guide.html": "2026-12-24",
    # 2026-12-21: /welfare-calculator/ 신설 + /severance-calculator/ 신설 + /welfare/·/net-pay-calculator/·/juhyu-calculator/·/refund-calculator/ 연결 + 허브 카드·푸터
    # 2026-12-21 (자율 가동 2차): 미색인 시군 5곳 본문 보강(#route·#p24·FAQ)
    "/uiwang/": "2026-12-24",
    "/gwacheon/": "2026-12-24",
    "/guri/": "2026-12-24",
    # 2026-12-21 (클린 모드 P1): 시·군 최약 10곳 #local-help(일자리·복지 연락처) 보강 + life-tools 무료 카드 교체
    "/gyeryong/": "2026-12-24",
    "/taean/": "2026-12-24",
    "/gongju/": "2026-12-24",
    "/hongseong/": "2026-12-24",
    "/geumsan/": "2026-12-24",
    "/buyeo/": "2026-12-24",
    "/anseong/": "2026-12-24",
    "/seosan/": "2026-12-24",
    "/boryeong/": "2026-12-24",
    "/seocheon/": "2026-12-24",
    # 2026-12-22 (클린 모드 P2): 시·군 잔여 최약 5곳 #local-help(일자리·복지 연락처) 보강
    "/pyeongtaek/": "2026-12-24",
    "/cheongyang/": "2026-12-24",
    "/osan/": "2026-12-24",
    "/dangjin/": "2026-12-24",
    "/asan/": "2026-12-24",
    # 2026-12-22 (클린 모드 P3): 시·군 최약 5곳(군포·천안·안양·광명·김포) #local-help(일자리·복지 연락처) 보강
    "/gunpo/": "2026-12-24",
    "/cheonan/": "2026-12-24",
    "/anyang/": "2026-12-24",
    "/gwangmyeong/": "2026-12-24",
    "/gimpo/": "2026-12-24",
    # 2026-12-22 (클린 모드 P4): 시·군 잔여 최약 5곳(의정부·논산·예산·파주·부천) #local-help(일자리·복지 연락처) 보강
    "/uijeongbu/": "2026-12-24",
    "/nonsan/": "2026-12-24",
    "/yesan/": "2026-12-24",
    "/paju/": "2026-12-24",
    "/bucheon/": "2026-12-24",
    # 2026-12-22 (클린 모드 P5): 시·군 잔여 최약 5곳(용인·성남·화성·시흥·하남) #local-help(일자리·복지 연락처) 보강
    "/yongin/": "2026-12-24",
    "/seongnam/": "2026-12-24",
    "/hwaseong/": "2026-12-24",
    "/siheung/": "2026-12-24",
    "/hanam/": "2026-12-24",
    # 2026-12-22 (클린 모드 P6): 시·군 마지막 잔여 6곳(수원·의왕·과천·구리·남양주·양주) #local-help(일자리·복지 연락처) 보강 — 36개 시·군 100% 완주
    "/suwon/": "2026-12-24",
    "/uiwang/": "2026-12-22",
    "/gwacheon/": "2026-12-22",
    "/guri/": "2026-12-22",
    "/namyangju/": "2026-12-24",
    "/yangju/": "2026-12-22",
    # 2026-12-22: /health-insurance-calculator/ 신설 + 허브 카드·연관 카드·본문 상호 링크 동기화
    "/welfare-calculator/": "2026-12-25",
    "/severance-calculator/": "2026-12-25",
    "/unemployment-calculator/": "2026-12-24",
    # 2026-12-27 5시간 수익화·전환 2라운드: 클린 문구 정리(얼리버드·크몽·심사·UTM·유료 CTA 제거)
    "/year-end-tax-calculator/": "2026-12-27",
    "/net-pay-calculator/": "2026-12-25",
    "/health-insurance-calculator/": "2026-12-24",
    # 2026-12-22: /jeonse-wolse-calculator/ 신설 + 허브 카드·연관 카드·상호 링크 동기화
    "/jeonse-wolse-calculator/": "2026-12-24",
    # 2026-12-22: /vat-calculator/ 신설 + 허브 카드·연관 카드·상호 링크 동기화
    "/vat-calculator/": "2026-12-24",
    # 2026-12-22: /parental-leave-calculator/ 신설 + 허브 카드·연관 카드·상호 링크 동기화
    "/parental-leave-calculator/": "2026-12-24",
    # 2026-12-22: /income-tax-calculator/ 신설 + 허브 카드·연관 카드·상호 링크 동기화
    # 2026-12-25: /savings-interest-calculator/ 상호 연관 카드(savings) 추가
    "/income-tax-calculator/": "2026-12-25",
    # 2026-12-23: /home-loan-calculator/ 신설 + 허브 카드·연관 카드·상호 링크 동기화
    "/home-loan-calculator/": "2026-12-24",
    # 2026-12-23: /property-tax-calculator/ 신설 + 허브·연관 카드·상호 링크 동기화
    "/property-tax-calculator/": "2026-12-24",
    # 2026-12-23: /housing-subscription-calculator/ 신설 + 허브·연관 카드·상호 링크 동기화
    "/housing-subscription-calculator/": "2026-12-24",
    # 2026-12-23: /inheritance-tax-calculator/ 신설 + 허브·연관 카드·상호 링크 동기화
    "/inheritance-tax-calculator/": "2026-12-24",
    # 2026-12-23: /welfare-basic-calculator/ 신설 + 허브·연관 카드·상호 링크 동기화
    "/welfare-basic-calculator/": "2026-12-24",
    # 2026-12-23: /pension-isa-calculator/ 신설 + 허브·연관 카드·상호 링크 동기화
    # 2026-12-25: /savings-interest-calculator/ 상호 연관 카드(savings) 추가
    "/pension-isa-calculator/": "2026-12-25",
    # 2026-12-24: /nz-wh-calculator/ 신설 + 허브·연관 카드·상호 링크 동기화
    # 2026-12-27 2라운드: 클린 문구 정리(얼리버드 가격 문구 제거)
    "/nz-wh-calculator/": "2026-12-27",
    # 2026-12-25: /2027-changes/ 신설 + 허브·가이드·소개·방침 동기화
    "/2027-changes/": "2026-12-26",
    # 2026-12-25: /youth-benefit-calculator/ 신설 + 허브·가이드·소개·방침·2027-changes 디렉터리 동기화
    "/youth-benefit-calculator/": "2026-12-25",
    # 2026-12-25: /health-dependent-calculator/ 신설 + 허브·가이드·소개·방침·2027-changes 디렉터리 동기화
    # 2026-12-27: 안내문 정정(소득 정산 6종·감소·증가 / 임의계속가입 요건 / 비과세 연금 제외)
    "/health-dependent-calculator/": "2026-12-27",
    # 2026-12-25: /card-deduction-calculator/ 신설 + 허브·가이드·소개·방침·2027-changes 디렉터리 동기화
    # 2026-12-27 2라운드: GA4 calc_start/calc_complete 계측 추가
    "/card-deduction-calculator/": "2026-12-27",
    # 2026-12-25: /car-tax-calculator/ 신설 + 허브·가이드·소개·방침·2027-changes 디렉터리 동기화
    "/car-tax-calculator/": "2026-12-25",
    # 2026-12-25: /acquisition-tax-calculator/ 신설 + 허브·가이드·소개·방침·2027-changes 디렉터리 동기화
    "/acquisition-tax-calculator/": "2026-12-25",
    # 2026-12-25: /savings-interest-calculator/ 신설 + 허브·가이드·소개·방침·2027-changes 디렉터리 동기화
    "/savings-interest-calculator/": "2026-12-25",
    # 2026-12-22 AdSense P1-1·P1-3·P2-1·P2-2·P2-3 패치: 접힘 기준표 open·워홀 급여 안내 접힘 해소·사건파일 세계관 보강
    "/ja/korea-wh/pay/": "2026-12-22",
    "/welfare/": "2026-12-25",
    "/": "2026-12-26",
    # 2026-12-22 클린 모드 본문 /deals/ 링크 13개(11쪽) 숨김·교체 — 나머지 6쪽 lastmod 갱신
    "/life-roi/": "2026-12-26",
    "/ja/korea-wh/": "2026-12-26",
    "/guides/": "2026-12-26",
    "/juhyu-calculator/": "2026-12-24",
}

# 2026-12-25 8시간 자율가동 1라운드: 2027 장기요양보험료율 표기 정합성 보완
# (juhyu 총 0.9994%↔근로자 0.4997%·건강보험 지역 전액·공포 전 상태 통일 + juhyu-guide 1원 정합)
for _p in ("/juhyu-calculator/", "/health-insurance-calculator/", "/net-pay-calculator/", "/guides/juhyu-guide.html"):
    LASTMOD_BY_PATH[_p] = "2026-12-25"

# 2026-12-26 밤 루틴: 가이드 확인일 정합(주휴수당 가이드 12-05→12-25) 반영
for _p in ("/juhyu-calculator/", "/guides/juhyu-guide.html"):
    LASTMOD_BY_PATH[_p] = "2026-12-26"

# 2026-12-27 4시간 자율가동: 주휴수당·퇴직금 계산기 클린 모드 — 잔여 유료 CTA(래피드 mdcw2) 제거
for _p in ("/juhyu-calculator/", "/severance-calculator/"):
    LASTMOD_BY_PATH[_p] = "2026-12-27"

# 2026-12-27 클린 모드 PR 초안: 클린 모드 이전 계산기 5곳의 잔여 유료 CTA(래피드·크몽) 제거
for _p in ("/refund-calculator/", "/net-pay-calculator/", "/welfare-calculator/", "/life-roi/", "/unemployment-calculator/"):
    LASTMOD_BY_PATH[_p] = "2026-12-27"

# 2026-12-27 클린 모드 Tier 1·2 추가 정리: 홈 #shop 외부 유료 링크 3건 임시 숨김 +
# 판매 랜딩 6종(welfare·ai-office·en/ja korea-wh) adsbygoogle.js 제거(심사 중)
for _p in ("/", "/ai-office/", "/welfare/", "/en/korea-wh/", "/en/korea-wh/pay/", "/ja/korea-wh/", "/ja/korea-wh/pay/"):
    LASTMOD_BY_PATH[_p] = "2026-12-27"

# 2026-12-27 5시간 수익화·전환 1라운드 Draft PR: 핵심 계산기 결과 바로 아래 「이 결과, 다음에 확인할 것」+ 「결과 요약 복사」
for _p in ("/health-dependent-calculator/", "/year-end-tax-calculator/", "/card-deduction-calculator/",
           "/jeonse-wolse-calculator/", "/juhyu-calculator/", "/life-roi/",
           "/unemployment-calculator/", "/severance-calculator/"):
    LASTMOD_BY_PATH[_p] = "2026-12-27"

# 2026-12-28 2시간 자율가동 4라운드 Draft PR: 주요 계산기 4쪽 모바일 ATF 접힘선(hero-note details)·h1 공백·dateModified 정합
# — net-pay-calculator는 위 6라운드 블록에서 이미 2026-12-28
for _p in ("/card-deduction-calculator/", "/unemployment-calculator/", "/severance-calculator/"):
    LASTMOD_BY_PATH[_p] = "2026-12-28"

# 2026-12-28 5시간 수익화·전환 3라운드 Draft PR: 결과 바로 아래 「이 결과, 다음에 확인할 것」+ 「결과 요약 복사」 3쪽 통일(실수령액·환급·복지)
for _p in ("/net-pay-calculator/", "/refund-calculator/", "/welfare-calculator/"):
    LASTMOD_BY_PATH[_p] = "2026-12-28"

# 2026-12-28 5시간 수익화·전환 4라운드 Draft PR: BK-NEXT + 결과 요약 복사 5쪽 추가(주택청약·내집마련대출·육아휴직·종합소득세·연금저축ISA)
for _p in ("/housing-subscription-calculator/", "/home-loan-calculator/", "/parental-leave-calculator/",
           "/income-tax-calculator/", "/pension-isa-calculator/", "/vat-calculator/"):
    LASTMOD_BY_PATH[_p] = "2026-12-28"

# 2026-12-28 5시간 수익화·전환 5라운드 Draft PR: 남은 계산기 9쪽 BK-NEXT + GA4 calc_start/calc_complete(취득세·자동차세·건강보험료·상속세·부동산세금·예적금이자·부가가치세·기초생활·청년지원금)
# + 주택청약·연금저축ISA calc_start/calc_complete 보강
for _p in ("/acquisition-tax-calculator/", "/car-tax-calculator/", "/health-insurance-calculator/",
           "/inheritance-tax-calculator/", "/property-tax-calculator/", "/savings-interest-calculator/",
           "/vat-calculator/", "/welfare-basic-calculator/", "/youth-benefit-calculator/",
           "/housing-subscription-calculator/", "/pension-isa-calculator/"):
    LASTMOD_BY_PATH[_p] = "2026-12-28"

# 2026-12-28 5시간 수익화·전환 6라운드 Draft PR: 남은 계산기 GA4 calc_start/calc_complete 보강(life-roi·welfare-calculator·nz-wh-calculator)
# — welfare-calculator는 3라운드 블록에서 이미 2026-12-28 · nz-wh-calculator는 PR #5와 같은 파일이라 lastmod는 PR #5 머지 후 값 유지
for _p in ("/life-roi/",):
    LASTMOD_BY_PATH[_p] = "2026-12-28"

# 2026-12-28 2시간 자율가동 1라운드: JSON-LD dateModified ↔ sitemap lastmod 정합성 보정
# — night-strategy·island-survival-guide는 12-24 이후 12-26 메뉴 정리(4c1d71c)로 실제 HTML이 바뀌어 lastmod 2026-12-26으로 올림
#   (juhyu-guide 12-26·en/ja korea-wh 12-27 lastmod는 이미 정합)
for _p in ("/guides/night-strategy.html", "/guides/island-survival-guide.html"):
    LASTMOD_BY_PATH[_p] = "2026-12-26"

# 2026-12-28 2시간 자율가동 3라운드 Draft PR: 모바일 ATF 접힘선 개선(hero-note·legend details 접기, stats·chips 1줄 가로 스크롤)
for _p in ("/health-dependent-calculator/", "/jeonse-wolse-calculator/", "/2027-changes/", "/year-end-tax-calculator/"):
    LASTMOD_BY_PATH[_p] = "2026-12-28"

# 2026-12-28 애드센스 치명 4건 + 비콘텐츠 정리 Draft PR:
# 홈 정체성(제목·메타·히어로)·가격표 배너 정리, 계산기 10곳 "준비 중" 자리표시 제거,
# about Notevy 블록 제거, 주휴수당 결과 스크롤 여백.
for _p in ("/", "/about/", "/juhyu-calculator/", "/home-loan-calculator/", "/housing-subscription-calculator/",
           "/income-tax-calculator/", "/inheritance-tax-calculator/", "/nz-wh-calculator/",
           "/parental-leave-calculator/", "/pension-isa-calculator/", "/property-tax-calculator/",
           "/welfare-basic-calculator/", "/year-end-tax-calculator/"):
    LASTMOD_BY_PATH[_p] = "2026-12-28"

# 2026-12-31 Round 1 SEO·콘텐츠 보강 Draft PR:
# 메타 설명 160자 이내 정리(12쪽)·짧은 title 보강(about·contact·privacy)·계산기 연도 title 2026·2027(3쪽)·
# skip link 5쪽·계산기 WebApplication dateModified 보강(17쪽)·최종 업데이트 날짜 갱신.
for _p in ("/juhyu-calculator/", "/life-roi/", "/refund-calculator/", "/welfare-calculator/",
           "/health-insurance-calculator/", "/vat-calculator/", "/parental-leave-calculator/",
           "/income-tax-calculator/", "/home-loan-calculator/", "/property-tax-calculator/",
           "/housing-subscription-calculator/", "/inheritance-tax-calculator/",
           "/welfare-basic-calculator/", "/pension-isa-calculator/", "/nz-wh-calculator/",
           "/2027-changes/", "/youth-benefit-calculator/", "/savings-interest-calculator/",
           "/net-pay-calculator/", "/severance-calculator/", "/about/", "/contact/",
           "/privacy.html", "/welfare/", "/en/korea-wh/pay/", "/ja/korea-wh/pay/", "/case-01/"):
    LASTMOD_BY_PATH[_p] = "2026-12-31"

# 2026-12-31 Round 2 SEO·2027 확정 수치 반영 Draft PR:
# 2027 확정 고시·시행령(대통령령 제37003호·제37052호, 고시 제2026-280호)을 계산기·허브·FAQ·가이드에 반영 + 내부 링크 보강
for _p in ("/unemployment-calculator/", "/health-dependent-calculator/", "/jeonse-wolse-calculator/",
           "/en/korea-wh/", "/ja/korea-wh/", "/guides/juhyu-guide.html", "/guides/night-strategy.html",
           "/guides/island-survival-guide.html"):
    LASTMOD_BY_PATH[_p] = "2026-12-31"

CITIES = [
    # 충남 15
    "asan", "cheonan", "seosan", "dangjin", "gongju", "boryeong", "nonsan", "hongseong",
    "yesan", "gyeryong", "buyeo", "taean", "geumsan", "seocheon", "cheongyang",
    # 경기 21
    "pyeongtaek", "anseong", "osan", "hwaseong", "suwon", "yongin", "siheung", "gimpo",
    "bucheon", "anyang", "seongnam", "paju", "uijeongbu", "gwangmyeong", "gunpo",
    "uiwang", "hanam", "gwacheon", "guri", "namyangju", "yangju",
]

# 2026-12-19: 36개 지역 전환으로 모든 시군 페이지의 og:image:alt·지역 목록을 갱신해
# 시군 페이지 36곳 모두 그날 날짜로 올린다(기존 12/15 날짜가 남지 않게).
# 2026-12-21: AdSense 클린 모드(P0-2) — 36개 시군 연관 카드를 무료 동선으로 바꿔
# 시군 페이지 36곳 모두 2026-12-21 로 올린다.
for _c in CITIES:
    LASTMOD_BY_PATH.setdefault(f"/{_c}/", "2026-12-21")

# 2026-12-24 8시간 자율가동 4라운드: 36개 시·군 OG·twitter 메타 완결성 보강
for _c in CITIES:
    LASTMOD_BY_PATH[f"/{_c}/"] = "2026-12-24"

# 2026-12-25 8시간 자율가동 7라운드: FAQ JSON-LD 답변 문구 정렬(seocheon·cheonan)
LASTMOD_BY_PATH["/seocheon/"] = "2026-12-25"
LASTMOD_BY_PATH["/cheonan/"] = "2026-12-25"

# 2027-01-01 홈 낡은 문구 정리 Draft PR: 홈(2027 최저임금 10,700원 재계산·만료 문구·푸터)과
# 공개 페이지 푸터 © 2026–2027 갱신(about·contact·privacy)만 반영
for _p in ("/", "/about/", "/contact/", "/privacy.html"):
    LASTMOD_BY_PATH[_p] = "2027-01-01"

# 2026-12-26: 무인민원발급기·민원24 가이드 정리 — 허브·시군 36곳·야간 가이드는
# 경량 리디렉트 스텁(noindex,nofollow → 홈)이 돼 사이트맵에서 뺀다.
RETIRED_PAGES = ("/minwon24/", "/guides/minwon24-night-guide.html", "/survey/") + tuple(f"/{c}/" for c in CITIES)

# (경로, priority, changefreq) — 정보·도구·가이드 먼저, 게임·실험은 뒤
PAGES = (
    [("/", "1.0", "daily")]
    + [("/juhyu-calculator/", "0.8", "weekly"),
       ("/life-roi/", "0.8", "weekly"),
       ("/refund-calculator/", "0.8", "weekly"),
       ("/net-pay-calculator/", "0.8", "weekly"),
       ("/welfare-calculator/", "0.8", "weekly"),
       ("/severance-calculator/", "0.8", "weekly"),
       ("/unemployment-calculator/", "0.8", "weekly"),
       ("/year-end-tax-calculator/", "0.8", "weekly"),
       ("/health-insurance-calculator/", "0.8", "weekly"),
       ("/jeonse-wolse-calculator/", "0.8", "weekly"),
       ("/vat-calculator/", "0.8", "weekly"),
       ("/parental-leave-calculator/", "0.8", "weekly"),
       ("/income-tax-calculator/", "0.8", "weekly"),
       ("/home-loan-calculator/", "0.8", "weekly"),
       ("/property-tax-calculator/", "0.8", "weekly"),
       ("/housing-subscription-calculator/", "0.8", "weekly"),
       ("/inheritance-tax-calculator/", "0.8", "weekly"),
       ("/welfare-basic-calculator/", "0.8", "weekly"),
       ("/pension-isa-calculator/", "0.8", "weekly"),
       ("/nz-wh-calculator/", "0.8", "weekly"),
       ("/2027-changes/", "0.8", "weekly"),
       ("/youth-benefit-calculator/", "0.8", "weekly"),
       ("/health-dependent-calculator/", "0.8", "weekly"),
       ("/card-deduction-calculator/", "0.8", "weekly"),
       ("/car-tax-calculator/", "0.8", "weekly"),
       ("/acquisition-tax-calculator/", "0.8", "weekly"),
       ("/savings-interest-calculator/", "0.8", "weekly"),
       ("/guides/", "0.8", "weekly"),
       ("/guides/juhyu-guide.html", "0.8", "monthly"),
       ("/about/", "0.6", "monthly"),
       ("/contact/", "0.5", "yearly"),
       ("/privacy.html", "0.3", "yearly"),
       ("/ai-office/", "0.6", "monthly"),
       ("/welfare/", "0.6", "monthly"),
       ("/en/korea-wh/", "0.7", "monthly"),
       ("/en/korea-wh/pay/", "0.6", "monthly"),
       ("/ja/korea-wh/", "0.7", "monthly"),
       ("/ja/korea-wh/pay/", "0.6", "monthly"),
       ("/guides/night-strategy.html", "0.6", "monthly"),
       ("/guides/island-survival-guide.html", "0.6", "monthly"),
       ("/case-01/", "0.7", "monthly"),
       ]
)

# 2027-01-01 AdSense 1단계 수술: active 이면 유지 URL만 남기고 lastmod 를 2027-01-01 로 맞춘다.
PHASE1_HIDDEN = ()
if PHASE1:
    PAGES = tuple((e["path"], e["priority"], e["changefreq"]) for e in PHASE1["sitemap"]["keep"])
    PHASE1_HIDDEN = tuple(PHASE1["hide_urls"])
    for _e in PHASE1["sitemap"]["keep"]:
        LASTMOD_BY_PATH[_e["path"]] = _e["lastmod"]

# 웹게임 8종(게임 7종 + /island/en/)은 2026-12-13부터 `noindex, follow`다.
# AdSense 「가치가 별로 없는 콘텐츠」 방어 — 화면은 메뉴·허브 카드로 그대로 열리지만
# 검색 색인·사이트맵에서는 뺀다. 다시 색인하려면 여기와 GAME_NOINDEX_PAGES를 함께 고친다.
GAME_NOINDEX_PAGES = ("/night/", "/island/", "/island/en/", "/korea-life/",
                      "/2126/", "/cvs/", "/terrasim/", "/lab/survive-12s/")
# 2026-12-21 클린 모드(P0-1·P0-4)로 사이트맵에서 뺀 `noindex, follow` 페이지.
CLEAN_NOINDEX_PAGES = ("/notevy/", "/notevy/privacy/", "/notevy/terms/",
                       "/senior-care-privacy/", "/deals/")


def build():
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for path, prio, freq in PAGES:
        assert path not in GAME_NOINDEX_PAGES and path not in CLEAN_NOINDEX_PAGES, path
        assert path not in RETIRED_PAGES, path
        assert path not in PHASE1_HIDDEN, path
        lastmod = LASTMOD_BY_PATH.get(path, LASTMOD)
        out += ["  <url>",
                f"    <loc>{SITE}{path}</loc>",
                f"    <lastmod>{lastmod}</lastmod>",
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
    stray = [u for u in old_urls if u.replace(SITE, "") in GAME_NOINDEX_PAGES + CLEAN_NOINDEX_PAGES + RETIRED_PAGES + PHASE1_HIDDEN]
    if stray and "--check" in sys.argv:
        print("  noindex·정리 페이지가 사이트맵에 남아 있음:", stray)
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
