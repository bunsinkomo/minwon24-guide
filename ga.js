/* bykosh.com — Google Analytics 4 (gtag.js) 초기화. CSP가 엄격한 페이지에서도 인라인 스크립트 없이 동작하도록 외부 파일로 둡니다. */
window.dataLayer = window.dataLayer || [];
function gtag() { window.dataLayer.push(arguments); }
gtag('js', new Date());
gtag('config', 'G-7GNNSLXB5Q');

/* ── 숏폼·Threads 유입 계측 (2026-12-16 신설 · 2026-12-17 채널 확장) ──
   SNS 링크에는 아래 고정값 중 하나를 utm_source 로 붙입니다.
     threads_kolab — 코랩 @money.zip(내 돈 계산·판정)  ·  기존 계측(12/16~)
     threads_kobi  — 코비 새 계정
     threads_deal  — @jachi_deal.zip 스레드 (쿠파스 /deals/ 유입, 2026-12-18 추가)
     shorts        — 숏폼 유입 (쿠파스 /deals/ 연결, 2026-12-18 추가)
     ig_bonga / yt_bonga / tt_bonga — 본가.zip 인스타·유튜브·틱톡 (utm_campaign=bonga_zip)
     tistory / naver_blog / naver_kin — 검색형 사용기 19편 (2026-12-24, 01~18: utm_medium=content ·
       utm_campaign=search_articles_20261224 · utm_content=01_welfare ~ 18_vat /
       19: utm_campaign=search_articles · utm_content=19_nz_wh)
     youtube       — 유튜브 「모르면 손해 보는 30초」 EP.35~ (2026-12-25 추가, utm_medium=shorts · utm_campaign=money30)
     threads       — @money.zip 스레드 14편 post_04~post_17 (2026-12-25 추가, utm_medium=social · utm_campaign=money_zip)
     community     — 커뮤니티 6건 qa_02·09·11·16·23·24 (2026-12-25 추가, utm_medium=qa · utm_campaign=season_2027)
   세션당 1회만 보내 '어느 세션이 어느 채널에서 시작됐는지'를 셉니다(새로고침·페이지 이동으로
   부풀지 않게 sessionStorage로 한 번만 잡고, 저장이 막힌 브라우저에서는 그냥 보냅니다).
   이벤트: social_landing · 파라미터: utm_source · utm_campaign · utm_content · page_path
   기존 보고서·탐색 세그먼트(threads_landing)와 이어 보려고 threads_* 값일 때는 같은 내용을
   threads_landing 으로 한 번 더 남깁니다. 두 이벤트 모두 세션당 1회라 숫자는 서로 같습니다. */
(function () {
  var LANDING_SOURCES = ['threads_kolab', 'threads_kobi', 'threads_deal', 'shorts', 'ig_bonga', 'yt_bonga', 'tt_bonga', 'tistory', 'naver_blog', 'naver_kin', 'youtube', 'threads', 'community'];
  var q;
  try { q = new URLSearchParams(location.search); } catch (err) { return; }
  var src = q.get('utm_source') || '';
  if (!src) return;
  var known = false;
  for (var i = 0; i < LANDING_SOURCES.length; i++) {
    if (LANDING_SOURCES[i] === src) { known = true; break; }
  }
  if (!known) return;
  try {
    if (sessionStorage.getItem('bk_threads_landing')) return;
    sessionStorage.setItem('bk_threads_landing', '1');
  } catch (err) {}
  var payload = {
    utm_source: src,
    utm_campaign: q.get('utm_campaign') || 'none',
    utm_content: q.get('utm_content') || 'none',
    page_path: location.pathname,
    transport_type: 'beacon'
  };
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'social_landing', payload);
      if (src.indexOf('threads_') === 0) {
        window.gtag('event', 'threads_landing', payload);
      }
    }
  } catch (err) {}
})();

/* ── 결과 공유 카드 계측 (2026-12-16) ──
   /juhyu-calculator/ · /refund-calculator/ 의 「결과 카드 저장」 버튼 클릭.
   calc_type 은 버튼의 data-share-card 값(juhyu_simple · juhyu_shift · refund_rent · refund_tax)입니다.
   카드를 만드는 코드는 /assets/share-card.js 이고, 계측은 이 파일 한 곳에서만 합니다. */
(function () {
  function onClick(e) {
    var node = e.target;
    if (!node || !node.closest) return;
    var btn = node.closest('[data-share-card]');
    if (!btn) return;
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'share_card', {
          page_path: location.pathname,
          calc_type: (btn.getAttribute('data-share-card') || 'none').trim()
        });
      }
    } catch (err) {}
  }
  document.addEventListener('click', onClick, true);
})();

