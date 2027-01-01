#!/usr/bin/env python3
"""bykosh.com 공통 슬림 네비 · 연관 카드(디자인 2안)를 공개 페이지 전체에 다시 심는다.

디자인 2안(전 페이지 네비·컬러·연관 카드 통일)의 실제 적용 도구.
페이지별 CSS는 그대로 두고 assets/site-kit.css 한 장만 링크해 .bk-* 규격으로 맞춘다.

  python3 tools/apply_site_kit.py            # 적용 (클린 모드 기본)
  python3 tools/apply_site_kit.py --paid     # 승인 후 유료 시트 카드·자취핫딜 메뉴·푸터 링크 복원해 적용
  python3 tools/apply_site_kit.py --check    # 적용 상태만 확인 (배포 전 게이트)

2026-12-22 AdSense 클린 모드 P1-2: 심사 중에는 전역 네비(「자취핫딜」/Deals/お買い得)와
전역 푸터의 /deals/ 링크를 숨긴다. /deals/ 페이지 자체와 기존 유입 URL 은 그대로 둔다.
`--paid` 로 돌리면 네비·푸터의 /deals/ 링크가 복원된다.

2026-12-22 AdSense 클린 모드 P1-2 후속(본문): 사이트맵 67 URL 의 <main> 본문에 남은 /deals/
링크 13개(11쪽)와 사이트맵 밖 noindex 5쪽(게임 4종·/notevy/)의 /deals/ 링크를 클린 모드에서
숨기거나 /guides/·/health-insurance-calculator/ 등 정보 페이지로 바꾼다.

2026-12-26: 무인민원발급기·민원24 가이드 정리 — 허브(/minwon24/), 시·군 36곳,
/guides/minwon24-night-guide.html 을 정리하고, 공통 네비·연관 카드·
지역 목록·홈 카드에서 민원24 를 뺀다. 정리된 38개 경로는 apply/check 대상에서 빠진다.
2026-12-26(2차): 설문 패널 가이드(/survey/)도 같은 방식의 경량 리디렉트 스텁으로 바꿔
RETIRED_PATHS·RETIRED_URLS 에 넣고, apply_docs·CHECK_TARGETS·SITEMAP_DEALS_PAGES 에서 뺀다.
2026-12-28: 소프트 404 스텁 39개를 git rm 으로 삭제해 진짜 HTTP 404가 되도록 했다.
check_retired()는 정리한 39개 경로의 파일이 다시 생기지 않는지(저장소 부재) 확인한다.
원문 앵커는 `<!-- BK-MAIN-DEALS-OFF:<key>:<base64> -->` 마커에 넣어 두었다가 `--paid` 에서
원래 문구와 자리 그대로 되돌린다. BK-REL 연관 카드의 deals 카드는 클린 모드에서 다른 무료 카드로
교체하고 `--paid` 에서 deals 카드로 되돌린다.
"""
import base64
import io
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

# 2027-01-01 AdSense 1단계 수술(단일 컨셉 압축). 매니페스트가 active 이면 클린 모드에서
#   - 전역 네비를 manifest.nav_clean 만 노출
#   - 유지 핵심 페이지의 BK-REL 연관 카드를 manifest.rel_override 로 교체
#   - CHECK 의 사이트맵 기대 개수를 manifest.keep_urls 수로
# 승인 후 adsense_phase1_restore.py 로 active 를 끄면 원래 NAV·연관 카드·42 URL 로 돌아간다.
PHASE1_MANIFEST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "adsense_phase1_restore_manifest.json")


def _phase1():
    try:
        with io.open(PHASE1_MANIFEST, encoding="utf-8") as f:
            d = json.load(f)
        return d if d.get("active") else None
    except (OSError, ValueError):
        return None


PHASE1 = _phase1()

BAR_START = "<!-- BK-BAR:START — 공통 슬림 네비 (2안). tools/apply_site_kit.py 로 재적용 -->"
BAR_END = "<!-- BK-BAR:END -->"
REL_START = "<!-- BK-REL:START — 연관 순환 카드 (2안). tools/apply_site_kit.py 로 재적용 -->"
REL_END = "<!-- BK-REL:END -->"
CHIP_START = "<!-- BK-CHIPS:START -->"
CHIP_END = "<!-- BK-CHIPS:END -->"

# 사이트 공통 메뉴: bykosh.com 로고(홈) + 핵심 5개
# 2026-12-12: AdSense '가치가 별로 없는 콘텐츠' 대응 — 메뉴 비중을 정보·가이드 중심으로
# 바꾸고 소개(/about/)를 메뉴에 올렸다. 게임은 가이드 뒤로 내렸다.
# 2026-12-12: 공통 메뉴에서 민원24 제거(홈·메뉴에서만 숨김). 페이지·사이트맵은 유지.
# 2026-12-21: AdSense 클린 모드(P0-5) — 홈·허브로 가는 동선을 살리려고 민원24 메뉴를 복원한다.
# 2026-12-22: AdSense 클린 모드(P1-2) — /deals/ 링크는 클린 모드에서 전역 네비·푸터에서 숨기고 --paid 로만 복원한다.
NAV = {
    "ko": [("생활도구", "/#tools"), ("자취핫딜", "/deals/"), ("가이드", "/guides/"), ("게임", "/#games"), ("소개", "/about/")],
    "en": [("Tools", "/#tools"), ("Deals", "/deals/"), ("Guides", "/guides/"), ("Games", "/#games"), ("About", "/about/")],
    "ja": [("ツール", "/#tools"), ("お買い得", "/deals/"), ("ガイド", "/guides/"), ("ゲーム", "/#games"), ("サイト紹介", "/about/")],
}


def nav_items(lang):
    """클린 모드에서는 전역 네비의 /deals/ 항목을 뺀다(--paid 면 그대로).
    2027-01-01 1단계 수술(active) 중에는 클린 모드 네비를 manifest.nav_clean 으로 좁힌다."""
    if CLEAN and PHASE1 and PHASE1.get("nav_clean") and lang in PHASE1["nav_clean"]:
        return [tuple(x) for x in PHASE1["nav_clean"][lang]]
    return [item for item in NAV[lang] if not (CLEAN and item[1] == "/deals/")]
NAV_ARIA = {"ko": "주요 메뉴", "en": "Main menu", "ja": "メインメニュー"}
BRAND_ARIA = {"ko": "bykosh.com 홈", "en": "bykosh.com home", "ja": "bykosh.com ホーム"}

