/* bykosh.com — 계산 결과 요약 복사 (2026-12-27)
   결과 바로 아래 「결과 요약 복사」 버튼([data-result-copy])을 누르면 화면에 이미 보이는
   결과 영역(.receipt)의 글자를 그대로 클립보드에 복사합니다.

   원칙
   - 외부 전송·저장 없음. 화면에 보이는 계산 결과 글자만 읽습니다(입력칸·개인정보를 새로 읽지 않음).
   - 클립보드 API(navigator.clipboard)가 막힌 브라우저는 textarea + execCommand 로 대체합니다.
   - 버튼은 HTML에서 hidden 으로 두고 이 스크립트가 실행된 페이지에서만 보이게 합니다(스크립트가
     안 도는 환경에서 누를 수 없는 버튼이 보이지 않게).
   - 계측: ga.js 의 gtag 가 있으면 result_copy 이벤트(page_path · calc_type)를 보냅니다.
   - 붙는 곳: assets/site-kit.css 의 .bk-next 블록 안. 클린 모드(내부 링크만)에서 동작합니다. */
(function () {
  'use strict';

  function findReceipt(btn) {
    var sel = (btn.getAttribute('data-result-copy') || '').trim();
    var el = null;
    if (sel && sel !== 'prev') {
      try { el = document.querySelector(sel); } catch (e) { el = null; }
    }
    if (!el) {
      var box = btn.closest ? btn.closest('.bk-next') : null;
      var prev = box ? box.previousElementSibling : null;
      while (prev && !(prev.classList && prev.classList.contains('receipt'))) {
        prev = prev.previousElementSibling;
      }
      el = prev;
    }
    if (!el) {
      var list = document.querySelectorAll('.receipt');
      for (var i = 0; i < list.length; i++) {
        if (list[i].offsetParent !== null) { el = list[i]; break; }
      }
    }
    return el;
  }

  function summary(el) {
    var h1 = document.querySelector('h1');
    var title = h1 ? String(h1.textContent || '').replace(/\s+/g, ' ').trim() : document.title;
    var raw = String(el.innerText || el.textContent || '');
    var lines = raw.split(/\n+/).map(function (s) {
      return s.replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
    var out = ['[bykosh.com 계산 결과] ' + title, ''];
    for (var i = 0; i < lines.length; i++) out.push(lines[i]);
    out.push('', 'bykosh.com' + location.pathname);
    return out.join('\n');
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    var ok = false;
    try { ta.select(); ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function flash(msgEl, ok) {
    if (!msgEl) return;
    msgEl.textContent = ok
      ? '결과 요약을 복사했습니다. 메시지·메모에 붙여 넣어 보세요.'
      : '복사에 실패했습니다. 화면의 결과를 길게 눌러 복사해 주세요.';
    clearTimeout(msgEl._t);
    msgEl._t = setTimeout(function () { msgEl.textContent = ''; }, 2600);
  }

  function track(btn) {
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'result_copy', {
          page_path: location.pathname,
          calc_type: (btn.getAttribute('data-copy-type') || 'none').trim()
        });
      }
    } catch (err) {}
  }

  function onClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-result-copy]') : null;
    if (!btn) return;
    var receipt = findReceipt(btn);
    if (!receipt) return;
    var text = summary(receipt);
    var box = btn.closest('.bk-next');
    var msgEl = box ? box.querySelector('[data-result-copy-msg]') : null;

    function done(ok) {
      flash(msgEl, ok);
      if (ok) track(btn);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { done(true); },
        function () { done(fallbackCopy(text)); }
      );
    } else {
      done(fallbackCopy(text));
    }
  }

  function init() {
    var btns = document.querySelectorAll('[data-result-copy]');
    for (var i = 0; i < btns.length; i++) btns[i].hidden = false;
    document.addEventListener('click', onClick, false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