/* ── 외부 결제 링크 cta_click 계측 (2026-12-14 · 크몽 2026-12-17 추가 · GA4 표준 파라미터 2026-12-20 추가) ──
   래피드(latpeed.com)·검프로드(gumroad.com)·쿠팡 파트너스(link.coupang.com)·크몽(kmong.com)으로 나가는 클릭을
   문서 단위 위임 리스너 1개로 잡습니다. 페이지마다 코드를 심지 않으므로 버튼 id·클래스가 바뀌어도
   누락되지 않고, 리스너가 하나뿐이라 같은 클릭이 두 번 발송되지 않습니다.
   보내는 값은 링크 주소에서만 뽑습니다 — 입력값·개인정보는 보내지 않습니다.
   파라미터: page(location.pathname) · product(상품 키) · utm_medium(href 쿼리, 없으면 none) · link_domain(호스트) · cta_pos(링크 위치)
   GA4 표준 파라미터(2026-12-20, 맞춤 측정기준 등록 없이 기본 보고서·실시간에서 읽도록):
     item_id — 링크 주소의 상품 코드 그대로(xFKOC · XE8V0 · mdcw2 · 906009 · 905795 · 922539 등, 쿠팡은 coupang_deal)
     item_name — PRODUCT_NAMES 의 사람이 읽는 상품명(예: 사회복지 프로포절 팩 v2.6 · AI 오피스 구축 키트)
     link_url — 클릭한 목적지의 origin+pathname(쿼리·해시 제외 — UTM·토큰·개인정보를 싣지 않음)

   cta_pos(2026-12-14 추가): 같은 상품이라도 화면 어디를 눌러 나갔는지 비교하려고 넣었습니다.
   값은 hero / result / bottom / inline 넷 — 링크에 data-cta-pos(또는 data-cta)가 있으면 그 값을,
   없으면 DOM 자리로 추정합니다(결과 영역 → result, 하단 연관 카드·푸터 → bottom, 상단·히어로 → hero, 나머지 inline). */