# 연관 카드 문구: 키 → (태그, 제목, 한 줄 설명, 링크)
CARDS = {
    "calc": ("급여", "알바 급여·주휴수당 계산기", "요일별 교대·결근·3.3%와 4대보험 실수령액까지", "/juhyu-calculator/"),
    "netpay": ("급여 비교", "4대보험 vs 3.3% 실수령액", "같은 월급, 4대보험과 3.3% 한 달 차이와 유리한 조건", "/net-pay-calculator/"),
    "severance": ("퇴직 정산", "퇴직금·미사용 연차수당 계산기", "평균임금·퇴직소득세와 미사용 연차수당 한 화면", "/severance-calculator/"),
    "unemployment": ("퇴직·실업", "실업급여(구직급여) 계산기", "상한·하한과 소정급여일수 120~270일, 총 예상 수급액", "/unemployment-calculator/"),
    "yeartax": ("연말정산", "연말정산 환급금 계산기", "2026년 귀속 예상 환급액·추가 납부와 공제 한도 진단", "/year-end-tax-calculator/"),
    "health": ("퇴직·건강보험", "2027 건강보험료 비교 계산기", "피부양자 탈락 판정·지역가입자·임의계속가입 36개월 손익", "/health-insurance-calculator/"),
    "jeonse": ("전월세 비교", "전세 vs 월세 손익 비교 계산기", "전세대출·월세 세액공제·청년월세·반전세 전환율·전세가율", "/jeonse-wolse-calculator/"),
    "vat": ("부가가치세", "부가가치세 계산기", "2026년 2기 예상 납부세액·간이 vs 일반 유불리·손익분기 매입률", "/vat-calculator/"),
    "parental": ("육아휴직·출산", "육아휴직·출산휴가·부모급여 계산기", "6+6 부모육아휴직제·출산전후휴가 90~120일·부모급여·2027 개편", "/parental-leave-calculator/"),
    "incometax": ("종합소득세", "종합소득세 계산기", "2026년 귀속 단순·기준경비율·장부 3방법 비교·3.3%→2.2% 환급·절세", "/income-tax-calculator/"),
    "homeloan": ("내집마련 대출", "2027 내집마련 대출 계산기", "신생아특례·신혼부부전용·디딤돌·보금자리론·시중은행 한도·금리·스트레스 DSR 3단계", "/home-loan-calculator/"),
    "propertytax": ("부동산 세금", "2027 부동산 세금 계산기", "취득세·양도소득세·증여세 한 화면 — 생애최초·다주택 중과·장기거주 공제", "/property-tax-calculator/"),
    "housing": ("주택청약", "2027 주택청약 계산기", "청약 가점 84점·특별공급 자격·청년주택드림 통장·대출·소득공제", "/housing-subscription-calculator/"),
    "inheritance": ("상속세·유류분", "2027 상속세 · 유류분 계산기", "배우자공제·사전증여 합산·가업·동거주택·세대생략 할증·유류분", "/inheritance-tax-calculator/"),
    "welfarebasic": ("기초생활·긴급복지", "2027 기초생활보장·긴급복지·차상위 계산기", "소득인정액·4대 급여 선정 기준·2027 임차급여·긴급복지 3중 판정", "/welfare-basic-calculator/"),
    "pensionisa": ("연금·ISA 절세", "2027 연금저축·IRP·ISA 절세 계산기", "세액공제·ISA 만기전환·연금수령 한도·연금소득세", "/pension-isa-calculator/"),
    "nzwh": ("뉴질랜드 워홀", "2027 뉴질랜드 워홀 정착·실수령 계산기", "초기 정착 예산 12항목·잔고 생존 주수·PAYE 주급 실수령", "/nz-wh-calculator/"),
    "changes2027": ("2027 총정리", "2027년 달라지는 내 돈·세금·복지 총정리", "39개 변화 카드·상태 배지·내 조건 필터·체크리스트", "/2027-changes/"),
    "healthdep": ("피부양자 자격·탈락", "2027 건강보험 피부양자 자격·탈락 계산기", "합산소득 2,000만·사업소득 500만·재산 5.4억/9억 판정과 탈락 시 지역가입자 보험료", "/health-dependent-calculator/"),
    "youth": ("청년 지원금", "2027 청년 지원금·월세·교통패스·적금 계산기", "K-패스·청년월세·청년미래적금·구직촉진수당 자격 판정과 연간 예상 혜택", "/youth-benefit-calculator/"),
    "cardded": ("카드 소득공제", "2027 연말정산 신용카드·현금영수증 소득공제 계산기", "총급여 25% 문턱·신용 15%·체크·현금 30%·전통시장·대중교통 40%·한도 300만/250만·절세액", "/card-deduction-calculator/"),
    "cartax": ("자동차세·연납", "2027 자동차세 연납·차령경감 계산기", "배기량 cc당 세액·차령 경감 50%·전기차 정액 13만·1월 연납 4.58% 비교", "/car-tax-calculator/"),
    "acqtax": ("취득세·중개보수", "2027 취득세·생애최초·출산감면 & 중개보수 계산기", "6억 이하 1%·9억 초과 3%·중과 8%·12%·생애최초 200만·300만·출산 500만·오피스텔 4.6%·중개보수 0.4~0.7%", "/acquisition-tax-calculator/"),
    "savings": ("예·적금 이자", "2027 예·적금 이자·만기 수령액 & 비과세·세금우대 비교 계산기", "일반과세 15.4%·세금우대 1.4%·5.9%·9.5%·비과세 0%·ISA 9.9%·단리·월복리·목표 역산", "/savings-interest-calculator/"),
    "roi": ("생활도구", "라이프 ROI 계산기", "실질 시급·자취 정산·시간과 돈 비교", "/life-roi/"),
    "refund": ("세금 환급", "월세·3.3% 환급 계산기", "월세 세액공제 17%와 5월 종소세 환급", "/refund-calculator/"),
    "deals": ("자취 살림", "자취방 살림·겨울나기 20종", "첫 달 예산표와 겨울 전기요금 예시까지", "/deals/"),
    "ai-office": ("AI 오피스", "AI 오피스 구축 키트", "10쪽 무료 미리보기 · AI 비서 3명 팀 만드는 75쪽", "/ai-office/"),
    "welfare": ("복지", "사회복지 프로포절·예산 통합관리 팩", "14규칙 자동 검증 · Deluxe 6종 29,900원", "/welfare/"),
    "welfarecalc": ("복지 예산", "복지 보조금 비목·단가 검증 계산기", "프로포절 예산 5개 비목 비율·단가 상한 1분 점검", "/welfare-calculator/"),
    "sheet": ("유료 템플릿", "2027 급여·주휴수당 정산 시트", "6,900원 · 결근·교대·야간까지 한 파일로 한 달 정산", "https://www.latpeed.com/products/mdcw2"),
    "guides": ("가이드", "bykosh 가이드 모음", "주휴수당 조건·밤길 공략·무인도 생존", "/guides/"),
    "juhyu-guide": ("가이드", "2026 주휴수당 조건 정리", "주 15시간·개근 조건과 계산 예시", "/guides/juhyu-guide.html"),
    "night": ("게임", "밤길 10km 생존 워킹", "좌우 탭으로 걸어서 살아남는 횡스크롤 게임", "/night/"),
    "cvs": ("게임", "편의점 마감 60초", "손님을 넘겨 60초 마감을 버티는 타임어택", "/cvs/"),
    "island": ("게임", "무인도 생존 시뮬레이터", "무인도에서 버티는 선택형 생존 게임", "/island/"),
    "terrasim": ("게임", "TerraSim 행성 시뮬레이터", "10턴 동안 행성 문명을 키우는 게임", "/terrasim/"),
    "2126": ("게임", "2126 인생 시뮬레이터", "2026년에 태어난 사람의 100년", "/2126/"),
    "survive": ("게임", "Survive 12 Seconds", "12초를 버티는 원터치 생존 실험", "/lab/survive-12s/"),
}
CARDS_EN = {
    "calc": ("Pay", "Shift pay & weekly-holiday calculator", "Weekday shifts, absences, 3.3% vs four insurances", "/juhyu-calculator/"),
    "roi": ("Tools", "Life ROI calculator", "Real hourly wage, flat costs and time vs money", "/life-roi/"),
    "refund": ("Refunds", "Rent tax credit & 3.3% refund", "Rent credit 17% and May income tax refund", "/refund-calculator/"),
    "deals": ("Living", "20 winter picks for a first flat", "First-month budget and power-bill examples", "/deals/"),
    "ai-office": ("AI office", "AI office build kit", "Free 10-page preview · 75-page guide to a 3-assistant team", "/ai-office/"),
    "sheet": ("Template", "2027 shift pay & holiday sheet", "6,900 KRW · shifts, absences and night pay in one file", "https://www.latpeed.com/products/mdcw2"),
    "guides": ("Guides", "bykosh guide collection", "Weekly holiday pay, night walk and island survival", "/guides/"),
    "pay": ("Pay", "2027 pay calculator", "Take-home pay for a working-holiday job", "pay/"),
    "night": ("Game", "Night Walk 10km", "Tap left and right to walk out of the night", "/night/"),
    "cvs": ("Game", "Convenience Store 60s", "Clear a 60-second closing shift", "/cvs/"),
    "terrasim": ("Game", "TerraSim planet simulator", "Grow a planet through ten turns", "/terrasim/"),
}
CARDS_JA = {
    "calc": ("給与", "アルバイト給与・週休手当計算機", "曜日別シフト・欠勤・3.3%と4大保険の手取りまで", "/juhyu-calculator/"),
    "roi": ("ツール", "ライフROI計算機", "実質時給・一人暮らし精算・時間とお金の比較", "/life-roi/"),
    "refund": ("税金還付", "家賃・3.3%還付計算機", "家賃税額控除17%と5月の所得税還付", "/refund-calculator/"),
    "deals": ("暮らし", "一人暮らし冬の必需品20選", "初月予算表と電気代の例まで", "/deals/"),
    "ai-office": ("AIオフィス", "AIオフィス構築キット", "10ページ無料プレビュー・AI秘書3人チームの75ページ", "/ai-office/"),
    "sheet": ("有料テンプレート", "2027年 給与・週休手当シート", "6,900ウォン・欠勤・交代・夜勤まで1ファイルで月次精算", "https://www.latpeed.com/products/mdcw2"),
    "guides": ("ガイド", "bykosh ガイド集", "週休手当の条件・夜道攻略・無人島サバイバル", "/guides/"),
    "pay": ("給与", "2027年 給与計算", "ワーホリ給与の手取り計算", "pay/"),
}
# 실상품(래피드) 카드 — 외부 결제 링크. target·sponsored rel 을 붙이고 utm_medium 은 페이지별로 받는다.
SPONSORED = {"sheet"}
# 2026-12-21 AdSense 클린 모드(P0-2) — 심사 중에는 연관 카드의 유료 결제 카드(sheet·래피드 mdcw2)를
# 무료 동선(가이드·ROI·주휴 가이드)으로 바꾼다. 승인 후 유료 카드를 되살리려면 `--paid` 로 돌린다.
CLEAN = "--paid" not in sys.argv
GO = {"sheet": {"ko": "시트 보기 →", "en": "See the sheet →", "ja": "シートを見る →"}}
UTM_SOURCE = "bykosh"
# 유료 카드 상품 코드 — 연관 카드 링크에도 utm_content 로 붙여 CTA(result·bottom)와 상품을 맞춘다.
# 2026-12-21: rel() 이 ?utm_source=...&utm_medium=... 를 통째로 다시 쓰면서
#   /net-pay-calculator/ 연관 카드의 utm_content=mdcw2 가 지워지던 문제를 고치고,
#   기존 링크에 있던 UTM 파라미터(utm_content 등)를 보존한 채 빠진 것만 채운다.
UTM_CONTENT = {"sheet": "mdcw2"}


def sponsored_url(href, medium, key):
    """유료 카드 주소에 utm_source·utm_medium·utm_content 를 채운다.

    href 에 이미 들어 있는 쿼리(기존 utm_content·utm_campaign 등)는 그대로 둔다.
    utm_source·utm_medium 은 페이지 기준값으로 맞추고, utm_content 는 없을 때만 UTM_CONTENT 값으로 채운다.
    """
    base, sep, query = href.partition("?")
    params = [p for p in query.split("&") if p] if sep else []

    def put(k, v, force):
        for i, p in enumerate(params):
            if p.split("=", 1)[0] == k:
                if force:
                    params[i] = f"{k}={v}"
                return
        params.append(f"{k}={v}")

    put("utm_source", UTM_SOURCE, True)
    put("utm_medium", medium, True)
    if key in UTM_CONTENT:
        put("utm_content", UTM_CONTENT[key], False)
    return base + "?" + "&".join(params)

# 2026-12-26: 무인민원발급기·민원24 가이드 정리 — 시·군 36곳(충남 15 · 경기 21)은
# 모두 경량 리디렉트 스텁이 됐고, 허브(/minwon24/)·야간 가이드와 함께 아래 경로로 관리한다.
MINWON_CITY_SLUGS = [
    "asan", "cheonan", "seosan", "dangjin", "gongju", "boryeong", "nonsan", "hongseong",
    "yesan", "gyeryong", "buyeo", "taean", "geumsan", "seocheon", "cheongyang",
    "pyeongtaek", "anseong", "osan", "hwaseong", "suwon", "yongin", "siheung", "gimpo",
    "bucheon", "anyang", "seongnam", "paju", "uijeongbu", "gwangmyeong", "gunpo",
    "uiwang", "hanam", "gwacheon", "guri", "namyangju", "yangju",
]
RETIRED_PATHS = ["minwon24/index.html", "guides/minwon24-night-guide.html", "survey/index.html"] + [f"{s}/index.html" for s in MINWON_CITY_SLUGS]
RETIRED_URLS = ["/minwon24/", "/guides/minwon24-night-guide.html", "/survey/"] + [f"/{s}/" for s in MINWON_CITY_SLUGS]


def bar(lang="ko", current=None, game=False, extra="", stack=False):
    links = []
    for label, href in nav_items(lang):
        cur = ' aria-current="page"' if current and current == label else ""
        links.append(f'      <a href="{href}"{cur}>{label}</a>')
    cls = "bk-bar"
    if game:
        cls += " bk-bar--game"
    if stack:
        cls += " bk-bar--stack"
    out = [
        BAR_START,
        f'<header class="{cls}">',
        '  <div class="bk-bar-in">',
        f'    <a class="bk-brand" href="/" aria-label="{BRAND_ARIA[lang]}"><span class="bk-brand-k" aria-hidden="true">K</span><span class="bk-brand-t">bykosh<span class="bk-brand-tld">.com</span></span></a>',
    ]
    if extra:
        out.append(f'    <div class="bk-bar-extra">{extra}</div>')
    out += [
        f'    <nav class="bk-menu" aria-label="{NAV_ARIA[lang]}">',
        *links,
        '    </nav>',
        '  </div>',
        '</header>',
        BAR_END,
    ]
    return "\n".join(out)


def chips(lang="ko", dark=True):
    links = "\n".join(f'    <li><a class="bk-chip" href="{href}">{label}</a></li>' for label, href in nav_items(lang))
    cls = "bk-chips bk-chips--dark" if dark else "bk-chips"
    return "\n".join([CHIP_START, f'<nav aria-label="{NAV_ARIA[lang]}">', f'  <ul class="{cls}">', links, '  </ul>', '</nav>', CHIP_END])


