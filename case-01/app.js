/* ==========================================================================
   bykosh.com — FILE 01: 1998년 동백 사진관의 8번째 필름
   v1.0 앱 로직 (2026-12-18 · 팀 산출물 4건 통합)

   · 시나리오·정답 데이터는 case01-data.js (window.CASE01_DATA) 에만 있음.
   · 저장: localStorage('bk_case01_v1', v:2) — 서버·로그인 없음.
   · 소리: Web Audio API 합성 3종(셔터·삐삐·틱), 외부 음원 0, 음소거 토글.
   · 계측(코비 #7830019376 명세): app.js 가 5종을 직접 1회씩 발송하고
     ga.js 는 수정하지 않음. 공유 버튼에는 data-share-card 대신 data-game-share 사용.
       game_start      { game_id, page_path }
       clue_first      { game_id, page_path, elapsed_sec }
       game_clear      { game_id, page_path, grade, play_style, duration_sec, attempts }
       share_card      { game_id, page_path, grade, play_style, duration_sec, attempts, share_channel }
       share_link_open { game_id, page_path, utm_source, utm_campaign, utm_content, transport_type }
   ========================================================================== */
(function () {
  'use strict';

  var D = window.CASE01_DATA;
  if (!D) return;

  var STORAGE_KEY = 'bk_case01_v1';
  var STATE_VERSION = 2;
  var SHARE_OPEN_KEY = 'bk_game_share_open_file01';
  var CLUES = D.clues || [];
  var CLUE_MAP = {};
  for (var ci = 0; ci < CLUES.length; ci++) CLUE_MAP[CLUES[ci].id] = CLUES[ci];
  var SLOT_MAP = {};
  for (var si = 0; si < D.timeline.slots.length; si++) SLOT_MAP[D.timeline.slots[si].id] = D.timeline.slots[si];
  var LOC_MAP = {};
  for (var li = 0; li < D.locations.length; li++) LOC_MAP[D.locations[li].id] = D.locations[li];
  var SUSPECT_MAP = {};
  for (var xi = 0; xi < D.suspects.length; xi++) SUSPECT_MAP[D.suspects[xi].id] = D.suspects[xi];
  var CONTRA_MAP = {};
  for (var qi = 0; qi < D.contradictions.length; qi++) CONTRA_MAP[D.contradictions[qi].id] = D.contradictions[qi];

  var MAX_CONTRA = 3;

  /* ── 유틸 ─────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function fmtTime(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var m = Math.floor(total / 60), s = total % 60;
    return pad2(m) + ':' + pad2(s);
  }
  function pagePath() {
    return (window.location && window.location.pathname) || D.meta.pagePath;
  }
  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (e) { /* 계측 실패가 게임을 멈추지 않게 */ }
  }
  function intSec(ms) { return Math.max(0, Math.round((ms || 0) / 1000)); }

  /* ── 상태 ─────────────────────────────────────────────── */
  function defaultTimeline() {
    var t = {};
    for (var i = 0; i < D.timeline.slots.length; i++) t[D.timeline.slots[i].id] = null;
    return t;
  }
  function defaultState() {
    return {
      v: STATE_VERSION,
      started: false,
      gameStartSent: false,
      clueFirstSent: false,
      clearSent: false,
      runningSince: 0,
      elapsedMs: 0,
      ended: false,
      finalMs: 0,
      collected: [],
      pinned: [],
      notes: '',
      timeline: defaultTimeline(),
      timelineSolved: false,
      timelineAttempts: 0,
      accusations: 0,
      contradictionsHit: 0,
      solved: false,
      grade: '',
      styleTag: '',
      activeTab: 'field',
      muted: false,
      pick: { suspect: null, contra: [] }
    };
  }
  var S = defaultState();
  // 화면 일시 상태(저장하지 않음)
  var tlMsg = null;          // { ok:bool, correct:number }
  var sheetClueId = null;
  var pickerSlot = null;
  var shareSent = {};        // 엔딩 1회당 채널별 share_card 중복 클릭 가드
  var pendingConfirm = false;
  var awaitingResume = false; // 저장된 진행을 불러온 뒤 「이어하기」를 기다리는 상태(타이머 일시정지)

  function loadState() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || o.v !== STATE_VERSION) return;
      var base = defaultState();
      for (var k in base) {
        if (Object.prototype.hasOwnProperty.call(o, k) && o[k] !== null && typeof o[k] !== 'undefined') base[k] = o[k];
      }
      base.collected = Array.isArray(base.collected) ? base.collected.filter(function (id) { return !!CLUE_MAP[id]; }) : [];
      base.pinned = Array.isArray(base.pinned) ? base.pinned.filter(function (id) { return base.collected.indexOf(id) >= 0; }) : [];
      base.timeline = base.timeline && typeof base.timeline === 'object' ? base.timeline : defaultTimeline();
      for (var sid in SLOT_MAP) {
        if (base.timeline[sid] && base.collected.indexOf(base.timeline[sid]) < 0) base.timeline[sid] = null;
      }
      base.pick = base.pick && typeof base.pick === 'object' ? base.pick : { suspect: null, contra: [] };
      base.pick.suspect = (base.pick.suspect && SUSPECT_MAP[base.pick.suspect]) ? base.pick.suspect : null;
      base.pick.contra = Array.isArray(base.pick.contra) ? base.pick.contra.filter(function (id) { return !!CONTRA_MAP[id]; }).slice(0, MAX_CONTRA) : [];
      base.elapsedMs = Number(base.elapsedMs) || 0;
      base.finalMs = Number(base.finalMs) || 0;
      base.accusations = Number(base.accusations) || 0;
      base.timelineAttempts = Number(base.timelineAttempts) || 0;
      base.contradictionsHit = Number(base.contradictionsHit) || 0;
      base.notes = typeof base.notes === 'string' ? base.notes : '';
      base.muted = !!base.muted;
      base.runningSince = 0;
      S = base;
    } catch (e) { /* 저장값이 깨졌으면 새로 시작 */ }
  }
  function save() {
    try {
      // 진행 중이면 경과 시간을 elapsedMs 로 접어 넣고 기준 시각을 갱신
      if (S.started && !S.ended && S.runningSince) {
        var now = Date.now();
        S.elapsedMs += Math.max(0, now - S.runningSince);
        S.runningSince = now;
      }
      var out = {
        v: STATE_VERSION, started: S.started, gameStartSent: S.gameStartSent, clueFirstSent: S.clueFirstSent,
        clearSent: S.clearSent, elapsedMs: S.elapsedMs, ended: S.ended, finalMs: S.finalMs,
        collected: S.collected, pinned: S.pinned, notes: S.notes, timeline: S.timeline,
        timelineSolved: S.timelineSolved, timelineAttempts: S.timelineAttempts,
        accusations: S.accusations, contradictionsHit: S.contradictionsHit, solved: S.solved,
        grade: S.grade, styleTag: S.styleTag, activeTab: S.activeTab, muted: S.muted, pick: S.pick
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    } catch (e) { /* 저장 불가 브라우저에서도 플레이 가능 */ }
  }
  function currentMs() {
    if (S.ended) return S.finalMs || 0;
    if (!S.started) return 0;
    return S.elapsedMs + (S.runningSince ? Math.max(0, Date.now() - S.runningSince) : 0);
  }
  function foldTime() {
    if (S.started && !S.ended && S.runningSince) {
      var now = Date.now();
      S.elapsedMs += Math.max(0, now - S.runningSince);
      S.runningSince = now;
    }
  }
  function startTimer() {
    if (S.started) return;
    S.started = true;
    S.runningSince = Date.now();
    if (!S.gameStartSent) {
      S.gameStartSent = true;
      track('game_start', { game_id: D.meta.gameId, page_path: pagePath() });
    }
  }
  function hasSavedProgress() {
    return !!(S.started || S.collected.length || S.notes) && !S.ended;
  }

  /* ── Web Audio 합성 효과음 ────────────────────────────── */
  var SFX = (function () {
    var ctx = null;
    function getCtx() {
      if (ctx) return ctx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { ctx = null; }
      return ctx;
    }
    function noiseBurst(c, start, dur, gainVal, filterType, freq) {
      var len = Math.max(1, Math.floor(c.sampleRate * dur));
      var buf = c.createBuffer(1, len, c.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = c.createBufferSource();
      src.buffer = buf;
      var f = c.createBiquadFilter();
      f.type = filterType || 'bandpass';
      f.frequency.value = freq || 2400;
      var g = c.createGain();
      g.gain.setValueAtTime(gainVal, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.connect(f); f.connect(g); g.connect(c.destination);
      src.start(start);
    }
    function tone(c, type, freq, start, dur, gainVal, freqEnd) {
      var o = c.createOscillator();
      var g = c.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, start);
      if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, start + dur);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(gainVal, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      o.connect(g); g.connect(c.destination);
      o.start(start); o.stop(start + dur + 0.02);
    }
    var plays = {
      /* 셔터: 기계식 두 번의 '찰칵' + 짧은 노이즈 버스트 */
      shutter: function (c, t) {
        noiseBurst(c, t, 0.045, 0.5, 'bandpass', 2800);
        tone(c, 'triangle', 170, t, 0.04, 0.22, 90);
        noiseBurst(c, t + 0.075, 0.06, 0.42, 'bandpass', 2100);
        tone(c, 'triangle', 140, t + 0.075, 0.05, 0.18, 80);
      },
      /* 삐삐 비프음: 짧은 고음 3연타 */
      beep: function (c, t) {
        for (var i = 0; i < 3; i++) {
          tone(c, 'square', 1960, t + i * 0.11, 0.06, 0.13);
        }
      },
      /* 암실 타이머 틱: 짧고 단단한 기계음 두 번 */
      tick: function (c, t) {
        noiseBurst(c, t, 0.018, 0.32, 'highpass', 3200);
        tone(c, 'square', 880, t, 0.022, 0.09, 520);
        noiseBurst(c, t + 0.13, 0.014, 0.2, 'highpass', 2600);
      }
    };
    function play(name) {
      if (!name || S.muted) return;
      var c = getCtx();
      if (!c) return;
      try { if (c.state === 'suspended' && c.resume) c.resume(); } catch (e) {}
      var fn = plays[name];
      if (!fn) return;
      try { fn(c, c.currentTime + 0.01); } catch (e) { /* 소리는 실패해도 진행 */ }
    }
    return { play: play };
  })();

  /* ── 토스트 ───────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  /* ── 상단 바 ──────────────────────────────────────────── */
  function updateTimer() {
    var el = $('timer');
    if (el) el.textContent = fmtTime(currentMs());
  }
  function renderMute() {
    var b = $('muteBtn');
    if (!b) return;
    b.setAttribute('aria-pressed', S.muted ? 'true' : 'false');
    b.setAttribute('aria-label', S.muted ? '효과음 켜기' : '효과음 음소거');
    b.setAttribute('title', S.muted ? '효과음 켜기' : '효과음 끄기');
  }
  function updateCounts() {
    var n = S.collected.length, total = CLUES.length;
    var c1 = $('clueCount'), c2 = $('clueCount2'), badge = $('clueBadge');
    if (c1) c1.textContent = n + ' / ' + total + ' 단서';
    if (c2) c2.textContent = n + ' / ' + total;
    if (badge) {
      badge.textContent = String(n);
      badge.hidden = n === 0;
    }
    var pc = $('pinCount');
    if (pc) pc.textContent = String(S.pinned.length);
  }
  function updateStartUI() {
    var actions = $('prologueActions'), startBtn = $('startBtn'), restartBtn = $('restartBtn');
    if (!actions || !startBtn || !restartBtn) return;
    if (S.ended) { actions.hidden = true; return; }
    actions.hidden = false;
    if (S.started && !awaitingResume) {
      actions.hidden = true;
      return;
    }
    if (awaitingResume || hasSavedProgress()) {
      startBtn.textContent = '이어하기';
      restartBtn.hidden = false;
    } else {
      startBtn.textContent = '수사 시작';
      restartBtn.hidden = true;
    }
  }

  /* ── 현장 탭 ──────────────────────────────────────────── */
  function renderField() {
    var host = $('locList');
    if (!host) return;
    var html = '';
    for (var i = 0; i < D.locations.length; i++) {
      var loc = D.locations[i];
      html += '<article class="loc" data-loc="' + esc(loc.id) + '">';
      html += '<div class="loc-head"><span class="loc-mark" aria-hidden="true">' + esc(loc.mark) + '</span>';
      html += '<div class="loc-titles"><b class="loc-name">' + esc(loc.name) + '</b><span class="loc-sub">' + esc(loc.sub) + '</span></div></div>';
      html += '<p class="loc-desc">' + esc(loc.desc) + '</p>';
      for (var j = 0; j < loc.points.length; j++) {
        var pt = loc.points[j];
        var done = S.collected.indexOf(pt.clueId) >= 0;
        html += '<button type="button" class="pt-btn' + (done ? ' done' : '') + '" data-point="' + esc(pt.id) + '" data-clue="' + esc(pt.clueId) + '" aria-label="' + esc(pt.label + (done ? ' — 단서 다시 보기' : ' — 조사하기')) + '">';
        html += '<span class="pt-lb">' + esc(pt.label) + '</span>';
        html += '<span class="st">' + (done ? '조사 완료' : '조사') + '</span>';
        html += '</button>';
      }
      html += '</article>';
    }
    host.innerHTML = html;
  }

  /* ── 단서 카드 한 장 ──────────────────────────────────── */
  function clueHeading(clue) {
    return (clue.kind || '물증') + ' #' + (clue.no || '--') + ' · ' + (clue.name || clue.title || '');
  }
  function clueCardHtml(clue, opts) {
    opts = opts || {};
    var pinned = S.pinned.indexOf(clue.id) >= 0;
    var contra = !!(S.timelineSolved && clue.contradiction);
    var h = '<article class="clue' + (contra ? ' is-contra' : '') + '" data-clue-card="' + esc(clue.id) + '">';
    h += '<div class="clue-top">';
    h += '<span class="clue-no">' + esc(clue.kind || '물증') + ' #' + esc(clue.no || '--') + '</span>';
    h += '<b class="clue-title">' + esc(clue.name || clue.title) + '</b>';
    if (contra) h += '<span class="clue-contra">모순</span>';
    if (opts.pin !== false) {
      h += '<button type="button" class="pin-btn" data-pin="' + esc(clue.id) + '" aria-pressed="' + (pinned ? 'true' : 'false') + '" aria-label="' + esc((pinned ? '핀 해제: ' : '수첩에 핀 고정: ') + (clue.name || clue.title)) + '">' + (pinned ? '핀 해제' : '핀 고정') + '</button>';
    }
    h += '</div>';
    h += '<p class="clue-found">발견: ' + esc(clue.found || (LOC_MAP[clue.loc] ? LOC_MAP[clue.loc].name : '현장')) + '</p>';
    h += '<p class="clue-sum">' + esc(clue.summary) + '</p>';
    if (opts.body !== false) h += '<p class="clue-body">' + esc(clue.body) + '</p>';
    h += '<p class="clue-note"><b>수첩 메모</b> ' + esc(clue.note) + '</p>';
    h += '</article>';
    return h;
  }

  /* ── 단서 탭 ──────────────────────────────────────────── */
  function renderClues() {
    var host = $('clueList');
    if (!host) return;
    var html = '';
    for (var i = 0; i < CLUES.length; i++) {
      var c = CLUES[i];
      if (S.collected.indexOf(c.id) >= 0) {
        html += clueCardHtml(c, { pin: true, body: true });
      } else {
        var loc = LOC_MAP[c.loc];
        html += '<article class="clue locked" data-clue-card="' + esc(c.id) + '" aria-label="미발견 단서">';
        html += '<div class="clue-top"><b class="clue-title">??? 미발견 단서</b><span class="clue-tag">' + esc((c.kind || '물증') + ' #' + (c.no || '--')) + '</span></div>';
        html += '<p class="clue-sum">' + esc(loc ? loc.name : '현장') + '에서 조사 포인트를 찾아보세요.</p>';
        html += '</article>';
      }
    }
    host.innerHTML = html;
  }

  /* ── 수첩 탭 ──────────────────────────────────────────── */
  function renderNotebook() {
    var host = $('pinList');
    if (host) {
      if (!S.pinned.length) {
        host.innerHTML = '<p class="empty">아직 기록이 없다. 현장에서 단서를 모아 오자.<br>단서 탭에서 카드의 <b>핀 고정</b>을 눌러 두면 여기에 모입니다.</p>';
      } else {
        var html = '';
        for (var i = 0; i < S.pinned.length; i++) {
          var c = CLUE_MAP[S.pinned[i]];
          if (c) html += clueCardHtml(c, { pin: true, body: true });
        }
        host.innerHTML = html;
      }
    }
    var memo = $('memo');
    if (memo && memo.value !== S.notes) memo.value = S.notes;
  }

  /* ── 타임라인 탭 ──────────────────────────────────────── */
  function renderTimeline() {
    var bg = $('tlBg');
    if (bg) {
      var bgs = [];
      for (var b = 0; b < D.timeline.background.length; b++) {
        bgs.push(D.timeline.background[b].time + ' ' + D.timeline.background[b].text);
      }
      bg.textContent = '배경 기준 — ' + bgs.join(' · ');
    }
    var host = $('tlList');
    if (!host) return;
    var slots = D.timeline.slots;
    var filled = 0;
    var html = '';
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      var clueId = S.timeline[slot.id];
      var clue = clueId ? CLUE_MAP[clueId] : null;
      if (clue) filled++;
      var solved = S.timelineSolved;
      html += '<li class="tl-slot' + (solved ? ' solved' : '') + '" data-slot-card="' + esc(slot.id) + '">';
      html += '<div class="tl-time"><b>' + esc(slot.time) + '</b><small>' + esc(slot.timeEnd || ('NO.' + (i + 1))) + '</small></div>';
      html += '<div class="tl-card' + (clue ? ' filled' : '') + '">';
      if (clue) {
        html += '<p class="tl-placed">' + esc(clue.name || clue.title) + '</p>';
        html += '<p class="tl-placed-src">' + esc(clue.kind || '물증') + ' #' + esc(clue.no || '--') + ' · ' + esc(clue.summary) + '</p>';
        if (solved) {
          html += '<span class="tl-key">✓ ' + esc(slot.key) + '</span>';
        } else {
          html += '<div class="tl-actions">';
          html += '<button type="button" class="tl-btn" data-place="' + esc(slot.id) + '">바꾸기</button>';
          html += '<button type="button" class="tl-btn" data-remove="' + esc(slot.id) + '">빼기</button>';
          html += '</div>';
        }
      } else {
        html += '<p class="tl-hint">' + esc(slot.hint) + '</p>';
        if (!solved) {
          html += '<div class="tl-actions"><button type="button" class="tl-btn" data-place="' + esc(slot.id) + '">단서 배치</button></div>';
        }
      }
      html += '</div></li>';
    }
    host.innerHTML = html;

    var st = $('tlState');
    if (st) st.textContent = S.timelineSolved ? '일치' : (filled + ' / ' + slots.length + ' 배치');
    var chk = $('tlCheck');
    if (chk) {
      chk.disabled = S.timelineSolved || filled < slots.length;
      chk.textContent = S.timelineSolved ? '타임라인 일치' : '타임라인 검증';
    }
    var res = $('tlResult');
    if (res) {
      if (S.timelineSolved) {
        var chips = '';
        for (var k = 0; k < D.timeline.contradictionIds.length; k++) {
          var cc = CLUE_MAP[D.timeline.contradictionIds[k]];
          if (cc) chips += '<span class="tl-contra-chip">모순 · ' + esc(cc.name || cc.title) + '</span>';
        }
        res.className = 'tl-result';
        res.innerHTML = '<b>' + esc(D.timeline.solvedTitle) + '</b>' + esc(D.timeline.solvedBody) +
          '<div class="tl-contra-list">' + chips + '</div>' +
          '<p style="margin-top:8px">' + esc(D.timeline.contradictionText) + '</p>';
        res.hidden = false;
      } else if (tlMsg && !tlMsg.ok) {
        res.className = 'tl-result bad';
        res.innerHTML = '<b>아직 맞지 않습니다 — ' + slots.length + '칸 중 ' + tlMsg.correct + '칸</b>이 순서로는 설명이 안 된다. 다른 단서를 대조해 보자.';
        res.hidden = false;
      } else {
        res.hidden = true;
      }
    }
  }

  /* ── 지목 탭 ──────────────────────────────────────────── */
  function renderAccuse() {
    var sHost = $('suspectList');
    if (sHost) {
      var sh = '';
      for (var i = 0; i < D.suspects.length; i++) {
        var su = D.suspects[i];
        var on = S.pick.suspect === su.id;
        sh += '<button type="button" class="suspect" role="radio" aria-checked="' + (on ? 'true' : 'false') + '" data-suspect="' + esc(su.id) + '">';
        sh += '<span class="suspect-mark" aria-hidden="true">' + esc(su.mark) + '</span>';
        sh += '<span class="suspect-body"><span class="suspect-name">' + esc(su.name) + '</span><span class="suspect-role">' + esc(su.role) + '</span>';
        sh += '<span class="suspect-desc">' + esc(su.desc) + '</span></span></button>';
      }
      sHost.innerHTML = sh;
    }

    var cHost = $('contraList');
    if (cHost) {
      var ch = '';
      for (var j = 0; j < D.contradictions.length; j++) {
        var co = D.contradictions[j];
        var con = S.pick.contra.indexOf(co.id) >= 0;
        ch += '<button type="button" class="contra" role="checkbox" aria-checked="' + (con ? 'true' : 'false') + '" data-contra="' + esc(co.id) + '">';
        ch += '<span class="contra-box" aria-hidden="true">' + (con ? '✓' : '') + '</span>';
        ch += '<span class="contra-txt"><b>' + esc(co.title) + '</b><small>' + esc(co.desc) + '</small></span></button>';
      }
      cHost.innerHTML = ch;
    }
    var cc = $('contraCount');
    if (cc) cc.textContent = S.pick.contra.length + ' / ' + MAX_CONTRA + ' 선택';
  }

  /* ── 단서 시트 ────────────────────────────────────────── */
  function syncSheetPin(clueId) {
    var b = $('sheetPin');
    if (!b) return;
    var pinned = S.pinned.indexOf(clueId) >= 0;
    b.setAttribute('aria-pressed', pinned ? 'true' : 'false');
    b.textContent = pinned ? '수첩 핀 해제' : '수첩에 핀 고정';
  }
  function openClueSheet(clueId, isNew) {
    var c = CLUE_MAP[clueId];
    if (!c) return;
    sheetClueId = clueId;
    $('sheetKicker').textContent = (isNew ? '단서 획득' : '단서 다시 보기') + ' · ' + (c.kind || '물증') + ' #' + (c.no || '--');
    $('sheetTitle').textContent = c.name || c.title;
    $('sheetBody').textContent = c.body;
    var noteEl = $('sheetNote');
    if (noteEl) noteEl.innerHTML = '<b>수첩 메모</b> ' + esc(c.note || '');
    $('sheetSrc').textContent = '발견: ' + (c.found || '현장') + ' · 수집 단서 ' + S.collected.length + ' / ' + CLUES.length;
    syncSheetPin(clueId);
    $('sheetMask').hidden = false;
    $('sheet').hidden = false;
    try { $('sheetClose').focus(); } catch (e) {}
  }
  function closeSheet() {
    $('sheet').hidden = true;
    $('picker').hidden = true;
    $('sheetMask').hidden = true;
    sheetClueId = null;
    pickerSlot = null;
  }

  /* ── 지목 확인 모달 ───────────────────────────────────── */
  function openConfirm() {
    var su = SUSPECT_MAP[S.pick.suspect];
    if (!su) return;
    var titles = [];
    for (var i = 0; i < S.pick.contra.length; i++) {
      var co = CONTRA_MAP[S.pick.contra[i]];
      if (co) titles.push('· ' + co.title);
    }
    $('confirmBody').innerHTML = '용의자 <b>' + esc(su.name) + '</b> (' + esc(su.role) + ')<br>핵심 모순<br>' + titles.map(esc).join('<br>');
    $('confirmMask').hidden = false;
    $('accuseConfirm').hidden = false;
    pendingConfirm = true;
    try { $('confirmNo').focus(); } catch (e) {}
  }
  function closeConfirm() {
    $('confirmMask').hidden = true;
    $('accuseConfirm').hidden = true;
    pendingConfirm = false;
  }

  /* ── 타임라인 배치 피커 ───────────────────────────────── */
  function openPicker(slotId) {
    if (S.timelineSolved) return;
    var slot = SLOT_MAP[slotId];
    if (!slot) return;
    pickerSlot = slotId;
    $('pickerTitle').textContent = slot.time + (slot.timeEnd || '') + ' — ' + slot.hint;
    var host = $('pickerList');
    if (!S.collected.length) {
      host.innerHTML = '<p class="ev-empty">아직 모은 단서가 없습니다.<br>현장 탭에서 조사 포인트를 먼저 눌러 단서를 모으세요.</p>';
    } else {
      var html = '';
      for (var i = 0; i < S.collected.length; i++) {
        var id = S.collected[i];
        var c = CLUE_MAP[id];
        if (!c) continue;
        var usedIn = null;
        for (var sid in SLOT_MAP) {
          if (S.timeline[sid] === id && sid !== slotId) usedIn = SLOT_MAP[sid].time;
        }
        var here = S.timeline[slotId] === id;
        var note = here ? ' · 이 칸에 배치됨' : (usedIn ? ' · ' + usedIn + ' 칸에서 이동' : '');
        html += '<button type="button" class="ev" data-pick-clue="' + esc(id) + '" aria-checked="' + (here ? 'true' : 'false') + '" role="radio">';
        html += '<span class="ev-txt">' + esc((c.kind || '물증') + ' #' + (c.no || '--') + ' · ' + (c.name || c.title)) + '<small>' + esc(c.summary + note) + '</small></span></button>';
      }
      host.innerHTML = html;
    }
    $('sheetMask').hidden = false;
    $('picker').hidden = false;
    try { $('pickerClose').focus(); } catch (e) {}
  }
  function placeClue(slotId, clueId) {
    if (S.timelineSolved || !SLOT_MAP[slotId] || !CLUE_MAP[clueId]) return;
    for (var sid in SLOT_MAP) {
      if (S.timeline[sid] === clueId) S.timeline[sid] = null;
    }
    S.timeline[slotId] = clueId;
    tlMsg = null;
    closeSheet();
    save();
    renderTimeline();
    SFX.play('tick');
  }
  function removeClue(slotId) {
    if (S.timelineSolved) return;
    S.timeline[slotId] = null;
    tlMsg = null;
    save();
    renderTimeline();
  }
  function verifyTimeline() {
    if (S.timelineSolved) return;
    var slots = D.timeline.slots;
    var correct = 0;
    for (var i = 0; i < slots.length; i++) {
      if (S.timeline[slots[i].id] === slots[i].clueId) correct++;
    }
    if (correct === slots.length) {
      S.timelineSolved = true;
      tlMsg = null;
      save();
      renderTimeline();
      renderClues();
      SFX.play('tick');
      toast('시간이 맞물렸다.');
      try { $('tlResult').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
    } else {
      S.timelineAttempts += 1;
      tlMsg = { ok: false, correct: correct };
      save();
      renderTimeline();
    }
  }

  /* ── 엔딩 · 등급 · 결과 카드 ──────────────────────────── */
  function countHits(ids) {
    var hit = 0;
    for (var i = 0; i < ids.length; i++) {
      var co = CONTRA_MAP[ids[i]];
      if (co && co.correct) hit++;
    }
    return hit;
  }
  function computeGrade(hits) {
    var inTime = (S.finalMs || 0) <= 10 * 60 * 1000;
    if (S.accusations === 1 && hits === 3 && S.timelineSolved && S.timelineAttempts <= 1 && inTime) return 'S';
    if (S.accusations <= 2 && hits >= 2) return 'A';
    return 'B';
  }
  function computePlayStyle() {
    if (S.accusations >= 2) return 'persistent';
    if (S.timelineSolved) return 'timeline';
    if (S.collected.length >= 7) return 'evidence';
    return 'intuition';
  }

  function showAccuseError(html) {
    var out = $('accuseResult');
    if (!out) return;
    out.className = 'accuse-result bad';
    out.innerHTML = html;
    out.hidden = false;
  }

  function submitAccusation() {
    if (!S.pick.suspect) {
      showAccuseError('<b>선택이 빠졌습니다</b>용의자 1명과 핵심 모순 3개를 모두 골라 주세요.');
      return;
    }
    if (S.pick.contra.length !== MAX_CONTRA) {
      showAccuseError('<b>핵심 모순이 ' + S.pick.contra.length + '개 선택됐습니다</b>범인을 지목하고, 그 사람을 범인으로 만드는 모순 3개를 골라라.');
      return;
    }
    openConfirm();
  }

  function confirmAccusation() {
    closeConfirm();
    var out = $('accuseResult');
    var hits = countHits(S.pick.contra);
    S.accusations += 1;
    var ok = S.pick.suspect === D.solution.suspect;
    if (ok) {
      if (out) out.hidden = true;
      save();
      finishGame(hits);
      return;
    }
    save();
    var hint = S.accusations >= 2 ? ' 타임라인을 먼저 맞추면 어긋난 숫자가 드러난다.' : '';
    if (out) {
      out.className = 'accuse-result bad';
      out.innerHTML = '<b>지목이 빗나갔습니다 (' + S.accusations + '회) — ' + esc(D.wrongAccuse) + '</b>' + hint;
      out.hidden = false;
    }
    renderAccuse();
    try { out.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
  }

  function finishGame(hits) {
    foldTime();
    S.finalMs = S.elapsedMs;
    S.runningSince = 0;
    S.ended = true;
    S.solved = true;
    S.contradictionsHit = hits;
    S.grade = computeGrade(hits);
    S.styleTag = computePlayStyle();
    if (!S.clearSent) {
      S.clearSent = true;
      save();
      track('game_clear', {
        game_id: D.meta.gameId,
        page_path: pagePath(),
        grade: S.grade,
        play_style: S.styleTag,
        duration_sec: intSec(S.finalMs),
        attempts: S.accusations
      });
    } else {
      save();
    }
    updateTimer();
    renderMute();
    renderAll();
    showEnding();
  }

  function showEnding() {
    var g = S.grade || 'B';
    var grade = D.grades[g] || D.grades.B;
    var tag = D.styleTags[S.styleTag] || D.styleTags.intuition;
    $('endGrade').textContent = g;
    $('endGradeLabel').textContent = grade.label;
    $('endGradeDesc').textContent = grade.desc;
    $('endGradeTags').textContent = grade.tags;
    $('endStyle').textContent = '수사 스타일 · ' + tag.name;
    $('endStyleDesc').textContent = tag.desc;
    $('endStory').textContent = grade.ending;
    $('endTime').textContent = fmtTime(S.finalMs);
    $('endAttempts').textContent = S.accusations + '회';
    $('endClues').textContent = S.collected.length + ' / ' + CLUES.length;

    var resHtml = '<b>' + esc(D.resolution.headline) + '</b>';
    for (var i = 0; i < D.resolution.lines.length; i++) {
      resHtml += '<p>' + esc(D.resolution.lines[i]) + '</p>';
    }
    $('endResolution').innerHTML = resHtml;

    var nativeBtn = $('shareNative');
    if (nativeBtn) {
      var canShare = !!(window.navigator && typeof navigator.share === 'function');
      nativeBtn.hidden = !canShare;
      nativeBtn.className = canShare ? 'btn primary wide' : 'btn primary wide';
    }
    shareSent = {};
    pendingConfirm = false;

    drawResultCard();
    $('ending').hidden = false;
    document.body.style.overflow = 'hidden';
    try { $('ending').scrollTop = 0; $('againBtn').blur(); $('endTitle').setAttribute('tabindex', '-1'); $('endTitle').focus(); } catch (e) {}
  }
  function hideEnding() {
    $('ending').hidden = true;
    document.body.style.overflow = '';
    var sm = $('shareMsg');
    if (sm) { sm.hidden = true; sm.textContent = ''; }
  }

  /* ── Canvas 1080×1350 결과 공유 카드 (스포일러 없음) ──── */
  var CARD_FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Segoe UI", Roboto, Arial, sans-serif';
  var CARD_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Courier New", monospace';

  function cSetFont(ctx, size, weight, mono) {
    ctx.font = weight + ' ' + size + 'px ' + (mono ? CARD_MONO : CARD_FONT);
  }
  function cFitSize(ctx, text, maxW, size, weight, minSize, mono) {
    var s = size;
    while (s > minSize) {
      cSetFont(ctx, s, weight, mono);
      if (ctx.measureText(text).width <= maxW) return s;
      s -= 2;
    }
    cSetFont(ctx, s, weight, mono);
    return s;
  }
  function cClip(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    var t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }
  function cWrap(ctx, text, maxW, maxLines) {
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
          lines.push(cClip(ctx, words.slice(i).join(' '), maxW));
          return lines;
        }
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, maxLines);
  }
  function cRound(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function cDashed(ctx, x1, y, x2) {
    ctx.save();
    ctx.strokeStyle = '#cdbf9f';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  }

  function drawResultCard() {
    var canvas = $('resultCanvas');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var W = 1080, H = 1350, PAD = 76, RIGHT = W - PAD;
    var g = S.grade || 'B';
    var grade = D.grades[g] || D.grades.B;
    var tag = D.styleTags[S.styleTag] || D.styleTags.intuition;

    try {
      /* 종이 배경 + 얇은 스캔라인 */
      ctx.fillStyle = '#f4ecd9';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(33,31,26,.035)';
      for (var ly = 0; ly < H; ly += 6) ctx.fillRect(0, ly, W, 1);

      /* 상단 다크 밴드 */
      ctx.fillStyle = '#1b1915';
      ctx.fillRect(0, 0, W, 208);
      ctx.fillStyle = '#a8322a';
      ctx.fillRect(0, 208, W, 10);

      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      cSetFont(ctx, 74, 800, true);
      ctx.fillStyle = '#f0c36a';
      ctx.fillText(D.meta.caseNo, PAD, 128);
      cSetFont(ctx, 26, 700, true);
      ctx.fillStyle = '#bdb39e';
      ctx.textAlign = 'right';
      ctx.fillText('CASE FILE · 1998', RIGHT, 92);
      cSetFont(ctx, 24, 600, false);
      ctx.fillText('해성시 역전 골목 · 동백 사진관', RIGHT, 130);
      ctx.textAlign = 'left';

      /* 키커 */
      cSetFont(ctx, 25, 800, true);
      ctx.fillStyle = '#a8322a';
      ctx.fillText('수사 결과 카드 — SPOILER FREE', PAD, 272);

      /* 등급 박스 */
      var boxX = PAD, boxY = 300, boxS = 208;
      cRound(ctx, boxX, boxY, boxS, boxS, 22);
      ctx.fillStyle = '#fff8ec';
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#a8322a';
      ctx.stroke();
      cSetFont(ctx, 152, 900, true);
      ctx.fillStyle = '#a8322a';
      ctx.textAlign = 'center';
      ctx.fillText(g, boxX + boxS / 2, boxY + boxS / 2 + 54);
      ctx.textAlign = 'left';

      /* 등급 이름 · 설명 */
      var tx = boxX + boxS + 40;
      var tw = RIGHT - tx;
      cSetFont(ctx, 26, 800, true);
      ctx.fillStyle = '#625a4a';
      ctx.fillText('수사 등급', tx, boxY + 44);
      cSetFont(ctx, 58, 800, false);
      ctx.fillStyle = '#211f1a';
      ctx.fillText(cClip(ctx, grade.label, tw), tx, boxY + 112);
      cSetFont(ctx, 27, 600, false);
      ctx.fillStyle = '#625a4a';
      var descLines = cWrap(ctx, grade.desc, tw, 2);
      for (var di = 0; di < descLines.length; di++) {
        ctx.fillText(descLines[di], tx, boxY + 158 + di * 36);
      }

      /* 등급 태그 (해시태그) */
      cSetFont(ctx, 31, 800, false);
      ctx.fillStyle = '#a8322a';
      ctx.fillText(cClip(ctx, grade.tags, RIGHT - PAD), PAD, 556);

      /* 수사 스타일 태그 */
      var tagText = '수사 스타일 · ' + tag.name;
      cSetFont(ctx, 34, 800, false);
      var pillW = Math.min(RIGHT - PAD, ctx.measureText(tagText).width + 72);
      cRound(ctx, PAD, 580, pillW, 78, 39);
      ctx.fillStyle = '#211f1a';
      ctx.fill();
      ctx.fillStyle = '#f0c36a';
      ctx.fillText(tagText, PAD + 36, 580 + 52);

      cDashed(ctx, PAD, 700, RIGHT);

      /* 기록 3줄 */
      var rows = [
        { k: '소요 시간', v: fmtTime(S.finalMs) },
        { k: '지목 시도 횟수', v: S.accusations + '회' },
        { k: '수집 단서', v: S.collected.length + ' / ' + CLUES.length }
      ];
      var rowY = 786, step = 90;
      for (var r = 0; r < rows.length; r++) {
        var y = rowY + r * step;
        cSetFont(ctx, 32, 600, false);
        ctx.fillStyle = '#625a4a';
        ctx.fillText(rows[r].k, PAD, y);
        cSetFont(ctx, 40, 800, false);
        ctx.fillStyle = '#211f1a';
        ctx.textAlign = 'right';
        ctx.fillText(rows[r].v, RIGHT, y);
        ctx.textAlign = 'left';
        if (r < rows.length - 1) cDashed(ctx, PAD, y + 30, RIGHT);
      }

      /* 도발 한 줄 */
      var quote = '당신은 몇 분 만에 맞혔습니까?';
      cRound(ctx, PAD, 1066, RIGHT - PAD, 136, 18);
      ctx.fillStyle = '#e5dac2';
      ctx.fill();
      var qSize = cFitSize(ctx, quote, RIGHT - PAD - 56, 52, 800, 30, false);
      cSetFont(ctx, qSize, 800, false);
      ctx.fillStyle = '#211f1a';
      ctx.textAlign = 'center';
      ctx.fillText(quote, W / 2, 1066 + 82);
      ctx.textAlign = 'left';

      /* 하단 워터마크 */
      ctx.fillStyle = '#1b1915';
      ctx.fillRect(0, 1244, W, H - 1244);
      cSetFont(ctx, 36, 800, true);
      ctx.fillStyle = '#f0c36a';
      ctx.fillText('bykosh.com/case-01', PAD, 1318);
      cSetFont(ctx, 24, 600, false);
      ctx.fillStyle = '#bdb39e';
      ctx.textAlign = 'right';
      ctx.fillText('동백 사진관의 8번째 필름', RIGHT, 1316);
      ctx.textAlign = 'left';
    } catch (e) { /* 캔버스 미지원 브라우저에서도 엔딩은 보여야 함 */ }
  }

  /* ── 공유 · GA4 share_card (data-game-share) ──────────── */
  function buildShareLink(channel) {
    return D.meta.shareUrl + '?utm_source=share_card&utm_medium=social&utm_campaign=' +
      encodeURIComponent(D.meta.gameId) + '&utm_content=' + encodeURIComponent(channel);
  }
  function shareText() {
    var tag = D.styleTags[S.styleTag] || D.styleTags.intuition;
    var g = S.grade || 'B';
    return 'FILE 01: 1998년 동백 사진관의 8번째 필름 — 수사 등급 ' + g + ' · ' + tag.name +
      ' · ' + fmtTime(S.finalMs) + ' · 지목 ' + S.accusations + '회. 당신은 몇 분 만에 맞혔습니까?';
  }
  function trackShare(channel) {
    if (shareSent[channel]) return; // 중복 클릭 가드
    shareSent[channel] = true;
    track('share_card', {
      game_id: D.meta.gameId,
      page_path: pagePath(),
      grade: S.grade || 'B',
      play_style: S.styleTag || 'intuition',
      duration_sec: intSec(S.finalMs),
      attempts: S.accusations,
      share_channel: channel
    });
  }
  function sayShare(msg, isErr) {
    var el = $('shareMsg');
    if (!el) return;
    el.hidden = false;
    el.textContent = msg;
    el.className = 'share-msg' + (isErr ? ' err' : '');
  }
  function saveCardPng() {
    var canvas = $('resultCanvas');
    if (!canvas) return;
    try {
      var url = canvas.toDataURL('image/png');
      var a = document.createElement('a');
      a.href = url;
      a.download = 'bykosh-case01-' + (S.grade || 'B') + '-' + fmtTime(S.finalMs).replace(':', '') + '.png';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 1200);
      sayShare('결과 카드를 저장했습니다 (PNG 1080×1350).', false);
      trackShare('download');
    } catch (e) {
      sayShare('이 브라우저에서는 카드 저장이 안 됩니다. 화면 캡처를 이용해 주세요.', true);
    }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (ta.parentNode) ta.parentNode.removeChild(ta);
    return ok;
  }
  function copyShareLink() {
    var link = buildShareLink('copy_link');
    function done(ok) {
      sayShare(ok ? '공유 링크를 복사했습니다.' : '복사가 안 되면 주소창의 주소를 복사해 주세요.', !ok);
      if (ok) trackShare('copy_link');
    }
    if (window.navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(function () { done(true); }, function () { done(fallbackCopy(link)); });
    } else {
      done(fallbackCopy(link));
    }
  }
  function nativeShare() {
    var link = buildShareLink('native');
    var canShare = !!(window.navigator && typeof navigator.share === 'function');
    if (!canShare) { saveCardPng(); return; } // 공유 미지원 → 카드 저장 폴백(download)
    var payload = { title: D.meta.title, text: shareText(), url: link };
    try {
      navigator.share(payload).then(function () {
        sayShare('공유 시트로 결과를 보냈습니다.', false);
        trackShare('native');
      }, function (err) {
        if (err && err.name === 'AbortError') return; // 사용자가 취소
        saveCardPng(); // 공유 실패 폴백(누른 값은 download)
      });
    } catch (e) {
      saveCardPng();
    }
  }

  /* ── 핀 고정 ──────────────────────────────────────────── */
  function togglePin(clueId) {
    if (!CLUE_MAP[clueId]) return;
    var i = S.pinned.indexOf(clueId);
    var wasPinned = i >= 0;
    if (wasPinned) S.pinned.splice(i, 1); else S.pinned.push(clueId);
    save();
    renderClues();
    renderNotebook();
    updateCounts();
    if (sheetClueId === clueId) syncSheetPin(clueId);
    SFX.play('tick');
    toast(wasPinned ? '핀 고정을 해제했습니다.' : '수첩에 핀 고정했습니다.');
  }

  /* ── 탭 · 렌더 ────────────────────────────────────────── */
  function renderTab(tab) {
    if (tab === 'field') renderField();
    else if (tab === 'clues') renderClues();
    else if (tab === 'notebook') renderNotebook();
    else if (tab === 'timeline') renderTimeline();
    else if (tab === 'accuse') renderAccuse();
  }
  function renderAll() {
    renderField();
    renderClues();
    renderNotebook();
    renderTimeline();
    renderAccuse();
    updateCounts();
    updateStartUI();
    renderMute();
    updateTimer();
  }
  function setTab(tab) {
    if (['field', 'clues', 'notebook', 'timeline', 'accuse'].indexOf(tab) < 0) tab = 'field';
    S.activeTab = tab;
    save();
    var tabs = $all('.tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-tab') === tab;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    var panels = $all('.panel');
    for (var j = 0; j < panels.length; j++) {
      panels[j].hidden = panels[j].getAttribute('data-panel') !== tab;
    }
    renderTab(tab);
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  /* ── 시작 · 조사 포인트 클릭 ──────────────────────────── */
  function beginPlay() {
    awaitingResume = false;
    startTimer();
    save();
    updateStartUI();
    renderAll();
    try {
      var locHost = $('locList');
      if (locHost && locHost.scrollIntoView) locHost.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (e) {}
  }
  function onStartClick() {
    if (S.ended) return;
    if (awaitingResume) {
      // 이어하기: game_start 를 다시 보내지 않고 타이머만 재개
      awaitingResume = false;
      S.runningSince = Date.now();
      save();
      updateStartUI();
      renderAll();
      try {
        var locHost = $('locList');
        if (locHost && locHost.scrollIntoView) locHost.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } catch (e) {}
      return;
    }
    if (S.started) return;
    beginPlay();
  }
  function onRestartClick() {
    resetAll(true);
    beginPlay();
  }
  function onPointClick(clueId) {
    var c = CLUE_MAP[clueId];
    if (!c) return;
    if (!S.started) {
      startTimer();
    } else if (awaitingResume) {
      awaitingResume = false;
      S.runningSince = Date.now();
      updateStartUI();
    }
    var isNew = S.collected.indexOf(clueId) < 0;
    if (isNew) {
      S.collected.push(clueId);
      renderField();
      updateCounts();
      if (S.collected.length === 1 && !S.clueFirstSent) {
        S.clueFirstSent = true;
        track('clue_first', { game_id: D.meta.gameId, page_path: pagePath(), elapsed_sec: intSec(currentMs()) });
      }
      save();
      SFX.play(c.sound);
      openClueSheet(clueId, true);
      toast('단서 확보 — 수첩에 기록됐다.');
    } else {
      openClueSheet(clueId, false);
    }
    renderTab(S.activeTab === 'field' ? 'field' : S.activeTab);
  }

  /* ── 초기화 ───────────────────────────────────────────── */
  function resetAll(skipConfirm) {
    if (!skipConfirm) {
      var ok = true;
      try { ok = window.confirm('수사 기록(단서·메모·타임라인·지목 기록)을 모두 지우고 처음부터 시작할까요?'); } catch (e) { ok = true; }
      if (!ok) return;
    }
    var muted = S.muted;
    S = defaultState();
    S.muted = muted;
    awaitingResume = false;
    tlMsg = null;
    shareSent = {};
    closeSheet();
    closeConfirm();
    hideEnding();
    save();
    renderAll();
    setTab('field');
    toast('수사 기록을 초기화했습니다.');
  }

  /* ── 이벤트 연결 ──────────────────────────────────────── */
  function bind() {
    // 시작 버튼 · 새로 시작
    $('startBtn').addEventListener('click', onStartClick);
    $('restartBtn').addEventListener('click', onRestartClick);

    // 탭
    var tabs = $all('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        setTab(this.getAttribute('data-tab'));
      });
    }

    // 음소거
    $('muteBtn').addEventListener('click', function () {
      S.muted = !S.muted;
      save();
      renderMute();
      if (!S.muted) SFX.play('tick');
      toast(S.muted ? '효과음을 껐습니다.' : '효과음을 켰습니다.');
    });

    // 현장: 조사 포인트(이벤트 위임)
    $('locList').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-clue]') : null;
      if (!btn) return;
      onPointClick(btn.getAttribute('data-clue'));
    });

    // 단서·수첩: 핀 고정(위임)
    function onPinClick(e) {
      var btn = e.target.closest ? e.target.closest('[data-pin]') : null;
      if (!btn) return;
      togglePin(btn.getAttribute('data-pin'));
    }
    $('clueList').addEventListener('click', onPinClick);
    $('pinList').addEventListener('click', onPinClick);

    // 단서 시트
    $('sheetClose').addEventListener('click', closeSheet);
    $('sheetMask').addEventListener('click', closeSheet);
    $('sheetPin').addEventListener('click', function () {
      if (sheetClueId) togglePin(sheetClueId);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('accuseConfirm').hidden) { closeConfirm(); return; }
        if (!$('sheet').hidden || !$('picker').hidden) closeSheet();
      }
    });

    // 수첩 메모
    var memo = $('memo');
    var memoTimer = null;
    memo.addEventListener('input', function () {
      S.notes = memo.value;
      save();
      var st = $('memoState');
      if (st) {
        st.textContent = '저장됨';
        clearTimeout(memoTimer);
        memoTimer = setTimeout(function () { st.textContent = '자동 저장'; }, 1200);
      }
    });
    $('resetBtn').addEventListener('click', function () { resetAll(false); });

    // 타임라인
    $('tlList').addEventListener('click', function (e) {
      var t = e.target;
      var placeBtn = t.closest ? t.closest('[data-place]') : null;
      if (placeBtn) { openPicker(placeBtn.getAttribute('data-place')); return; }
      var remBtn = t.closest ? t.closest('[data-remove]') : null;
      if (remBtn) { removeClue(remBtn.getAttribute('data-remove')); return; }
    });
    $('tlCheck').addEventListener('click', verifyTimeline);
    $('pickerList').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-pick-clue]') : null;
      if (!btn || !pickerSlot) return;
      placeClue(pickerSlot, btn.getAttribute('data-pick-clue'));
    });
    $('pickerClose').addEventListener('click', closeSheet);

    // 지목: 용의자 · 핵심 모순 · 확인 모달
    $('suspectList').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-suspect]') : null;
      if (!btn) return;
      S.pick.suspect = btn.getAttribute('data-suspect');
      save();
      var out = $('accuseResult');
      if (out) out.hidden = true;
      renderAccuse();
      SFX.play('tick');
    });
    $('contraList').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-contra]') : null;
      if (!btn) return;
      var id = btn.getAttribute('data-contra');
      var idx = S.pick.contra.indexOf(id);
      if (idx >= 0) {
        S.pick.contra.splice(idx, 1);
      } else if (S.pick.contra.length >= MAX_CONTRA) {
        toast('핵심 모순은 ' + MAX_CONTRA + '개까지 고를 수 있습니다.');
        return;
      } else {
        S.pick.contra.push(id);
      }
      save();
      var cOut = $('accuseResult');
      if (cOut) cOut.hidden = true;
      renderAccuse();
      SFX.play('tick');
    });
    $('accuseBtn').addEventListener('click', submitAccusation);
    $('confirmYes').addEventListener('click', confirmAccusation);
    $('confirmNo').addEventListener('click', closeConfirm);
    $('confirmMask').addEventListener('click', closeConfirm);

    // 엔딩 · 공유 (data-game-share="native|copy_link|download")
    $('shareNative').addEventListener('click', nativeShare);
    $('saveCard').addEventListener('click', saveCardPng);
    $('copyLink').addEventListener('click', copyShareLink);
    $('againBtn').addEventListener('click', function () { resetAll(true); });

    // 탭 전환 시 시간 접어 저장
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        foldTime();
        save();
      } else if (S.started && !S.ended && !awaitingResume) {
        S.runningSince = Date.now();
      }
    });
    window.addEventListener('pagehide', function () { foldTime(); save(); });
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    loadState();
    if (S.started && !S.ended) {
      // 저장된 진행이 있으면 「이어하기」를 누를 때까지 타이머를 멈춰 둠(game_start 재발송 없음)
      awaitingResume = true;
      S.runningSince = 0;
    }
    bind();
    renderAll();
    // 진행 중 복귀(이어하기 대기)면 프롤로그가 보이는 현장 탭으로 연다
    setTab(awaitingResume ? 'field' : (S.activeTab || 'field'));

    // 공유 카드 링크로 들어온 경우 (코비 #7830019376 ⑤ share_link_open)
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('utm_source') === 'share_card' && q.get('utm_campaign') === D.meta.gameId) {
        var seen = false;
        try { seen = window.sessionStorage.getItem(SHARE_OPEN_KEY) === '1'; } catch (e) { seen = false; }
        if (!seen) {
          try { window.sessionStorage.setItem(SHARE_OPEN_KEY, '1'); } catch (e) {}
          track('share_link_open', {
            game_id: D.meta.gameId,
            page_path: pagePath(),
            utm_source: 'share_card',
            utm_campaign: D.meta.gameId,
            utm_content: q.get('utm_content') || 'none',
            transport_type: 'beacon'
          });
        }
      }
    } catch (e) {}

    // 열려 있던 엔딩 복원
    if (S.ended && S.solved) showEnding();

    setInterval(function () {
      if (S.started && !S.ended) updateTimer();
    }, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // 검수·테스트용 최소 노출 (게임 화면에는 쓰지 않음)
  window.__CASE01__ = {
    data: D,
    state: function () { return S; },
    reset: function () { resetAll(true); }
  };
})();
