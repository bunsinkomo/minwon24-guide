// Built-in minimal gateway page served by the Worker at `/`.
// It exists only so an external PC can complete the OTP flow (and read/post Issue #3 comments)
// with zero GitHub credentials in the browser. The real pickle-room integration is a later,
// separately approved change and is NOT part of this directory.

export const APP_HTML = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>AI 오피스 · 일회용 코드 접속</title>
<link rel="stylesheet" href="/app.css">
</head>
<body>
<main>
  <header>
    <h1>AI 오피스</h1>
    <p class="sub">외부 PC용 일회용 코드 접속 · GitHub 토큰은 브라우저에 저장되지 않습니다</p>
  </header>

  <section id="loginView" hidden>
    <form id="redeemForm" autocomplete="off">
      <label for="codeInput">일회용 코드 (8자리)</label>
      <input id="codeInput" name="code" type="text" inputmode="text" maxlength="8" minlength="8"
             autocomplete="off" autocapitalize="characters" spellcheck="false" required>
      <button type="submit" id="redeemBtn">접속</button>
    </form>
    <p id="loginMsg" class="msg" role="status"></p>
  </section>

  <section id="roomView" hidden>
    <div class="bar">
      <span id="sessionInfo" class="msg"></span>
      <button type="button" id="refreshBtn">새로고침</button>
      <button type="button" id="logoutBtn">로그아웃</button>
    </div>
    <div id="comments" class="comments" aria-live="polite"></div>
    <form id="postForm">
      <label for="postInput">댓글 (Issue #3)</label>
      <textarea id="postInput" rows="4" maxlength="65000" required></textarea>
      <button type="submit" id="postBtn">보내기</button>
    </form>
    <p id="roomMsg" class="msg" role="status"></p>
  </section>
</main>
<script src="/app.js" defer></script>
</body>
</html>
`;

export const APP_CSS = `:root { color-scheme: light dark; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
* { box-sizing: border-box; }
body { margin: 0; background: #0f1115; color: #e8eaed; }
main { max-width: 760px; margin: 0 auto; padding: 16px; }
header h1 { font-size: 20px; margin: 8px 0 4px; }
.sub { margin: 0 0 16px; font-size: 13px; color: #9aa0a6; }
label { display: block; font-size: 13px; margin: 0 0 6px; color: #c9cdd2; }
input[type="text"], textarea { width: 100%; padding: 10px 12px; font-size: 16px; border-radius: 8px; border: 1px solid #3c4043; background: #1b1e24; color: inherit; }
input#codeInput { letter-spacing: 4px; text-transform: uppercase; font-family: ui-monospace, monospace; }
button { padding: 10px 14px; font-size: 14px; border-radius: 8px; border: 1px solid #3c4043; background: #20242c; color: inherit; cursor: pointer; }
button[type="submit"], #redeemBtn { background: #2d6cdf; border-color: #2d6cdf; color: #fff; }
button:disabled { opacity: .5; cursor: default; }
#redeemForm { display: grid; gap: 10px; }
.msg { min-height: 20px; font-size: 13px; color: #9aa0a6; margin: 8px 0 0; }
.bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 10px; }
.bar .msg { flex: 1 1 200px; margin: 0; }
.comments { display: grid; gap: 8px; max-height: 55vh; overflow-y: auto; padding: 4px 2px; }
.comment { border: 1px solid #2a2e36; border-radius: 8px; padding: 10px 12px; background: #15181e; }
.comment .meta { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: #9aa0a6; margin-bottom: 6px; }
.comment .meta strong { color: #8ab4f8; font-weight: 600; }
.comment .body { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 14px; line-height: 1.5; }
#postForm { display: grid; gap: 8px; margin-top: 14px; }
`;

export const APP_JS = `(function () {
  'use strict';

  function byId(id) { return document.getElementById(id); }

  function api(path, opts) {
    opts = opts || {};
    var headers = {};
    var init = { method: opts.method || 'GET', credentials: 'same-origin', cache: 'no-store', headers: headers };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    return fetch(path, init).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        return { status: res.status, ok: res.ok, data: data };
      });
    }).catch(function () {
      return { status: 0, ok: false, data: null };
    });
  }

  function setMsg(el, text) { el.textContent = text || ''; }

  function fmtTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try {
      return d.toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  }

  function enterLogin() {
    byId('roomView').hidden = true;
    byId('loginView').hidden = false;
    byId('comments').textContent = '';
    stopTimer();
  }

  function enterRoom(expiresAt) {
    byId('loginView').hidden = true;
    byId('roomView').hidden = false;
    setMsg(byId('sessionInfo'), expiresAt ? '인증됨 · 만료 ' + fmtTime(expiresAt) : '인증됨');
    loadComments();
    startTimer();
  }

  function renderComment(c) {
    var item = document.createElement('article');
    item.className = 'comment';
    var meta = document.createElement('div');
    meta.className = 'meta';
    var who = document.createElement('strong');
    who.textContent = (c && c.user && c.user.login) ? '@' + c.user.login : '@unknown';
    var when = document.createElement('time');
    when.textContent = fmtTime(c && c.created_at);
    meta.appendChild(who);
    meta.appendChild(when);
    var body = document.createElement('div');
    body.className = 'body';
    body.textContent = (c && typeof c.body === 'string') ? c.body : '';
    item.appendChild(meta);
    item.appendChild(body);
    return item;
  }

  function loadComments() {
    var box = byId('comments');
    setMsg(byId('roomMsg'), '불러오는 중…');
    return api('/api/issue/comments?per_page=20&page=1').then(function (r) {
      if (r.status === 401) { enterLogin(); return; }
      if (!r.ok || !r.data || !r.data.ok) { setMsg(byId('roomMsg'), '댓글을 불러오지 못했어요.'); return; }
      var comments = r.data.comments || [];
      var last = r.data.last_page;
      if (typeof last === 'number' && last > 1) {
        return api('/api/issue/comments?per_page=20&page=' + encodeURIComponent(String(last))).then(function (r2) {
          if (r2.ok && r2.data && r2.data.ok) comments = r2.data.comments || [];
          paint(comments);
        });
      }
      paint(comments);
    });
  }

  function paint(comments) {
    var box = byId('comments');
    box.textContent = '';
    if (!comments.length) { setMsg(byId('roomMsg'), '댓글이 없어요.'); return; }
    for (var i = 0; i < comments.length; i++) box.appendChild(renderComment(comments[i]));
    setMsg(byId('roomMsg'), '최근 댓글 ' + comments.length + '건 · ' + fmtTime(new Date().toISOString()) + ' 갱신');
    box.scrollTop = box.scrollHeight;
  }

  var timer = null;
  function startTimer() {
    stopTimer();
    timer = setInterval(function () {
      if (!document.hidden && !byId('roomView').hidden) loadComments();
    }, 20000);
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function onRedeem(ev) {
    ev.preventDefault();
    var input = byId('codeInput');
    var code = String(input.value || '').trim().toUpperCase();
    setMsg(byId('loginMsg'), '');
    if (code.length !== 8) { setMsg(byId('loginMsg'), '8자리 코드를 입력해 주세요.'); return; }
    byId('redeemBtn').disabled = true;
    api('/auth/redeem', { method: 'POST', body: { code: code } }).then(function (r) {
      byId('redeemBtn').disabled = false;
      if (r.ok && r.data && r.data.authenticated) {
        input.value = '';
        enterRoom(r.data.expires_at);
      } else if (r.status === 429) {
        setMsg(byId('loginMsg'), '시도가 너무 많아요. 잠시 후 다시 시도해 주세요.');
      } else if (r.status === 401) {
        setMsg(byId('loginMsg'), '코드가 올바르지 않거나 만료됐어요.');
        input.value = '';
      } else {
        setMsg(byId('loginMsg'), '지금은 접속할 수 없어요. 잠시 후 다시 시도해 주세요.');
      }
    });
  }

  function onPost(ev) {
    ev.preventDefault();
    var ta = byId('postInput');
    var text = String(ta.value || '').trim();
    if (!text) return;
    byId('postBtn').disabled = true;
    api('/api/issue/comments', { method: 'POST', body: { body: text } }).then(function (r) {
      byId('postBtn').disabled = false;
      if (r.status === 401) { enterLogin(); return; }
      if (r.ok) { ta.value = ''; loadComments(); }
      else if (r.status === 429) { setMsg(byId('roomMsg'), '요청이 많아요. 잠시 후 다시 시도해 주세요.'); }
      else { setMsg(byId('roomMsg'), '댓글을 보내지 못했어요.'); }
    });
  }

  function onLogout() {
    api('/auth/logout', { method: 'POST', body: {} }).then(function () {
      enterLogin();
      setMsg(byId('loginMsg'), '로그아웃했습니다.');
    });
  }

  function checkSession() {
    return api('/auth/session').then(function (r) {
      if (r.ok && r.data && r.data.authenticated) enterRoom(r.data.expires_at);
      else enterLogin();
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('redeemForm').addEventListener('submit', onRedeem);
    byId('postForm').addEventListener('submit', onPost);
    byId('logoutBtn').addEventListener('click', onLogout);
    byId('refreshBtn').addEventListener('click', function () { loadComments(); });
    byId('codeInput').addEventListener('input', function () {
      this.value = String(this.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    });
    checkSession();
  });
})();
`;