def rel(keys, lang="ko", dark=False, heading=None, medium="rel", on_dark=False):
    """연관 순환 카드. keys 순서대로 카드를 깔고, 유료 카드(sheet)는 sponsored 외부 링크로 낸다.

    medium 은 유료 카드의 utm_medium — 페이지별 전환을 구분하려고 넘긴다(기본 rel).
    카드가 4장이면 .bk-rel-grid--four 로 2×2(좁은 화면 1열)로 깔린다.
    """
    table = CARDS_EN if lang == "en" else CARDS_JA if lang == "ja" else CARDS
    head = heading or ("Keep exploring" if lang == "en" else "続けて見る" if lang == "ja" else "이어서 보기")
    go = "Open →" if lang == "en" else "開く →" if lang == "ja" else "열어보기 →"
    cls = " bk-rel--dark" if dark else (" bk-rel--darkpage" if on_dark else "")
    grid = ("bk-rel-grid bk-rel-grid--five" if len(keys) >= 5 else
            "bk-rel-grid bk-rel-grid--four" if len(keys) == 4 else "bk-rel-grid")
    out = [REL_START, f'<aside class="bk-rel{cls}" aria-label="{head}">',
           f'  <h2 class="bk-rel-h">{head}</h2>', f'  <div class="{grid}">']
    for key in keys:
        tag, title, sub, href = table[key]
        go_label = GO.get(key, {}).get(lang, go)
        if key in SPONSORED:
            href = sponsored_url(href, medium, key).replace("&", "&amp;")
            attrs = ' target="_blank" rel="noopener noreferrer sponsored"'
            card_cls = "bk-rel-card bk-rel-card--buy"
        else:
            attrs = ""
            card_cls = "bk-rel-card"
        out += [f'    <a class="{card_cls}" href="{href}"{attrs}>',
                f'      <span class="bk-rel-tag">{tag}</span>',
                f'      <b>{title}</b>',
                f'      <span class="bk-rel-sub">{sub}</span>',
                f'      <span class="bk-rel-go">{go_label}</span>',
                '    </a>']
    out += ['  </div>', '</aside>', REL_END]
    return "\n".join(out)


def css_link(depth=0):
    return f'<link rel="stylesheet" href="{"../" * depth}assets/site-kit.css">'


def read(rel_path):
    return io.open(os.path.join(ROOT, rel_path), encoding="utf-8").read()


def write(rel_path, text):
    io.open(os.path.join(ROOT, rel_path), "w", encoding="utf-8").write(text)


def ensure_css(html, path=""):
    """site-kit.css 링크를 페이지 깊이에 맞는 상대 경로로 보장한다."""
    depth = path.count("/")
    want = css_link(depth)
    if "assets/site-kit.css" in html:
        return re.sub(r'href="[^"]*assets/site-kit\.css"', f'href="{"../" * depth}assets/site-kit.css"', html)
    if "</head>" not in html:
        raise SystemExit("</head> 없음")
    return html.replace("</head>", want + "\n</head>", 1)


def put_before(html, anchor, block, count=1):
    """anchor 줄 앞에 block 을 넣는다. anchor 의 들여쓰기는 그대로 남긴다."""
    if html.count(anchor) < 1:
        raise SystemExit(f"앵커 없음: {anchor[:70]}")
    idx = html.index(anchor)
    line_start = html.rfind("\n", 0, idx) + 1
    indent = html[line_start:idx]
    if indent.strip():
        indent = ""
    return html[:line_start] + block + "\n" + indent + html[idx:]


def replace_once(html, pattern, new, flags=re.S):
    m = re.search(pattern, html, flags)
    if not m:
        raise SystemExit(f"패턴 없음: {pattern[:70]}")
    return html[:m.start()] + new + html[m.end():]


def apply_bar(html, pattern, new):
    """공통 슬림 네비를 심는다. 이미 있으면 같은 자리에서 새 마크업으로 갈아 끼운다."""
    if BAR_START in html:
        a = html.index(BAR_START)
        b = html.index(BAR_END, a) + len(BAR_END)
        return html[:a] + new + html[b:]
    return replace_once(html, pattern, new)


def refresh_bar(html, new):
    """본문에 이미 심은 슬림 바(게임 페이지)도 새 마크업으로 맞춘다."""
    if BAR_START not in html:
        return html
    a = html.index(BAR_START)
    b = html.index(BAR_END, a) + len(BAR_END)
    return html[:a] + new + html[b:]


def remove_block(html, start, end):
    if start not in html:
        return html
    a = html.index(start)
    b = html.index(end, a) + len(end)
    line_start = html.rfind("\n", 0, a) + 1
    return html[:line_start] + html[b:].lstrip("\n")


def place_rel(html, block, anchor=None):
    """연관 카드(+지역 목록)를 본문 끝에 다시 놓는다. 이미 있으면 옮긴다."""
    html = remove_block(html, REL_START, REL_END)
    html = remove_block(html, "<!-- BK-CITIES:START", "<!-- BK-CITIES:END -->")
    if anchor:
        target = anchor
    else:
        main_at = html.find("</main>")
        foot_at = html.find("<footer")
        # 푸터가 </main> 안쪽이면 푸터 앞, 바깥이면 </main> 앞(= 본문 끝)에 둔다
        if main_at < 0:
            target = "<footer"
        elif foot_at < 0 or main_at < foot_at:
            target = "</main>"
        else:
            target = "<footer"
    return put_before(html, target, block)


changed = []


# 2026-12-22 P1-2: 전역 푸터의 /deals/ 링크를 클린 모드에서 표식(주석)으로 바꿔 숨기고,
# --paid 로 돌리면 원래 자리와 문구 그대로 복원한다.
FOOT_DEALS_INLINE_RE = re.compile(r'[ \t]*·[ \t]*<a\b[^>]*href="/deals/"[^>]*>(.*?)</a>', re.S)
FOOT_DEALS_LINE_RE = re.compile(r'^([ \t]*)<a\b[^>]*href="/deals/"[^>]*>(.*?)</a>[ \t]*$', re.M)
FOOT_DEALS_ANY_RE = re.compile(r'<a\b[^>]*href="/deals/"[^>]*>(.*?)</a>', re.S)
FOOT_OFF_INLINE_RE = re.compile(r'<!-- BK-FOOT-DEALS-OFF:inline:(.*?) -->', re.S)
FOOT_OFF_LINE_RE = re.compile(r'^([ \t]*)<!-- BK-FOOT-DEALS-OFF:line:(.*?) -->[ \t]*$', re.M)


def apply_footer_deals(html):
    """전역 푸터의 /deals/ 링크를 클린 모드에서 숨기고 --paid 에서 복원한다."""
    def one(m):
        block = m.group(0)
        if CLEAN:
            block = FOOT_DEALS_INLINE_RE.sub(
                lambda mm: f'<!-- BK-FOOT-DEALS-OFF:inline:{mm.group(1)} -->', block)
            block = FOOT_DEALS_LINE_RE.sub(
                lambda mm: f'{mm.group(1)}<!-- BK-FOOT-DEALS-OFF:line:{mm.group(2)} -->', block)
            block = FOOT_DEALS_ANY_RE.sub(
                lambda mm: f'<!-- BK-FOOT-DEALS-OFF:inline:{mm.group(1)} -->', block)
        else:
            block = FOOT_OFF_INLINE_RE.sub(
                lambda mm: f' · <a href="/deals/">{mm.group(1)}</a>', block)
            block = FOOT_OFF_LINE_RE.sub(
                lambda mm: f'{mm.group(1)}<a href="/deals/">{mm.group(2)}</a>', block)
        return block
    return re.sub(r'<footer\b[^>]*>.*?</footer>', one, html, flags=re.S)


# 2026-12-22 P1-2 후속: 본문 <main> 의 /deals/ 앵커 링크를 클린 모드에서 숨기거나 정보 페이지로
# 교체한다. (key, 원문 앵커, 클린 모드 대체 앵커 또는 None) — 원문은 마커에 base64 로 보관했다가
# --paid 에서 같은 자리·같은 문구로 되돌린다.
def _block(*lines):
    return "\n".join(lines)


MAIN_DEALS_OFF = {
    "index.html": [
        ("home-quick",
         _block('<a class="q" href="/deals/">',
                '        <span class="qi qi-deal" aria-hidden="true">%</span>',
                '        <span class="qt">자취 핫딜 20종</span>',
                '        <span class="qs">매일 12시 갱신</span>',
                '      </a>'),
         _block('      <a class="q" href="/health-insurance-calculator/">',
                '        <span class="qi qi-deal" aria-hidden="true">건</span>',
                '        <span class="qt">건강보험료 비교</span>',
                '        <span class="qs">피부양자·지역·임의계속</span>',
                '      </a>')),
        ("home-gmore",
         '<a class="gmore" href="/deals/">20종 가격과 예산표 보기 →</a>',
         '          <a class="gmore" href="/guides/">생활 가이드 모음 보기 →</a>'),
        # 2026-12-26: 무인민원발급기 카드가 정리돼 클린 모드에서는 자리만 비운다(--paid 에서 자취 핫딜 카드 복원).
        ("home-card",
         _block('<a class="c" href="/deals/" data-cat="tool">',
                '        <span class="c-top"><span class="cicon ic-tool ic-small" aria-hidden="true">20</span></span>',
                '        <span class="ctitle">자취 살림 핫딜 20종</span>',
                '        <span class="cdesc">화장지·즉석밥·겨울템을 쿠팡 판매가로</span>',
                '        <span class="ctag">매일 갱신</span>',
                '      </a>'),
         None),
    ],
    "life-roi/index.html": [
        ("life-roi-tool",
         _block('<a class="tool-card" href="/deals/">',
                '        <span class="kind">자취 살림</span>',
                '        <strong>자취방 살림·겨울나기 20종</strong>',
                '        <span>롤화장지·세제·즉석밥부터 전기요금 계산 예시까지, 첫 달 예산표로 정리했습니다.</span>',
                '        <span class="go">목록 보기 →</span>',
                '      </a>'),
         _block('      <a class="tool-card" href="/health-insurance-calculator/">',
                '        <span class="kind">건강보험</span>',
                '        <strong>2027 건강보험료 비교 계산기</strong>',
                '        <span>피부양자 자격 기준·지역가입자·임의계속가입 36개월 손익을 비교합니다.</span>',
                '        <span class="go">계산하기 →</span>',
                '      </a>')),
    ],
    "guides/index.html": [
        ("guides-li",
         '<li><a href="/deals/">자취방 살림·겨울나기 특가 <span>보기 →</span></a></li>',
         '    <li><a href="/health-insurance-calculator/">2027 건강보험료 비교 계산기 — 피부양자 자격·지역가입자·임의계속가입 <span>계산하기 →</span></a></li>'),
    ],
    # 사이트맵 밖 noindex 페이지(게임 4종) — 심사 동선 밖이지만 남은 /deals/ 링크도 함께 숨긴다.
    "2126/index.html": [
        ("2126-end-deals",
         _block('<a class="end-deals" href="/deals/">',
                '          <span class="ed-k" data-k="dealsKick"></span>',
                '          <span class="ed-t" data-k="dealsCta"></span>',
                '          <span class="ed-s" data-k="dealsSub"></span>',
                '        </a>'),
         None),
    ],
    "cvs/index.html": [
        ("cvs-result-deals",
         _block('<a class="r-deals" href="/deals/">',
                '        <span class="r-deals-ico" aria-hidden="true">🛒</span>',
                '        <span class="r-deals-title">자취방 꿀템 20종 보기 <span aria-hidden="true">→</span></span>',
                '        <span class="r-deals-sub">겨울 살림·대용량 간식 · 쿠팡 파트너스 링크</span>',
                '      </a>'),
         None),
    ],
    "korea-life/index.html": [
        ("korea-life-report-deals",
         _block('<a class="report-deals" href="/deals/">',
                '      <span class="rd-k">생활 살림</span>',
                '      <span class="rd-t">자취방 겨울 살림·간식 20종 보기 <span class="arrow" aria-hidden="true">→</span></span>',
                '      <span class="rd-s">쿠팡 판매가로 100g·1개당 단가까지 정리한 목록 · 쿠팡 파트너스 링크</span>',
                '    </a>'),
         None),
    ],
    "night/index.html": [
        ("night-deals-cta",
         _block('<a class="deals-cta" href="/deals/">',
                '      <span class="deals-cta-ico" aria-hidden="true">🛒</span>',
                '      <span class="deals-cta-body">',
                '        <span class="deals-cta-title">오늘의 자취방 꿀템 20종 보기</span>',
                '        <span class="deals-cta-sub">겨울 살림부터 대용량 간식까지 · 쿠팡 파트너스 링크</span>',
                '      </span>',
                '      <span class="deals-cta-arrow" aria-hidden="true">→</span>',
                '    </a>'),
         None),
    ],
}