(function () {
  var BRANDS = {
    'latpeed.com': 'latpeed',
    'gumroad.com': 'gumroad',
    'link.coupang.com': 'coupang',
    'kmong.com': 'kmong'
  };
  // 상품 키: 판매 페이지 상품 ID·주소 조각 → GA4 보고서에서 바로 읽히는 짧은 이름
  var PRODUCTS = {
    'mdcw2': 'sheet_6900',                  // 급여 정산 시트 6,900원
    'xe8v0': 'ai_office_12900',             // AI 오피스 구축 키트 16,900원 (래피드 · 2027-01-01 정가 전환, GA4 누적 비교용 키 이름은 유지)
    'ruhmh': 'nz_wh_notion',                // 2027 뉴질랜드 워홀 노션 템플릿
    'xfkoc': 'welfare_proposal_29900',      // 사회복지 프로포절·예산·집행·결과보고 통합관리 팩 Deluxe 29,900원 (래피드, 2026-12-18)
    'korea-working-holiday-2027': 'wh_guide_1490',  // 워홀 가이드 $14.90
    '906009': 'kmong_ai_office_22000',      // 크몽 3호 AI 오피스 구축 키트 29,000원 (2027-01-01 정가 전환, GA4 누적 비교용 키 이름은 유지)
    '905795': 'kmong_notion_setup_15000',   // 크몽 노션 세팅 맞춤 대행 15,000원~(라이트 15,000·스탠다드 26,000·프리미엄 49,000, 2026-12-20 확인)
    '940281': 'kmong_welfare_24000',        // 크몽 사회복지 팩 24,000원
    '940324': 'kmong_njob_12000',           // 크몽 N잡 계산시트 12,000원
    '922539': 'kmong_jachi_15000'           // 크몽 4호 자취 1인가구 구독 정리 엑셀+고정비 정산팩 15,000원 (2026-12-24 확인)
  };
  // GA4 item_name: PRODUCTS 의 상품 키 → 사람이 읽는 이름 (2026-12-20)
  var PRODUCT_NAMES = {
    'sheet_6900': '알바 급여·주휴수당 자동 계산 시트',
    'ai_office_12900': 'AI 오피스 구축 키트',
    'nz_wh_notion': '2027 뉴질랜드 워홀 노션 템플릿',
    'welfare_proposal_29900': '사회복지 프로포절 팩 v2.6',
    'wh_guide_1490': '2027 Korea Working Holiday Survival Guide',
    'kmong_ai_office_22000': 'AI 오피스 구축 키트 (크몽)',
    'kmong_notion_setup_15000': '노션 세팅 맞춤 대행 (크몽)',
    'kmong_welfare_24000': '사회복지 만족도·사전사후 분석+결과보고서 팩 (크몽)',
    'kmong_njob_12000': 'N잡·부업·초보 셀러 순수익·수수료·세금 통합 계산 시트 (크몽)',
    'kmong_jachi_15000': '자취 1인가구 구독 정리 엑셀+고정비 정산팩 (크몽)',
    'coupang_deal': '쿠팡 파트너스 핫딜'
  };

  function lastSegment(path) {
    var parts = String(path || '').split('/');
    for (var i = parts.length - 1; i >= 0; i--) {
      if (parts[i]) return parts[i];
    }
    return '';
  }

  // 하위 도메인(lgpks.gumroad.com 등)까지 같은 상품군으로 묶습니다.
  function trackedDomain(host) {
    for (var d in BRANDS) {
      if (host === d || host.slice(-(d.length + 1)) === '.' + d) return d;
    }
    return '';
  }

  // 링크 주소의 상품 코드(대소문자 유지) — GA4 item_id 로 그대로 보냅니다.
  function productCode(url, brand) {
    if (brand === 'coupang') return 'coupang_deal';
    if (brand === 'kmong') {
      var g = /\/gig\/([0-9]+)/i.exec(url.pathname);
      return g ? g[1] : 'kmong_other';
    }
    if (brand === 'latpeed') {
      var m = /\/products\/([A-Za-z0-9_-]+)/i.exec(url.pathname);
      return m ? m[1] : 'latpeed';
    }
    return lastSegment(url.pathname) || brand;
  }

  function productKey(url, brand) {
    if (brand === 'coupang') return 'coupang_deal';
    // 크몽: /gig/<id> 형태. 매핑에 없는 기글이나 프로필 페이지는 kmong_other 로 묶습니다.
    if (brand === 'kmong') {
      var g = /\/gig\/([0-9]+)/i.exec(url.pathname);
      var gid = g ? g[1] : '';
      return PRODUCTS[gid] || 'kmong_other';
    }
    var id = '';
    if (brand === 'latpeed') {
      var m = /\/products\/([A-Za-z0-9_-]+)/i.exec(url.pathname);
      id = m ? m[1] : '';
    } else {
      id = lastSegment(url.pathname);
    }
    var key = id.toLowerCase();
    return PRODUCTS[key] || (key ? brand + '_' + key : brand);
  }

  // 링크가 화면 어디에 있는지. 페이지마다 마크업이 달라도 네 값 중 하나로는 떨어지게 합니다.
  var POS_RESULT = '#results, #shiftResults, .receipt';
  var POS_BOTTOM = '.bk-rel, .bk-rel-card--buy, footer, .foot, .page-foot, .fl, .bk-foot';
  var POS_HERO = 'header, .hero, .bk-bar, .top, .head';
  function ctaPosition(a) {
    var explicit = a.getAttribute('data-cta-pos') || a.getAttribute('data-cta');
    if (explicit) return explicit.trim().toLowerCase();
    if (!a.closest) return 'inline';
    if (a.closest(POS_RESULT)) return 'result';
    if (a.closest(POS_BOTTOM)) return 'bottom';
    if (a.closest(POS_HERO)) return 'hero';
    return 'inline';
  }

  function anchorFrom(node) {
    while (node && node.nodeType === 1) {
      if (node.tagName === 'A' && node.getAttribute('href')) return node;
      node = node.parentNode;
    }
    return null;
  }

  function onClick(e) {
    if (e.button > 1) return; // 오른쪽 버튼(메뉴)은 이탈 클릭이 아님
    var a = anchorFrom(e.target);
    if (!a) return;
    if (a.hasAttribute('download')) return;
    var url;
    try { url = new URL(a.getAttribute('href'), location.href); } catch (err) { return; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    var host = url.hostname.toLowerCase();
    var domain = trackedDomain(host);
    if (!domain) return;
    var brand = BRANDS[domain];
    var utm = 'none';
    try { utm = url.searchParams.get('utm_medium') || 'none'; } catch (err) {}
    var key = productKey(url, brand);
    var itemId = productCode(url, brand);
    var itemName = PRODUCT_NAMES[key] || PRODUCT_NAMES[String(itemId).toLowerCase()] || key;
    // 쿼리·해시를 뺀 목적지 주소만 남깁니다(UTM·토큰·개인정보 제외).
    var linkUrl = url.origin + url.pathname;
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'cta_click', {
          page: location.pathname,
          product: key,
          utm_medium: utm,
          link_domain: domain,
          cta_pos: ctaPosition(a),
          item_id: itemId,
          item_name: itemName,
          link_url: linkUrl,
          transport_type: 'beacon'
        });
      }
    } catch (err) {}
  }

  // 캡처 단계: 페이지 스크립트가 stopPropagation을 걸어도 클릭을 놓치지 않습니다.
  document.addEventListener('click', onClick, true);
})();
