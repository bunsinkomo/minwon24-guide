/* bykosh.com — Google Analytics 4 (gtag.js) 초기화. CSP가 엄격한 페이지에서도 인라인 스크립트 없이 동작하도록 외부 파일로 둡니다. */
window.dataLayer = window.dataLayer || [];
function gtag() { window.dataLayer.push(arguments); }
gtag('js', new Date());
gtag('config', 'G-7GNNSLXB5Q');

/* ── Threads 유입 계측 (2026-12-16) ──
   신규 Threads 계정(@money.zip)의 링크에는 utm_source=threads_kolab 가 붙습니다.
   세션당 1회만 보내 '어느 세션이 Threads에서 시작됐는지'를 셉니다(새로고침·페이지 이동으로
   부풀지 않게 sessionStorage로 한 번만 잡고, 저장이 막힌 브라우저에서는 그냥 보냅니다).
   파라미터: utm_campaign · utm_content · page_path */
(function () {
  var THREADS_SRC = 'threads_kolab';
  var q;
  try { q = new URLSearchParams(location.search); } catch (err) { return; }
  if (q.get('utm_source') !== THREADS_SRC) return;
  try {
    if (sessionStorage.getItem('bk_threads_landing')) return;
    sessionStorage.setItem('bk_threads_landing', '1');
  } catch (err) {}
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'threads_landing', {
        utm_campaign: q.get('utm_campaign') || 'none',
        utm_content: q.get('utm_content') || 'none',
        page_path: location.pathname,
        transport_type: 'beacon'
      });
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

/* ── 외부 결제 링크 cta_click 계측 (2026-12-14) ──
   래피드(latpeed.com)·검프로드(gumroad.com)·쿠팡 파트너스(link.coupang.com)로 나가는 클릭을
   문서 단위 위임 리스너 1개로 잡습니다. 페이지마다 코드를 심지 않으므로 버튼 id·클래스가 바뀌어도
   누락되지 않고, 리스너가 하나뿐이라 같은 클릭이 두 번 발송되지 않습니다.
   보내는 값은 링크 주소에서만 뽑습니다 — 입력값·개인정보는 보내지 않습니다.
   파라미터: page(location.pathname) · product(상품 키) · utm_medium(href 쿼리, 없으면 none) · link_domain(호스트) · cta_pos(링크 위치)

   cta_pos(2026-12-14 추가): 같은 상품이라도 화면 어디를 눌러 나갔는지 비교하려고 넣었습니다.
   값은 hero / result / bottom / inline 넷 — 링크에 data-cta-pos(또는 data-cta)가 있으면 그 값을,
   없으면 DOM 자리로 추정합니다(결과 영역 → result, 하단 연관 카드·푸터 → bottom, 상단·히어로 → hero, 나머지 inline). */
(function () {
  var BRANDS = {
    'latpeed.com': 'latpeed',
    'gumroad.com': 'gumroad',
    'link.coupang.com': 'coupang'
  };
  // 상품 키: 판매 페이지 상품 ID·주소 조각 → GA4 보고서에서 바로 읽히는 짧은 이름
  var PRODUCTS = {
    'mdcw2': 'sheet_6900',                  // 급여 정산 시트 6,900원
    'xe8v0': 'ai_office_12900',             // AI 오피스 구축 키트 12,900원
    'ruhmh': 'nz_wh_notion',                // 2027 뉴질랜드 워홀 노션 템플릿
    'korea-working-holiday-2027': 'wh_guide_1490'  // 워홀 가이드 $14.90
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

  function productKey(url, brand) {
    if (brand === 'coupang') return 'coupang_deal';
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
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'cta_click', {
          page: location.pathname,
          product: productKey(url, brand),
          utm_medium: utm,
          link_domain: domain,
          cta_pos: ctaPosition(a),
          transport_type: 'beacon'
        });
      }
    } catch (err) {}
  }

  // 캡처 단계: 페이지 스크립트가 stopPropagation을 걸어도 클릭을 놓치지 않습니다.
  document.addEventListener('click', onClick, true);
})();