# 2026-12-27 Tier 1 추가(안티그래비티 전수 점검 #8116220524): 홈 #shop '디지털 템플릿' 카드의
# 외부 유료 결제 링크 3건(래피드 mdcw2·RUHMH, 크몽 905795) — AdSense 심사 중에는 링크를 숨기고
# (비링크 카드로 바꾸거나 문단을 숨김) --paid 에서 원문 앵커 그대로 복원한다.
MAIN_PAID_OFF = {
    "index.html": [
        ("shop-sheet",
         _block('<a class="prod" href="https://www.latpeed.com/products/mdcw2?utm_source=bykosh&amp;utm_medium=hub-shop&amp;utm_content=mdcw2" target="_blank" rel="noopener noreferrer sponsored" data-cta-pos="shop" aria-label="래피드에서 알바 급여·주휴수당 자동 계산 시트 6,900원에 구매">',
                '          <span class="prod-badge">시트</span>',
                '          <span class="prod-main">',
                '            <strong>알바 급여·주휴수당 자동 계산 시트</strong>',
                '            <small>엑셀 3장 + 사용가이드 PDF 13쪽 · 2027 최저임금 반영 · bykosh</small>',
                '          </span>',
                '          <span class="prod-price"><small>래피드에서</small><b>6,900원</b><em>구매 ↗</em></span>',
                '        </a>'),
         _block('        <div class="prod">',
                '          <span class="prod-badge">시트</span>',
                '          <span class="prod-main">',
                '            <strong>알바 급여·주휴수당 자동 계산 시트</strong>',
                '            <small>엑셀 3장 + 사용가이드 PDF 13쪽 · 2027 최저임금 반영 · bykosh</small>',
                '          </span>',
                '          <span class="prod-price"><small>래피드에서</small><b>6,900원</b></span>',
                '        </div>')),
        ("shop-nzwh",
         '<a class="prod-price" href="https://www.latpeed.com/products/RUHMH?utm_source=bykosh&amp;utm_medium=hub-shop&amp;utm_content=RUHMH" target="_blank" rel="noopener noreferrer sponsored" data-cta-pos="shop" aria-label="래피드에서 2027 뉴질랜드 워홀 노션 템플릿 9,900원에 구매"><small>래피드에서</small><b>9,900원</b><em>구매 ↗</em></a>',
         '          <span class="prod-price"><small>래피드에서</small><b>9,900원</b></span>'),
        ("shop-kmong",
         '<p class="shop-extra">노션을 처음 세팅하거나 내 업무보드로 바꾸고 싶다면 <a href="https://kmong.com/gig/905795?utm_source=bykosh&amp;utm_medium=hub&amp;utm_content=kmong_905795" target="_blank" rel="noopener noreferrer sponsored" data-cta-pos="inline">크몽 노션 세팅 대행 — STANDARD 15,000원~ (DELUXE 26,000원 · PREMIUM 49,000원) ↗</a><span class="fee-note"> · 결제 시 수수료 4.5%(VAT 포함) 별도(15,675원~) · 첫 화면 기본 선택은 DELUXE 26,000원</span></p>',
         None),
    ],
}
MAIN_PAID_ANCHOR_RE = re.compile(r'<a\b[^>]*\bhref=["\'](?:https?://(?:www\.)?(?:latpeed\.com|kmong\.com)/)[^"\']*["\']', re.I)

# 사이트맵 67 URL 중 본문 /deals/ 링크가 있던 11쪽 — 클린 0건·--paid 복원 확인용
SITEMAP_DEALS_PAGES = [
    "index.html", "life-roi/index.html", "ai-office/index.html",
    "en/korea-wh/index.html", "en/korea-wh/pay/index.html",
    "ja/korea-wh/index.html", "ja/korea-wh/pay/index.html",
    "welfare/index.html", "guides/index.html",
]
MAIN_DEALS_ANCHOR_RE = re.compile(r'<a\b[^>]*\bhref=["\'][^"\']*/deals/[^"\']*["\']', re.I)


def main_deals_marker(key, orig):
    b64 = base64.b64encode(orig.encode("utf-8")).decode("ascii")
    return f"<!-- BK-MAIN-DEALS-OFF:{key}:{b64} -->"


def apply_main_deals(path, html):
    """본문의 /deals/ 앵커를 클린 모드에서 숨김/교체하고 --paid 에서 원문 그대로 되돌린다."""
    for key, orig, repl in MAIN_DEALS_OFF.get(path, []):
        marker = main_deals_marker(key, orig)
        if CLEAN:
            if orig in html:
                block = marker + ("\n" + repl if repl else "")
                html = html.replace(orig, block, 1)
            elif marker not in html:
                raise SystemExit(f"본문 /deals/ 링크 원문 없음: {path} ({key})")
        else:
            clean_block = marker + ("\n" + repl if repl else "")
            if clean_block in html:
                html = html.replace(clean_block, orig, 1)
            elif orig not in html:
                raise SystemExit(f"--paid 복원 표식 없음: {path} ({key})")
    return html


def main_paid_marker(key, orig):
    b64 = base64.b64encode(orig.encode("utf-8")).decode("ascii")
    return f"<!-- BK-MAIN-PAID-OFF:{key}:{b64} -->"


def apply_main_paid(path, html):
    """홈 #shop 외부 유료 링크를 클린 모드에서 비링크/숨김으로 바꾸고 --paid 에서 원문 그대로 되돌린다."""
    for key, orig, repl in MAIN_PAID_OFF.get(path, []):
        marker = main_paid_marker(key, orig)
        if CLEAN:
            if orig in html:
                html = html.replace(orig, marker + ("\n" + repl if repl else ""), 1)
            elif marker not in html:
                raise SystemExit(f"본문 유료 링크 원문 없음: {path} ({key})")
        else:
            clean_block = marker + ("\n" + repl if repl else "")
            if clean_block in html:
                html = html.replace(clean_block, orig, 1)
            elif orig not in html:
                raise SystemExit(f"--paid 복원 표식 없음: {path} ({key})")
    return html


def sitemap_html_paths():
    """sitemap.xml 의 <loc> → 저장소 상대 HTML 경로."""
    out = []
    for u in re.findall(r"<loc>\s*(.*?)\s*</loc>", read("sitemap.xml"), re.S):
        if not u.startswith("https://bykosh.com/"):
            continue
        p = u[len("https://bykosh.com/"):].split("#")[0].split("?")[0]
        f = "index.html" if p == "" else (p + "index.html" if p.endswith("/") else p)
        out.append((u, f))
    return out


def check_main_deals():
    """클린 모드: 사이트맵 42 URL(과 공개 HTML 전체)의 <a href=.../deals/...> 0건을 검증한다.

    --paid: 본문 마커가 모두 풀렸는지, 사이트맵 11쪽에 /deals/ 링크가 되살아났는지 확인한다.
    """
    bad = []
    sm = sitemap_html_paths()
    expected = len(PHASE1["keep_urls"]) if PHASE1 else 42
    if len(sm) != expected:
        bad.append(f"sitemap URL {len(sm)}개 ({expected} 기대)")
    if CLEAN:
        for u, f in sm:
            if not os.path.exists(os.path.join(ROOT, f)):
                bad.append(f"사이트맵 파일 없음: {u}")
                continue
            html = re.sub(r"<!--.*?-->", "", read(f), flags=re.S)
            if MAIN_DEALS_ANCHOR_RE.search(html):
                bad.append(f"{f}: 클린 모드인데 사이트맵 본문 /deals/ 링크 남음 ({u})")
        for path in site_html_files():
            if path == "deals/index.html":
                continue
            html = re.sub(r"<!--.*?-->", "", read(path), flags=re.S)
            if MAIN_DEALS_ANCHOR_RE.search(html):
                bad.append(f"{path}: 클린 모드인데 본문 /deals/ 앵커 링크 남음")
        for path, items in MAIN_DEALS_OFF.items():
            html = read(path)
            for key, orig, _repl in items:
                if main_deals_marker(key, orig) not in html:
                    bad.append(f"{path}: {key} 클린 마커 없음")
                if orig in html:
                    bad.append(f"{path}: {key} 원문 /deals/ 링크 그대로 남음")
        for path in SITEMAP_DEALS_PAGES:
            html = read(path)
            if MAIN_DEALS_ANCHOR_RE.search(re.sub(r"<!--.*?-->", "", html, flags=re.S)):
                bad.append(f"{path}: 클린 모드인데 사이트맵 본문 /deals/ 링크 남음")
    else:
        for path in site_html_files():
            if "BK-MAIN-DEALS-OFF" in read(path):
                bad.append(f"{path}: --paid 인데 BK-MAIN-DEALS-OFF 표식이 남음")
        for path, items in MAIN_DEALS_OFF.items():
            html = read(path)
            for key, orig, _repl in items:
                if orig not in html:
                    bad.append(f"{path}: --paid 인데 {key} 원문 /deals/ 링크 없음")
        for path in SITEMAP_DEALS_PAGES:
            html = re.sub(r"<!--.*?-->", "", read(path), flags=re.S)
            if not MAIN_DEALS_ANCHOR_RE.search(html):
                bad.append(f"{path}: --paid 인데 본문 /deals/ 링크 없음")
    return bad


