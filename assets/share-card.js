/* bykosh.com — 계산 결과 공유 카드 (2026-12-16)
   /juhyu-calculator/ · /refund-calculator/ 의 「결과 카드 저장」 버튼이
   브라우저 안에서 1080×1350 PNG를 만들고, 모바일은 공유 시트, 나머지는 다운로드로 넘깁니다.

   원칙
   - 외부 폰트·이미지를 쓰지 않습니다(네트워크·CORS·오프라인 안전). 시스템 폰트로만 그립니다.
   - 카드에 담는 값은 화면에 이미 보이는 계산 결과뿐입니다. 이름·연락처·이메일 같은 개인정보는
     읽지도, 그리지도 않습니다.
   - 계측은 ga.js가 버튼의 data-share-card 값을 읽어 share_card 이벤트로 보냅니다.
     (이 파일은 GA4에 직접 의존하지 않습니다.) */
(function () {
  'use strict';

  var W = 1080, H = 1350, PAD = 76;
  var RIGHT = W - PAD;
  var FONT = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","Segoe UI","Helvetica Neue",Arial,sans-serif';
  var COLOR = {
    ink: '#191F28', gray: '#5F6A78', line: '#E5E8EB',
    blue: '#1B64DA',
    yes: '#00754A', yesBg: '#E5F8F0',
    no: '#B3261E', noBg: '#FDECEE',
    warn: '#8A4B00', warnBg: '#FFF4E5'
  };

  /* ── 화면 값 읽기 ───────────────────────────────────── */
  function el(id) { return document.getElementById(id); }
  function txt(id) {
    var n = el(id);
    return n ? String(n.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }
  function hasClass(id, name) {
    var n = el(id);
    return !!(n && (' ' + String(n.className || '') + ' ').indexOf(' ' + name + ' ') >= 0);
  }
  function won(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function todayKST() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    return d.getUTCFullYear() + '.' + pad2(d.getUTCMonth() + 1) + '.' + pad2(d.getUTCDate());
  }

  /* ── 카드 내용: 페이지별 구성 ────────────────────────── */
  var BUILDERS = {
    /* /juhyu-calculator/ 간편 계산 */
    juhyu_simple: function () {
      var hours = txt('weekcalc');
      var wageInput = el('hourly');
      var wage = parseFloat(String(wageInput ? wageInput.value : '').replace(/[^0-9.]/g, ''));
      var tone = hasClass('holidayStatus', 'yes') ? 'yes' : hasClass('holidayStatus', 'no') ? 'no' : 'warn';
      return {
        kicker: '주휴수당 계산기',
        title: (hours ? hours + ' · ' : '') + '시급 ' + (isFinite(wage) ? won(wage) : '—') + '원',
        label: txt('receiptTitle') || '월 예상 실수령액',
        big: txt('netMonth') + '원',
        sub: txt('netWeekLabel'),
        verdict: txt('holidayStatus'),
        tone: tone,
        rows: [
          { k: '세전 월급', v: txt('grossMonth') },
          { k: '공제액', v: txt('deductMonth') },
          { k: '주휴수당 (월 환산)', v: txt('holidayMonth') },
          { k: '주휴 포함 실질 시급', v: txt('realWage') }
        ],
        basis: txt('basisLine'),
        note: '예시 계산 · 근로계약 방식과 개근 여부에 따라 달라집니다',
        url: 'bykosh.com/juhyu-calculator'
      };
    },

    /* /juhyu-calculator/ 요일별 교대 */
    juhyu_shift: function () {
      return {
        kicker: '주휴수당 계산기 · 요일별 교대',
        title: '요일별 실근무 합계',
        label: '주 실근무 합계',
        big: txt('shiftBig'),
        sub: txt('shiftSub'),
        verdict: '주휴수당은 소정근로시간·개근으로 따로 판정합니다',
        tone: 'warn',
        rows: [
          { k: '주 기본급', v: txt('shiftBaseWeek') },
          { k: '월 환산 (× 4.345주)', v: txt('shiftBaseMonth') },
          { k: '3.3% 원천징수 실수령', v: txt('shiftNet33') }
        ],
        basis: txt('shiftBasis'),
        note: '예시 계산 · 주휴수당·야간가산은 넣지 않았습니다',
        url: 'bykosh.com/juhyu-calculator'
      };
    },

    /* /refund-calculator/ 월세 세액공제 */
    refund_rent: function () {
      var rate = txt('rRate');
      var zero = hasClass('rentOut', 'zero');
      var tone = rate === '대상 아님' ? 'no' : zero ? 'warn' : 'yes';
      return {
        kicker: '환급 계산기 · 월세 세액공제',
        title: rate === '대상 아님' ? '월세 세액공제' : '월세 세액공제 ' + rate,
        label: '예상 세액공제 (2025년 귀속)',
        big: txt('rentCredit') + '원',
        sub: txt('rentSub'),
        verdict: rate === '대상 아님'
          ? '✕ 공제 대상 아님 — 총급여 8,000만 원 초과'
          : zero ? '요건 미충족 — 무주택 세대주·전입신고 확인'
            : '✓ 공제 대상 — 공제율 ' + rate,
        tone: tone,
        rows: [
          { k: '월 평균 세금 감소', v: txt('rentMonthly') },
          { k: '12개월 낼 때', v: txt('rentYear') },
          { k: '공제 대상 월세', v: txt('rentBase') },
          { k: '실부담 월세', v: txt('rentNet') }
        ],
        basis: '2025년 귀속 · 연 한도 1,000만 원 · 무주택 세대주·전입신고·85㎡ 이하',
        note: '예시 계산 · 낼 세금이 공제액보다 적으면 0원에서 멈춥니다',
        url: 'bykosh.com/refund-calculator'
      };
    },

    /* /refund-calculator/ 알바 3.3% 환급 */
    refund_tax: function () {
      var plus = hasClass('taxOut', 'plus');
      var zero = hasClass('taxOut', 'zero');
      return {
        kicker: '환급 계산기 · 3.3% 원천징수',
        title: '3.3% 원천징수 정산',
        label: txt('taxLabel') || '예상 환급액',
        big: txt('taxTotal') + '원',
        sub: txt('taxSub'),
        verdict: plus ? '✕ 추가 납부 — 5월에 더 낼 세금'
          : zero ? '정산 결과 0원 — 더 낼 세금도 돌려받을 돈도 없습니다'
            : '✓ 환급 대상 — 5월 종합소득세 정산',
        tone: plus ? 'no' : zero ? 'warn' : 'yes',
        rows: [
          { k: txt('k1') || '소득세', v: txt('taxRefundI') },
          { k: txt('k2') || '지방소득세', v: txt('taxRefundL') },
          { k: '결정세액 (소득세)', v: txt('taxDecided') },
          { k: '수입 대비 정산률', v: txt('taxRatio') }
        ],
        basis: '2025년 귀속 세율 · 국세청 고시 제2026-14호 단순경비율 · 기본공제 본인 1명',
        note: '예시 계산 · 다른 소득과 부양가족에 따라 달라집니다',
        url: 'bykosh.com/refund-calculator'
      };
    }
  };

  /* ── 그리기 도구 ────────────────────────────────────── */
  function setFont(ctx, size, weight) {
    ctx.font = (weight || 400) + ' ' + size + 'px ' + FONT;
  }
  function fitSize(ctx, text, maxW, size, weight, minSize) {
    var s = size;
    while (s > (minSize || 18)) {
      setFont(ctx, s, weight);
      if (ctx.measureText(text).width <= maxW) return s;
      s -= 2;
    }
    setFont(ctx, s, weight);
    return s;
  }
  function clipText(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    var t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }
  function wrapText(ctx, text, maxW, maxLines) {
    var words = String(text || '').split(' ');
    var lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var next = cur ? cur + ' ' + words[i] : words[i];
      if (ctx.measureText(next).width <= maxW) {
        cur = next;
      } else {
        if (cur) lines.push(cur);
        cur = words[i];
        if (lines.length === maxLines - 1) {
          var rest = words.slice(i).join(' ');
          lines.push(clipText(ctx, rest, maxW));
          return lines;
        }
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, maxLines);
  }
  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, rr);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /* ── 카드 렌더 (1080×1350) ──────────────────────────── */
  function draw(d) {
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    var maxW = RIGHT - PAD;

    /* 배경 */
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    var band = ctx.createLinearGradient(0, 0, W, 0);
    band.addColorStop(0, '#3182F6');
    band.addColorStop(1, '#1553C4');
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, W, 16);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    /* 머리글 */
    setFont(ctx, 30, 700);
    ctx.fillStyle = COLOR.blue;
    ctx.fillText(clipText(ctx, d.kicker, maxW), PAD, 118);

    /* 제목 (최대 2줄) */
    setFont(ctx, 54, 800);
    var titleLines = wrapText(ctx, d.title, maxW, 2);
    ctx.fillStyle = COLOR.ink;
    for (var i = 0; i < titleLines.length; i++) {
      ctx.fillText(titleLines[i], PAD, 192 + i * 66);
    }
    var y = 192 + (titleLines.length - 1) * 66;

    /* 큰 숫자 */
    y += 104;
    setFont(ctx, 30, 600);
    ctx.fillStyle = COLOR.gray;
    ctx.fillText(clipText(ctx, d.label, maxW), PAD, y);

    y += 122;
    var bigSize = fitSize(ctx, d.big, maxW, 104, 800, 52);
    setFont(ctx, bigSize, 800);
    ctx.fillStyle = COLOR.ink;
    ctx.fillText(d.big, PAD, y);

    y += 58;
    setFont(ctx, 27, 500);
    ctx.fillStyle = COLOR.gray;
    ctx.fillText(clipText(ctx, d.sub, maxW), PAD, y);

    /* 판정 배지 */
    var tone = COLOR[d.tone] ? d.tone : 'warn';
    setFont(ctx, 32, 800);
    var vText = clipText(ctx, d.verdict, maxW - 64);
    var vW = Math.min(maxW, ctx.measureText(vText).width + 68);
    var pillTop = y + 22;
    roundRect(ctx, PAD, pillTop, vW, 82, 41);
    ctx.fillStyle = COLOR[tone + 'Bg'];
    ctx.fill();
    ctx.fillStyle = COLOR[tone];
    ctx.fillText(vText, PAD + 34, pillTop + 54);

    /* 구분선 없이 바로 요약 줄로 — 줄마다 위에 간격선을 그립니다 */

    /* 요약 줄 — 마지막 줄을 고정해 두면 줄 수가 달라도 아래 여백이 유지됩니다 */
    var rows = (d.rows || []).filter(function (r) { return r && r.k && r.v; }).slice(0, 5);
    var bottomY = 1028;
    var step = Math.min(140, (bottomY - (pillTop + 150)) / Math.max(1, rows.length));
    var startY = bottomY - (rows.length - 1) * step;
    for (var r = 0; r < rows.length; r++) {
      var ry = startY + r * step;
      ctx.fillStyle = COLOR.line;
      ctx.fillRect(PAD, ry - Math.min(58, step * 0.55), maxW, 2);
      setFont(ctx, 34, 800);
      var valW = Math.min(460, ctx.measureText(rows[r].v).width);
      var labelMax = maxW - valW - 24;
      var lSize = fitSize(ctx, rows[r].k, labelMax, 30, 600, 20);
      setFont(ctx, lSize, 600);
      ctx.fillStyle = COLOR.gray;
      ctx.fillText(clipText(ctx, rows[r].k, labelMax), PAD, ry);

      var vSize = fitSize(ctx, rows[r].v, 460, 34, 800, 22);
      setFont(ctx, vSize, 800);
      ctx.fillStyle = COLOR.ink;
      ctx.textAlign = 'right';
      ctx.fillText(rows[r].v, RIGHT, ry);
      ctx.textAlign = 'left';
    }

    /* 기준·출처 */
    setFont(ctx, 25, 500);
    ctx.fillStyle = COLOR.gray;
    var basisLines = wrapText(ctx, d.basis || '', maxW, 2);
    for (var b = 0; b < basisLines.length; b++) {
      ctx.fillText(basisLines[b], PAD, 1140 + b * 38);
    }
    setFont(ctx, 24, 500);
    ctx.fillStyle = COLOR.gray;
    ctx.fillText(clipText(ctx, d.note, maxW), PAD, basisLines.length > 1 ? 1226 : 1206);

    /* 워터마크 */
    ctx.fillStyle = '#F5F8FC';
    ctx.fillRect(0, 1256, W, H - 1256);
    setFont(ctx, 34, 800);
    ctx.fillStyle = COLOR.blue;
    ctx.fillText('bykosh.com', PAD, 1318);
    var brandW = ctx.measureText('bykosh.com').width;
    setFont(ctx, 26, 600);
    ctx.fillStyle = COLOR.gray;
    ctx.fillText(String(d.url || '').replace('bykosh.com', ''), PAD + brandW + 14, 1316);
    setFont(ctx, 24, 600);
    ctx.textAlign = 'right';
    ctx.fillText(todayKST() + ' 기준', RIGHT, 1316);
    ctx.textAlign = 'left';

    return canvas;
  }

  /* ── 저장·공유 ─────────────────────────────────────── */
  function blobFromCanvas(canvas) {
    /* toBlob은 비동기라 iOS 공유 시트의 사용자 제스처가 끊길 수 있어 dataURL로 동기 변환합니다. */
    var url = canvas.toDataURL('image/png');
    var bin = atob(url.split(',')[1]);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'image/png' });
  }
  function fileName(type) {
    return 'bykosh-' + String(type || 'calc').replace(/_/g, '-') + '-' + todayKST().replace(/\./g, '') + '.png';
  }
  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
  }
  function say(node, text, isError) {
    if (!node) return;
    node.hidden = false;
    node.textContent = text;
    node.className = 'share-msg' + (isError ? ' err' : '');
    clearTimeout(node._timer);
    node._timer = setTimeout(function () {
      node.hidden = true;
      node.textContent = '';
    }, 5000);
  }

  function onButton(btn) {
    var type = (btn.getAttribute('data-share-card') || '').trim();
    var build = BUILDERS[type];
    var msg = document.querySelector('[data-share-msg="' + type + '"]');
    if (!build) return;

    var data, canvas, blob;
    try {
      data = build();
    } catch (e) {
      say(msg, '카드를 만들지 못했습니다. 화면 캡처를 이용해 주세요.', true);
      return;
    }
    try {
      canvas = draw(data);
    } catch (e) {
      canvas = null;
    }
    if (!canvas) {
      say(msg, '이 브라우저에서는 카드 저장이 안 됩니다. 화면 캡처를 이용해 주세요.', true);
      return;
    }
    try {
      blob = blobFromCanvas(canvas);
    } catch (e) {
      say(msg, '이 브라우저에서는 카드 저장이 안 됩니다. 화면 캡처를 이용해 주세요.', true);
      return;
    }

    var name = fileName(type);
    var file = null;
    try {
      file = new File([blob], name, { type: 'image/png' });
    } catch (e) {
      file = null;
    }

    var nav = window.navigator;
    if (file && nav && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
      nav.share({
        files: [file],
        title: '내 계산 결과',
        text: 'bykosh.com 계산기로 계산한 결과입니다.'
      }).then(function () {
        say(msg, '공유 창을 열었습니다.');
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        download(blob, name);
        say(msg, '카드를 저장했습니다 (PNG 파일).');
      });
      return;
    }

    download(blob, name);
    say(msg, '카드를 저장했습니다 (PNG 파일).');
  }

  function init() {
    var btns = document.querySelectorAll('[data-share-card]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () { onButton(this); });
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