def check_main_paid():
    """클린 모드: 홈 #shop 외부 유료 결제 링크(latpeed·kmong) 0건 + 클린 마커 확인.

    --paid: 마커가 풀리고 원문 링크가 되살아났는지 확인한다.
    """
    bad = []
    html = read("index.html")
    stripped = re.sub(r"<!--.*?-->", "", html, flags=re.S)
    for key, orig, _repl in MAIN_PAID_OFF.get("index.html", []):
        marker = main_paid_marker(key, orig)
        if CLEAN:
            if marker not in html:
                bad.append(f"index.html: {key} 클린 마커 없음")
            if orig in html:
                bad.append(f"index.html: {key} 외부 유료 링크 원문 남음")
        else:
            if marker in html:
                bad.append(f"index.html: --paid 인데 {key} 클린 마커 남음")
            if orig not in html:
                bad.append(f"index.html: --paid 인데 {key} 원문 링크 없음")
    if CLEAN and MAIN_PAID_ANCHOR_RE.search(stripped):
        bad.append("index.html: 클린 모드인데 홈 외부 유료 결제 링크(latpeed·kmong) 남음")
    if not CLEAN and not MAIN_PAID_ANCHOR_RE.search(stripped):
        bad.append("index.html: --paid 인데 홈 외부 유료 결제 링크 없음")
    return bad


def commit(path, html):
    write(path, apply_main_paid(path, apply_main_deals(path, apply_footer_deals(html))))
    changed.append(path)


def apply_phase1_rel():
    """1단계 수술(active·클린): 유지 핵심 페이지의 연관 카드를 핵심 9페이지 안에서만 돌게 바꾼다."""
    if not (CLEAN and PHASE1):
        return
    for path, keys in (PHASE1.get("rel_override") or {}).items():
        html = read(path)
        html = place_rel(html, rel(keys, medium="phase1"))
        write(path, html)


def check_phase1():
    """1단계 수술(active·클린): 유지 페이지 연관 카드가 핵심 URL 밖으로 링크하지 않는지 확인."""
    if not (CLEAN and PHASE1):
        return []
    bad = []
    keep = set(PHASE1["keep_urls"])
    for path, _keys in (PHASE1.get("rel_override") or {}).items():
        block = rel_block(read(path))
        if not block:
            bad.append(f"{path}: phase1 연관 카드 없음")
            continue
        for href in re.findall(r'href="([^"]+)"', block):
            if href not in keep:
                bad.append(f"{path}: 연관 카드가 단일 컨셉 밖 링크 ({href})")
    return bad


def apply_ai_office():
    """AI 오피스 구축 키트 랜딩(/ai-office/): 공통 슬림 네비 + 연관 카드."""
    path = "ai-office/index.html"
    html = ensure_css(read(path), path)
    html = remove_marked(html)
    html = put_before(html, '<div class="page">', bar("ko"))
    html = place_rel(html, rel(["calc", "roi", "guides" if CLEAN else "deals"]))
    commit(path, html)


def apply_welfare():
    """사회복지 프로포절 팩 랜딩(/welfare/): 공통 슬림 네비 + 연관 카드."""
    path = "welfare/index.html"
    html = ensure_css(read(path), path)
    html = remove_marked(html)
    html = put_before(html, '<div class="page">', bar("ko"))
    html = place_rel(html, rel(["welfarebasic", "ai-office", "calc", "guides" if CLEAN else "deals"]))
    commit(path, html)


def apply_welfare_calculator():
    """사회복지 보조금 5단 비목·단가 검증 계산기(/welfare-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-21 신설 — 코랩 완제품. 2026-12-21: 독자층과 무관한 알바 급여 시트(mdcw2) 카드는 걷어내고
    프로포절 팩(/welfare/)·실수령액 계산기·주휴수당 계산기 무료 동선 3장만 둔다.
    2026-12-21: 코비 P2 제안 — 연말정산 계산기(/year-end-tax-calculator/) 무료 동선 1장 추가.
    2026-12-22: 전세 vs 월세 손익 비교 계산기(/jeonse-wolse-calculator/) 카드 추가(6장).
    """
    path = "welfare-calculator/index.html"
    html = ensure_css(read(path), path)
    html = apply_bar(html, r'<header class="top">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["welfarebasic", "welfare", "netpay", "health", "jeonse", "parental", "calc", "yeartax"], medium="welfare_calc"))
    commit(path, html)


def apply_severance_calculator():
    """퇴직금·미사용 연차수당 계산기(/severance-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-21 신설 — 연관 카드 4장은 /net-pay-calculator/, /juhyu-calculator/, /refund-calculator/, 래피드 mdcw2.
    2026-12-21 클린 모드(P0-2): 마지막 유료 시트 카드를 무료 가이드로 교체(--paid 로 복원).
    2026-12-22: 퇴직 후 건강보험료 계산기(/health-insurance-calculator/) 카드를 2번째로 연결.
    2026-12-27: 클린 모드 — 본문 결과 카드의 유료 시트 CTA(래피드 mdcw2) 제거, 무료 계산기 동선 카드만 유지.
    """
    path = "severance-calculator/index.html"
    html = ensure_css(read(path), path)
    html = apply_bar(html, r'<header class="top">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["netpay", "health", "calc", "refund", "guides" if CLEAN else "sheet"], medium="severance_calc"))
    commit(path, html)


def apply_unemployment_calculator():
    """실업급여(구직급여) 계산기(/unemployment-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-21 신설 — 연관 카드 4장은 /severance-calculator/, /net-pay-calculator/, /juhyu-calculator/, 래피드 mdcw2.
    2026-12-21: 코비 P2 제안 — 연말정산 계산기(/year-end-tax-calculator/) 무료 동선 1장 추가(5장).
    2026-12-21 클린 모드(P0-2): 유료 시트 카드를 무료 가이드로 교체(--paid 로 복원).
    2026-12-22: 퇴직 후 건강보험료 계산기(/health-insurance-calculator/) 카드를 2번째로 연결(6장).
    """
    path = "unemployment-calculator/index.html"
    html = ensure_css(read(path), path)
    html = apply_bar(html, r'<header class="top">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["severance", "health", "netpay", "parental", "calc", "yeartax", "guides" if CLEAN else "sheet"], medium="unemployment_calc"))
    commit(path, html)


def apply_year_end_tax_calculator():
    """연말정산 환급금 계산기(/year-end-tax-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-21 신설 — 코랩 완제품. 이 페이지의 BK-REL 은 연말정산 엑셀 키트(크몽 심사 대기 중,
    KIT_CONFIG.url 을 채우면 외부 결제 링크로 바뀌는 data-kit-cta 카드) + 환급·실수령액·퇴직금 계산기
    4장이라 페이지 자체 카드를 그대로 둔다(BK-REL 이 없을 때만 기본 카드로 채운다)."""
    path = "year-end-tax-calculator/index.html"
    html = ensure_css(read(path), path)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    if REL_START not in html:
        html = place_rel(html, rel(["yeartax", "refund", "netpay", "severance"], medium="year_end_tax"))
    commit(path, html)


def apply_health_insurance_calculator():
    """건강보험료 피부양자·지역가입자·임의계속가입 비교 계산기(/health-insurance-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-22 신설 — 코랩 완제품. 이 페이지의 BK-REL 은 내부 계산기 카드라
    페이지 자체 카드를 그대로 두고(BK-REL 이 없을 때만 기본 카드로 채운다), 공통 슬림 네비만 최신 메뉴로 맞춘다.
    2026-12-25: 23호 피부양자 자격·탈락 계산기(/health-dependent-calculator/) 카드를 BK-REL 첫 카드로 수동 연결.
    """
    path = "health-insurance-calculator/index.html"
    html = ensure_css(read(path), path)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    if REL_START not in html:
        html = place_rel(html, rel(["netpay", "severance", "unemployment", "yeartax", "health"], medium="health_calc"))
    commit(path, html)


def apply_jeonse_wolse_calculator():
    """전세 vs 월세 손익 비교 계산기(/jeonse-wolse-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-22 신설 — 코랩 완제품. 연관 카드는 내부 무료 계산기 4장(연말정산·건강보험·실수령액·복지 보조금 검증).
    페이지 자체 BK-REL 의 복지 카드가 /welfare-calculator/ 의 실제 기능(보조금 비목·단가 검증)과 다른
    문구라서 표준 카드(rel)로 다시 깐다.
    """
    path = "jeonse-wolse-calculator/index.html"
    html = ensure_css(read(path), path)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["housing", "propertytax", "acqtax", "homeloan", "yeartax", "health", "healthdep", "changes2027", "netpay", "vat", "welfarecalc"], medium="jeonse_calc"))
    commit(path, html)


def apply_vat_calculator():
    """부가가치세 계산기(/vat-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-22 신설 — 코랩 완제품. 인계본의 자체 BK-BAR·BK-REL 마커 문구가 표준과 달라 먼저 표준
    마커로 바꾼 뒤 표준 카드 4장(연말정산·건강보험·실수령액·전세vs월세)으로 다시 깐다.
    """
    path = "vat-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["yeartax", "incometax", "health", "netpay", "jeonse"], medium="vat_calc"))
    commit(path, html)


def apply_parental_leave_calculator():
    """육아휴직·출산휴가·부모급여 계산기(/parental-leave-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-22 신설 — 코랩 완제품. 인계본의 자체 BK-BAR·BK-REL 마커 문구가 표준과 달라 먼저 표준
    마커로 바꾼 뒤 표준 카드 4장(연말정산·건강보험·실수령액·복지 보조금 검증)으로 다시 깐다.
    """
    path = "parental-leave-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["yeartax", "health", "netpay", "welfarecalc"], medium="parental_leave_calc"))
    commit(path, html)


def apply_income_tax_calculator():
    """종합소득세 계산기(/income-tax-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-22 신설 — 코랩 완제품. 인계본의 자체 BK-BAR·BK-REL 마커 문구가 표준과 달라 먼저 표준
    마커로 바꾼 뒤 표준 카드 4장(부가가치세·연말정산·월세·3.3% 환급·실수령액)으로 다시 깐다.
    """
    path = "income-tax-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["pensionisa", "savings", "inheritance", "propertytax", "vat", "yeartax", "refund", "netpay"], medium="income_tax_calc"))
    commit(path, html)


def apply_home_loan_calculator():
    """2027 내집마련 대출·스트레스 DSR 계산기(/home-loan-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-23 신설 — 코랩 완제품. 인계본의 자체 BK-BAR·BK-REL 마커 문구가 표준과 달라 먼저 표준
    마커로 바꾼 뒤 표준 카드 4장(전세 vs 월세·연말정산·종합소득세·건강보험)으로 다시 깐다.
    """
    path = "home-loan-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["inheritance", "housing", "propertytax", "acqtax", "jeonse", "yeartax", "incometax", "health"], medium="home_loan_calc"))
    commit(path, html)


def apply_property_tax_calculator():
    """2027 부동산 취득세·양도소득세·증여세 계산기(/property-tax-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-23 신설 — 코랩 완제품(M-1·M-2·m-9 패치본). 인계본의 자체 BK-BAR·BK-REL 마커를 표준
    마커로 바꾼 뒤 표준 카드 4장(내집마련 대출·전세 vs 월세·종합소득세·연말정산)으로 다시 깐다.
    """
    path = "property-tax-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["inheritance", "acqtax", "housing", "homeloan", "jeonse", "incometax", "yeartax", "cartax"], medium="property_tax_calc"))
    commit(path, html)


def apply_housing_subscription_calculator():
    """2027 주택청약 가점·특별공급·청년주택드림 계산기(/housing-subscription-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-23 신설 — 코랩 완제품. 인계본의 자체 BK-BAR·BK-REL 마커를 표준 마커로 바꾼 뒤
    표준 카드 4장(내집마련 대출·부동산 세금·전세 vs 월세·종합소득세)으로 다시 깐다.
    """
    path = "housing-subscription-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["acqtax", "homeloan", "propertytax", "jeonse", "incometax"], medium="housing_sub_calc"))
    commit(path, html)


def apply_inheritance_tax_calculator():
    """2027 상속세 · 유류분 · 사전증여 합산 계산기(/inheritance-tax-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-23 신설 — 코랩 완제품(v1.0.1, 코비 P1-1~P1-5 법령 정정 반영). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 5장(부동산 세금·종합소득세·연말정산·내집마련 대출·주택청약)으로 다시 깐다.
    """
    path = "inheritance-tax-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["propertytax", "incometax", "yeartax", "homeloan", "housing"], medium="inheritance_tax_calc"))
    commit(path, html)


def apply_welfare_basic_calculator():
    """2027 기초생활보장·긴급복지·차상위 계산기(/welfare-basic-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-23 신설 — 코랩 완제품(20호, 키트 v1.0.1 대조). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 4장(복지 보조금 검증·건강보험료·종합소득세·연말정산)으로 다시 깐다.
    """
    path = "welfare-basic-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["welfarecalc", "health", "incometax", "yeartax"], medium="welfare_basic_calc"))
    commit(path, html)


def apply_pension_isa_calculator():
    """2027 연금저축·IRP·ISA 절세 계산기(/pension-isa-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-23 신설 — 코랩 완제품(19호, 키트 v1.0.1 대조). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 4장(종합소득세·연말정산·건강보험료·부동산 세금)으로 다시 깐다.
    """
    path = "pension-isa-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["savings", "incometax", "yeartax", "health", "propertytax"], medium="pension_isa_calc"))
    commit(path, html)


def apply_nz_wh_calculator():
    """2027 뉴질랜드 워홀 초기 정착·예산·실수령 계산기(/nz-wh-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-24 신설 — 코랩 완제품(인계 커밋 f615a95, 161,517 B). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 4장(4대보험 실수령·종합소득세·건강보험료·연말정산)으로 다시 깐다.
    """
    path = "nz-wh-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["netpay", "incometax", "health", "yeartax"], medium="nz_wh_calc"))
    commit(path, html)


def apply_2027_changes():
    """2027년 달라지는 내 돈·세금·복지 총정리 허브(/2027-changes/): 공통 슬림 네비 + 연관 카드.
    2026-12-25 신설 — 코랩 완제품(인계 커밋 f3aa6ec, 101,913 B). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 4장(급여·4대보험 실수령·세금 환급·건강보험)으로 다시 깐다.
    """
    path = "2027-changes/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["calc", "netpay", "refund", "health"], medium="2027_changes"))
    commit(path, html)


def apply_youth_benefit_calculator():
    """2027 청년 지원금·교통패스·월세·적금 통합 계산기(/youth-benefit-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-25 신설 — 코랩 완제품(인계 커밋 390556c, 119,600 B). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 6장(2027 총정리·실업급여·기초생활보장·전세 vs 월세·실수령액·연말정산)으로 다시 깐다.
    """
    path = "youth-benefit-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["changes2027", "unemployment", "welfarebasic", "jeonse", "netpay", "yeartax"], medium="youth_calc"))
    commit(path, html)


def apply_health_dependent_calculator():
    """2027 건강보험 피부양자 자격·탈락 & 지역가입자 전환 보험료 계산기(/health-dependent-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-25 신설 — 코랩 완제품(인계 커밋 3985dee, 133,848 B). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 6장(건강보험료 비교·2027 총정리·실수령액·종합소득세·연말정산·전세 vs 월세)으로 다시 깐다.
    """
    path = "health-dependent-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["health", "changes2027", "netpay", "incometax", "yeartax", "jeonse"], medium="health_dep_calc"))
    commit(path, html)


def apply_card_deduction_calculator():
    """2027 연말정산 신용카드·체크카드·현금영수증 소득공제 계산기(/card-deduction-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-25 신설 — 코랩 완제품(인계 커밋 122a724, 127,401 B). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 6장(연말정산·월세/3.3% 환급·종합소득세·실수령액·연금저축·2027 총정리)으로 다시 깐다.
    """
    path = "card-deduction-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["yeartax", "refund", "incometax", "netpay", "pensionisa", "changes2027"], medium="card_deduction_calc"))
    commit(path, html)


def apply_car_tax_calculator():
    """2027 자동차세 연납·차령경감 & 전기차·승용차 세액 계산기(/car-tax-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-25 신설 — 코랩 완제품(인계 커밋 9e545e1, 111,518 B). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 6장(부동산 세금·2027 총정리·카드 소득공제·연말정산·종합소득세·전세 vs 월세)으로 다시 깐다.
    """
    path = "car-tax-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["propertytax", "changes2027", "cardded", "yeartax", "incometax", "jeonse"], medium="car_tax_calc"))
    commit(path, html)


def apply_acquisition_tax_calculator():
    """2027 부동산 취득세·생애최초·출산감면 & 중개보수(복비) 계산기(/acquisition-tax-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-25 26호 신설 — 코랩 완제품(인계 커밋 9e51954, 136,474 B). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 6장(부동산 세금·내집마련 대출·전세 vs 월세·주택청약·2027 총정리·자동차세)으로 다시 깐다.
    """
    path = "acquisition-tax-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["propertytax", "homeloan", "jeonse", "housing", "changes2027", "cartax"], medium="acquisition_tax_calc"))
    commit(path, html)


def apply_savings_interest_calculator():
    """2027 예·적금 이자·만기 수령액 & 비과세·세금우대 비교 계산기(/savings-interest-calculator/): 공통 슬림 네비 + 연관 카드.
    2026-12-25 27호 신설 — 코랩 완제품(인계 커밋 a723364, 138,799 B). 인계본의 자체 BK-BAR·BK-REL 마커를
    표준 마커로 바꾼 뒤 표준 카드 6장(연금저축·ISA 절세·종합소득세·2027 총정리·카드 소득공제·주택청약·자동차세)으로 다시 깐다.
    """
    path = "savings-interest-calculator/index.html"
    html = ensure_css(read(path), path)
    html = re.sub(r"<!-- BK-BAR:START[^\n]*-->", lambda m: BAR_START, html, count=1)
    html = re.sub(r"<!-- BK-REL:START[^\n]*-->", lambda m: REL_START, html, count=1)
    html = apply_bar(html, r'<header class="bk-bar">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["pensionisa", "incometax", "changes2027", "cardded", "housing", "cartax"], medium="savings_interest_calc"))
    commit(path, html)


def apply_hub():
    """허브: 로고·메뉴만 있던 머리를 공통 슬림 바로 바꾸고, 내용 폭 밖으로 뺀다."""
    path = "index.html"
    html = ensure_css(read(path), path)
    html = remove_marked(html)
    if re.search(r'<header class="head">', html):
        html = replace_once(html, r'\s*<header class="head">.*?</header>', "")
    html = put_before(html, '<div class="page">', bar("ko"))
    if ".bk-bar + .page > main" not in html:
        html = html.replace("</style>", "  .bk-bar + .page > main { padding-top: 16px; }\n</style>", 1)
    commit(path, html)


def apply_guides():
    # 2026-12-21 클린 모드(P0-2): 유료 시트 카드를 무료 동선(가이드·ROI)으로 교체(--paid 로 복원).
    pages = {
        "guides/index.html": ["calc", "ai-office", "welfare", "roi" if CLEAN else "sheet"],
        "guides/juhyu-guide.html": ["calc", "roi", "guides" if CLEAN else "sheet"],
        "guides/night-strategy.html": ["night", "cvs", "terrasim"],
        "guides/island-survival-guide.html": ["island", "night", "survive"],
    }
    for path, keys in pages.items():
        html = ensure_css(read(path), path)
        html = apply_bar(html, r'<header class="site-head">.*?</header>', bar("ko", "가이드"))
        html = place_rel(html, rel(keys, medium="guides"))
        commit(path, html)


def remove_marked(html):
    """마커 블록을 지우되, 앞뒤 빈 줄을 하나로 정리해 여러 번 돌려도 결과가 같게 한다."""
    if BAR_START not in html:
        return html
    a = html.index(BAR_START)
    b = html.index(BAR_END, a) + len(BAR_END)
    head = html[:a].rstrip("\n")
    tail = html[b:].lstrip("\n")
    return head + "\n\n" + tail


def apply_docs():
    """소개·문의·방침·노트비 문서: 페이지 폭(780px) 밖에 공통 슬림 바를 둔다."""
    for path in ("about/index.html", "contact/index.html", "privacy.html",
                 "notevy/index.html", "notevy/privacy/index.html", "notevy/terms/index.html",
                 "senior-care-privacy/index.html"):
        html = ensure_css(read(path), path)
        html = remove_marked(html)
        if re.search(r'<div class="top">', html):
            html = replace_once(html, r'\s*<div class="top">.*?</div>', "")
        html = put_before(html, '<div class="page">', bar("ko"))
        commit(path, html)

    path = "notevy/index.html"
    html = read(path)
    html = place_rel(html, rel(["roi", "guides" if CLEAN else "deals", "calc"]))
    commit(path, html)

    path = "404.html"
    html = ensure_css(read(path), path)
    html = replace_once(html, r'<header class="site-header">.*?</header>', bar("ko")) \
        if BAR_START not in html else replace_marked(html, bar("ko"))
    commit(path, html)


def apply_tools():
    # 4대보험 vs 3.3% 실수령액 비교 계산기 — 시트 CTA 는 결과 직후·하단에 있고, 하단 카드로 다른 계산기를 잇는다
    # 2026-12-21 클린 모드(P0-2): 하단 연관 카드의 유료 시트를 무료 주휴 가이드로 교체(--paid 로 복원).
    path = "net-pay-calculator/index.html"
    html = ensure_css(read(path), path)
    html = apply_bar(html, r'<header class="top">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["calc", "refund", "health", "vat", "incometax", "parental", "roi", "juhyu-guide" if CLEAN else "sheet"], medium="netpay"))
    commit(path, html)

    # 라이프 ROI: 본문(계산기 아래)에 실상품 CTA가 이미 있고, 하단 순환 카드는 페이지 끝에 다시 깐다
    # 2026-12-21 클린 모드(P0-2): 하단 연관 카드의 유료 시트를 무료 가이드로 교체(--paid 로 복원).
    path = "life-roi/index.html"
    html = ensure_css(read(path), path)
    html = apply_bar(html, r'<header class="top">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["calc", "refund" if CLEAN else "deals", "ai-office", "guides" if CLEAN else "sheet"], medium="life-roi"))
    commit(path, html)

    # 주휴수당 계산기 — 2026-12-27 클린 모드: 유료 시트 CTA 제거, 결과 직후 #sheetCta 는 무료 계산기 동선만. 하단 카드로 AI 오피스를 잇는다
    path = "juhyu-calculator/index.html"
    html = ensure_css(read(path), path)
    html = apply_bar(html, r'<header class="top">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["roi", "refund", "juhyu-guide", "ai-office"], medium="juhyu"))
    commit(path, html)

    # 월세·3.3% 환급 계산기 — 이 페이지의 카드는 다른 도구·상품으로 잇는다
    # 2026-12-21: 같은 연말정산 축인 /year-end-tax-calculator/ 를 첫 카드로 잇는다.
    # 2026-12-21 클린 모드(P0-2): 하단 연관 카드의 유료 시트를 무료 주휴 가이드로 교체(--paid 로 복원).
    # 2026-12-22: 월세 세액공제와 직접 이어지는 /jeonse-wolse-calculator/ 카드를 2번째로 연결.
    path = "refund-calculator/index.html"
    html = ensure_css(read(path), path)
    html = apply_bar(html, r'<header class="top">.*?</header>', bar("ko", "생활도구"))
    html = place_rel(html, rel(["yeartax", "cardded", "incometax", "jeonse", "calc", "ai-office", "juhyu-guide" if CLEAN else "sheet"], medium="refund"))
    commit(path, html)

    # 자취 핫딜 — 12:00 갱신 뒤에도 살아남도록 에디토리얼 마커 바깥에 둔다
    path = "deals/index.html"
    html = ensure_css(read(path), path)
    if BAR_START not in html:
        mm = re.search(r'<div class="lang-switch".*?</div>', html, re.S)
        if not mm:
            raise SystemExit("deals 언어 전환 없음")
        extra = mm.group(0)
        html = html.replace(extra, "", 1)
        html = replace_once(html, r'<header class="site-head">.*?</header>',
                            bar("ko", "자취핫딜", extra=extra, stack=True))
    else:
        # 이미 심은 바도 새 메뉴로 갱신한다(2026-12-12: 메뉴에서 민원24를 뺀 뒤 deals 바가 옛 메뉴로 남던 문제).
        em = re.search(r'<div class="bk-bar-extra">(.*?)</div>\s*(?=<nav class="bk-menu")', html, re.S)
        extra = em.group(1) if em else ""
        html = replace_marked(html, bar("ko", "자취핫딜", extra=extra, stack=bool(extra)))
    html = place_rel(html, rel(["calc", "roi", "ai-office"], medium="deals"))
    commit(path, html)


def replace_marked(html, new):
    a = html.index(BAR_START)
    b = html.index(BAR_END, a) + len(BAR_END)
    return html[:a] + new + html[b:]


def apply_korea_wh():
    """영문·일문 워홀 가이드: 전역 슬림 바 + 페이지 안 목차(로컬 헤더) 유지.

    언어 전환은 슬림 바 오른쪽으로 옮기고, 로컬 헤더에서는 로고를 뺀다(로고 중복 제거).
    """
    for path, lang, keys in (
        ("en/korea-wh/index.html", "en", ["pay", "calc", "guides" if CLEAN else "deals"]),
        ("en/korea-wh/pay/index.html", "en", ["calc", "guides", "roi" if CLEAN else "deals"]),
        ("ja/korea-wh/index.html", "ja", ["pay", "calc", "guides" if CLEAN else "deals"]),
        ("ja/korea-wh/pay/index.html", "ja", ["calc", "guides", "roi" if CLEAN else "deals"]),
    ):
        html = ensure_css(read(path), path)
        if path.endswith("korea-wh/index.html"):
            hm = re.search(r'<header class="head[^"]*">(.*?)</header>', html, re.S)
            if not hm:
                raise SystemExit(f"{path}: 로컬 헤더 없음")
            inner = hm.group(1)
            lm = re.search(r'<div class="langs".*?</div>', inner, re.S)
            langs = lm.group(0) if lm else ""
            inner_clean = re.sub(r'<a class="brand".*?</a>\s*', "", inner, count=1, flags=re.S)
            inner_clean = re.sub(r'<div class="langs".*?</div>\s*', "", inner_clean, count=1, flags=re.S)
            head_block = '  <header class="head head--local">' + inner_clean + "</header>"
            # 줄 앞 들여쓰기는 새 블록의 들여쓰기로 대체한다(재적용마다 들여쓰기가 2칸씩 늘던 문제, 2026-12-12).
            ls = html.rfind("\n", 0, hm.start()) + 1
            lead = html[:ls] if not html[ls:hm.start()].strip() else html[:hm.start()]
            if BAR_START in html:
                em = re.search(r'<div class="bk-bar-extra">(.*?)</div>\s*(?=<nav class="bk-menu")', html, re.S)
                extra = em.group(1) if em else langs
                html = lead + "@@BKHEAD@@" + html[hm.end():]
                html = replace_marked(html, bar(lang, extra=extra, stack=bool(extra)))
                html = html.replace("@@BKHEAD@@", head_block, 1)
            else:
                html = lead + bar(lang, extra=langs, stack=bool(langs)) + "\n" + head_block + html[hm.end():]
        else:
            tm = re.search(r'<div class="top[^"]*">\s*<div class="top-in">(.*?)</div>\s*</div>', html, re.S)
            if not tm:
                raise SystemExit(f"{path}: 상단 바 없음")
            inner = tm.group(1)
            inner_clean = re.sub(r'<span class="logo".*?</span>\s*|<span class="brandname">.*?</span>\s*', "", inner, flags=re.S)
            top_block = '<div class="top top--local"><div class="top-in">' + inner_clean + "</div></div>"
            if BAR_START in html:
                html = html[:tm.start()] + "@@BKTOP@@" + html[tm.end():]
                html = replace_marked(html, bar(lang))
                html = html.replace("@@BKTOP@@", top_block, 1)
            else:
                html = html[:tm.start()] + bar(lang) + "\n" + top_block + html[tm.end():]
        html = place_rel(html, rel(keys, lang=lang))
        commit(path, html)


def apply_games():
    # 밤길 10km — 스크롤되는 페이지라 공통 슬림 바를 그대로 얹는다
    path = "night/index.html"
    html = ensure_css(read(path), path)
    html = refresh_bar(html, bar("ko", "게임", game=True))
    if BAR_START not in html:
        html = html.replace("<body>", "<body>\n" + bar("ko", "게임", game=True), 1)
    html = place_rel(html, rel(["cvs", "island", "calc"], on_dark=True), anchor='<div class="page-foot">')
    commit(path, html)

    # 5천만 분의 1
    path = "korea-life/index.html"
    html = ensure_css(read(path), path)
    html = refresh_bar(html, bar("ko", "게임", game=True))
    if BAR_START not in html:
        html = html.replace("<body>", "<body>\n" + bar("ko", "게임", game=True), 1)
    html = place_rel(html, rel(["night", "terrasim", "cvs"]), anchor='<footer class="footer">')
    commit(path, html)

    # 2126
    path = "2126/index.html"
    html = ensure_css(read(path), path)
    html = refresh_bar(html, bar("ko", "게임", game=True))
    if BAR_START not in html:
        html = html.replace("<body>", "<body>\n" + bar("ko", "게임", game=True), 1)
    html = place_rel(html, rel(["night", "terrasim", "cvs"]), anchor='<footer class="foot">')
    commit(path, html)

    # 테라심 — 고정 레이아웃이라 시작 화면 안에 메뉴 칩 + 연관 카드만
    path = "terrasim/index.html"
    html = ensure_css(read(path), path)
    block = chips("ko") + "\n" + rel(["night", "2126", "cvs"], on_dark=True)
    html = place_rel(remove_block(html, CHIP_START, CHIP_END), block, anchor='<nav class="site-nav" aria-label="사이트 안내">')
    commit(path, html)

    # 편의점 마감 60초 — 플레이 UI는 그대로, 시작 화면 소개 아래에 메뉴·연관 카드
    path = "cvs/index.html"
    html = ensure_css(read(path), path)
    html = remove_block(html, CHIP_START, CHIP_END)
    html = place_rel(html, rel(["night", "terrasim", "calc"], on_dark=True), anchor='<nav class="foot">')
    html = put_before(html, '<section class="gintro"', chips("ko"))
    commit(path, html)

    # Survive 12 Seconds — 소개 섹션 끝에 메뉴·연관 카드
    path = "lab/survive-12s/index.html"
    html = ensure_css(read(path), path)
    block = chips("en", dark=True) + "\n" + rel(["night", "terrasim", "cvs"], lang="en", dark=True)
    html = place_rel(remove_block(html, CHIP_START, CHIP_END), block, anchor='<p class="gi-links">More from bykosh:')
    commit(path, html)


CHECK_TARGETS = [
    "index.html", "404.html", "deals/index.html", "life-roi/index.html",
    "juhyu-calculator/index.html", "refund-calculator/index.html", "net-pay-calculator/index.html", "severance-calculator/index.html", "unemployment-calculator/index.html", "year-end-tax-calculator/index.html", "health-insurance-calculator/index.html", "jeonse-wolse-calculator/index.html", "vat-calculator/index.html", "parental-leave-calculator/index.html", "income-tax-calculator/index.html", "home-loan-calculator/index.html", "property-tax-calculator/index.html", "housing-subscription-calculator/index.html", "inheritance-tax-calculator/index.html", "welfare-basic-calculator/index.html", "pension-isa-calculator/index.html", "nz-wh-calculator/index.html", "2027-changes/index.html", "youth-benefit-calculator/index.html", "health-dependent-calculator/index.html", "card-deduction-calculator/index.html", "car-tax-calculator/index.html", "acquisition-tax-calculator/index.html", "savings-interest-calculator/index.html", "ai-office/index.html", "welfare/index.html", "welfare-calculator/index.html", "guides/index.html", "guides/juhyu-guide.html",
    "guides/night-strategy.html", "guides/island-survival-guide.html",
    "notevy/index.html",
    "en/korea-wh/index.html", "ja/korea-wh/index.html",
    "night/index.html", "cvs/index.html", "2126/index.html", "terrasim/index.html",
    "lab/survive-12s/index.html", "korea-life/index.html",
]
CHECK_NO_REL = {"index.html", "404.html", "privacy.html", "about/index.html", "contact/index.html",
                "notevy/privacy/index.html", "notevy/terms/index.html", "senior-care-privacy/index.html"}


def site_html_files():
    """저장소의 모든 공개 HTML(도구·숨김 폴더 제외)을 상대 경로로 돌려준다."""
    out = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith(".") and d not in ("tools", "node_modules"))
        for fn in sorted(filenames):
            if fn.endswith(".html"):
                out.append(os.path.relpath(os.path.join(dirpath, fn), ROOT).replace(os.sep, "/"))
    return out


def check_deals_nav_footer():
    """P1-2: 클린 모드에서는 모든 페이지의 전역 네비·푸터에 /deals/ 링크가 없어야 한다.

    홈 index.html 이나 개별 페이지에 수동으로 들어간 <header>·<nav>·<footer> 안의
    링크까지 검사한다. --paid 일 때는 반대로 전역 네비의 /deals/ 복원과 푸터 표식 해제를 확인한다.
    """
    bad = []
    for path in site_html_files():
        html = read(path)
        stripped = re.sub(r"<!--.*?-->", "", html, flags=re.S)
        kinds = set()
        for m in re.finditer(r"<(header|footer|nav)\b[^>]*>.*?</\1>", stripped, re.S):
            if re.search(r'href=["\']/deals/["\']', m.group(0)):
                kinds.add(m.group(1))
        if CLEAN:
            for kind in sorted(kinds):
                bad.append(f"{path}: <{kind}> 안에 /deals/ 링크 남음")
        else:
            if "BK-FOOT-DEALS-OFF" in html:
                bad.append(f"{path}: --paid 인데 복원 표식(BK-FOOT-DEALS-OFF)이 남음")
            if BAR_START in html and BAR_END in html:
                a = html.index(BAR_START)
                b = html.index(BAR_END, a) + len(BAR_END)
                if not re.search(r'href=["\']/deals/["\']', html[a:b]):
                    bad.append(f"{path}: --paid 인데 전역 네비에 /deals/ 링크 없음")
            elif CHIP_START in html and CHIP_END in html:
                a = html.index(CHIP_START)
                b = html.index(CHIP_END, a) + len(CHIP_END)
                if not re.search(r'href=["\']/deals/["\']', html[a:b]):
                    bad.append(f"{path}: --paid 인데 전역 메뉴 칩에 /deals/ 링크 없음")
    return bad


def check():
    bad = []
    for path in CHECK_TARGETS + ["privacy.html", "about/index.html", "contact/index.html",
                                 "notevy/privacy/index.html", "notevy/terms/index.html",
                                 "senior-care-privacy/index.html",
                                 "en/korea-wh/pay/index.html", "ja/korea-wh/pay/index.html"]:
        html = read(path)
        if "assets/site-kit.css" not in html:
            bad.append(f"{path}: site-kit.css 없음")
        if 'class="bk-bar' not in html and 'class="bk-chips' not in html:
            bad.append(f"{path}: 공통 슬림 네비 없음")
        if path not in CHECK_NO_REL and REL_START not in html:
            bad.append(f"{path}: 연관 카드 없음")
        bad += check_sponsored(path, html)
        if CLEAN:
            bad += check_clean(path, html)
    bad += check_deals_rel()
    bad += check_utm_keep()
    bad += check_deals_nav_footer()
    bad += check_main_deals()
    bad += check_main_paid()
    bad += check_phase1()
    bad += check_retired()
    print("검사", len(CHECK_TARGETS) + 8, "페이지")
    if bad:
        print("\n".join(" - " + b for b in bad))
        print("결과: 문제", len(bad), "건")
        return 1
    print("결과: 통과 (문제 0)")
    return 0


def rel_block(html):
    if REL_START not in html:
        return ""
    a = html.index(REL_START)
    b = html.index(REL_END, a)
    return html[a:b]


def check_sponsored(path, html):
    """유료 카드(sheet)는 외부 결제 링크다 — 새 탭·sponsored rel·utm_source=bykosh&utm_medium 이 빠지면 실패.

    2026-12-21: /year-end-tax-calculator/ 처럼 판매 승인 전(href="#kit", data-kit-cta)인 내부 이동 유료 카드는
    외부 결제 링크가 아니므로 그대로 둔다(KIT_CONFIG.url 을 채우면 외부 결제 링크로 바뀐다).
    """
    bad = []
    for m in re.finditer(r'<a class="bk-rel-card bk-rel-card--buy"[^>]*>', rel_block(html)):
        tag = m.group(0)
        attrs = dict(re.findall(r'([a-z-]+)="([^"]*)"', tag))
        href = attrs.get("href", "")
        if not href.startswith(("https://", "http://")):
            if "data-kit-cta" not in tag:
                bad.append(f"{path}: 유료 카드가 외부 링크도 아니고 data-kit-cta 표시도 없음")
            continue
        if attrs.get("target") != "_blank":
            bad.append(f"{path}: 유료 카드 target=_blank 없음")
        if not {"noopener", "noreferrer", "sponsored"} <= set(attrs.get("rel", "").split()):
            bad.append(f"{path}: 유료 카드 rel=noopener noreferrer sponsored 없음")
        if not href.startswith(("https://www.latpeed.com/products/mdcw2?", "https://kmong.com/gig/")):
            bad.append(f"{path}: 유료 카드 래피드 mdcw2 링크 아님")
        if "utm_source=bykosh" not in href or "utm_medium=" not in href:
            bad.append(f"{path}: 유료 카드 utm_source=bykosh&utm_medium 없음")
        if "utm_content=" not in href:
            bad.append(f"{path}: 유료 카드 utm_content 없음")
        if "?" not in href or "??" in href or href.count("?") > 1:
            bad.append(f"{path}: 유료 카드 쿼리 구분자 오류")
    return bad


def check_clean(path, html):
    """클린 모드(기본): 연관 카드에 외부 유료 결제 카드가 남아 있으면 실패.

    판매 승인 전 내부 이동 카드(/year-end-tax-calculator/ 의 data-kit-cta)는 결제 링크가 아니므로 예외.
    """
    bad = []
    for m in re.finditer(r'<a class="bk-rel-card bk-rel-card--buy"[^>]*>', rel_block(html)):
        if "data-kit-cta" not in m.group(0):
            bad.append(f"{path}: 클린 모드인데 유료 카드(bk-rel-card--buy)가 남아 있음")
    return bad


def check_utm_keep():
    """기존 링크의 UTM 파라미터(utm_content 등)를 보존하는지 — 2026-12-21 utm_content=mdcw2 유실 회귀 방지."""
    bad = []
    got = sponsored_url("https://www.latpeed.com/products/mdcw2?utm_source=bykosh&utm_medium=netpay&utm_content=mdcw2", "netpay", "sheet")
    want = "https://www.latpeed.com/products/mdcw2?utm_source=bykosh&utm_medium=netpay&utm_content=mdcw2"
    if got != want:
        bad.append(f"sponsored_url: 기존 utm_content 보존 실패 → {got}")
    got2 = sponsored_url("https://www.latpeed.com/products/mdcw2", "severance_calc", "sheet")
    if got2 != "https://www.latpeed.com/products/mdcw2?utm_source=bykosh&utm_medium=severance_calc&utm_content=mdcw2":
        bad.append(f"sponsored_url: 신규 링크 utm_content 누락 → {got2}")
    got3 = sponsored_url("https://www.latpeed.com/products/mdcw2?utm_campaign=x", "rel", "sheet")
    if "utm_campaign=x" not in got3 or "utm_content=mdcw2" not in got3 or "utm_medium=rel" not in got3:
        bad.append(f"sponsored_url: 기존 쿼리 보존 실패 → {got3}")
    return bad


def check_deals_rel():
    """ /deals/ 하단 카드는 수익·순환 페이지로만 — 비수익 카드가 다시 들어오면 실패."""
    block = rel_block(read("deals/index.html"))
    if not block:
        return ["deals/index.html: 연관 카드 없음"]
    if 'href="/minwon24/"' in block:
        return ["deals/index.html: 하단 카드에 정리된 민원24 카드가 들어감"]
    if 'href="/survey/"' in block:
        return ["deals/index.html: 하단 카드에 정리된 설문 패널 카드가 들어감"]
    return []


def check_retired():
    """2026-12-28: 정리한 39개 경로(무인민원발급기·민원24 가이드·설문 패널 가이드)가

    ① 저장소에서 삭제돼 200 스텁이 아닌 진짜 404가 되는지,
    ② 사이트맵에 남아 있지 않은지, ③ 살아남은 페이지 어디에도 링크가 남지 않았는지 확인한다.
    """
    bad = []
    sm = set(u.replace("https://bykosh.com", "") for u in (re.findall(r"<loc>\s*(.*?)\s*</loc>", read("sitemap.xml"), re.S)))
    retired = set(RETIRED_PATHS)
    for p in RETIRED_PATHS:
        url = "/" + (p[:-len("index.html")] if p.endswith("index.html") else p)
        if url in sm:
            bad.append(f"{url}: 사이트맵에 정리된 URL 이 남음")
        if os.path.exists(os.path.join(ROOT, p)):
            bad.append(f"{p}: 정리된 페이지 파일이 남아 있음(진짜 404여야 함)")
    link_re = re.compile(r'href=["\'](?:https://bykosh\.com)?(%s)["\']' % "|".join(re.escape(u) for u in RETIRED_URLS))
    for path in site_html_files():
        if path in retired:
            continue
        html = re.sub(r"<!--.*?-->", "", read(path), flags=re.S)
        m = link_re.search(html)
        if m:
            bad.append(f"{path}: 정리된 페이지 링크 남음 ({m.group(0)[:60]})")
    return bad


def main():
    if "--check" in sys.argv:
        sys.exit(check())
    apply_hub()
    apply_ai_office()
    apply_welfare()
    apply_welfare_calculator()
    apply_severance_calculator()
    apply_unemployment_calculator()
    apply_year_end_tax_calculator()
    apply_health_insurance_calculator()
    apply_jeonse_wolse_calculator()
    apply_vat_calculator()
    apply_parental_leave_calculator()
    apply_income_tax_calculator()
    apply_home_loan_calculator()
    apply_property_tax_calculator()
    apply_housing_subscription_calculator()
    apply_inheritance_tax_calculator()
    apply_welfare_basic_calculator()
    apply_pension_isa_calculator()
    apply_nz_wh_calculator()
    apply_2027_changes()
    apply_youth_benefit_calculator()
    apply_health_dependent_calculator()
    apply_card_deduction_calculator()
    apply_car_tax_calculator()
    apply_acquisition_tax_calculator()
    apply_savings_interest_calculator()
    apply_guides()
    apply_docs()
    apply_tools()
    apply_korea_wh()
    apply_games()
    apply_phase1_rel()
    print(f"{len(changed)}개 파일 갱신")
    sys.exit(check())


if __name__ == "__main__":
    main()
