/* 어르신 병원 일정 — v1.1 프로토타입 (noindex · /senior-care/)
 * 서버·로그인 없는 브라우저 시연용입니다.
 * - 연결(초대 코드): localStorage 공유 (같은 브라우저의 다른 탭과 실시간 동기화)
 * - 화면 모드(어르신/자녀): sessionStorage — 탭마다 따로 두어 두 탭 동시 시연 가능
 * - 계측: 외부 전송 없이 localStorage 버퍼에만 최소 이벤트 4종 기록(개인정보 없음)
 */
(() => {
  'use strict';

  const STORE_KEY = 'seniorCareProto.v1';
  const ROLE_KEY = 'seniorCareProto.role.v1';
  const DEMO_KEY = 'seniorCareProto.demo.v1';
  const CODE_LEN = 8;
  const TTL_MS = 10 * 60 * 1000;   // 초대 코드 10분 만료
  const MAX_ATTEMPTS = 5;          // 5회 오입력 잠금
  const LOCK_MS = 30 * 1000;       // 잠금 시뮬레이션 30초
  const PREP_MAX = 30;             // 준비물 1줄 최대 글자 수
  const PREP_SEP = ' · ';
  const UNDO_MS = 5000;            // 「확인했어요」 직후 되돌리기 가능 시간(5초)
  // 0/O, 1/I처럼 헷갈리는 글자는 뺀 영숫자 32종
  const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  // 진단명·복약·처방 등 민감 의료정보 입력 차단 (병원명·진료과·시간·준비물만 허용)
  const SENSITIVE = /(진단|처방|복약|복용|약물|병명|질병|조제|인슐린|혈압약|당뇨약|수면제|항생제|진정제)/;
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  const $ = (id) => document.getElementById(id);

  const screenConnect = $('screen-connect');
  const screenSenior = $('screen-senior');
  const screenChild = $('screen-child');
  const modeSwitch = $('modeSwitch');
  const modeSeniorBtn = $('modeSeniorBtn');
  const modeChildBtn = $('modeChildBtn');
  const reconnectBtn = $('reconnectBtn');
  const demoToggleBtn = $('demoToggleBtn');
  const reconnectConfirm = $('reconnectConfirm');
  const reconnectYesBtn = $('reconnectYesBtn');
  const reconnectCancelBtn = $('reconnectCancelBtn');

  const inviteCodeEl = $('inviteCode');
  const timerEl = $('timer');
  const timerBarEl = $('timerBar');
  const codeStatusEl = $('codeStatus');
  const fillCodeBtn = $('fillCodeBtn');
  const newCodeBtn = $('newCodeBtn');
  const connectForm = $('connectForm');
  const codeInput = $('codeInput');
  const attemptsEl = $('attemptsLeft');
  const connectMsg = $('connectMsg');
  const connectSeniorBtn = $('connectSeniorBtn');
  const connectChildBtn = $('connectChildBtn');

  const seniorDateEl = $('seniorDate');
  const seniorListEl = $('seniorList');
  const seniorEmptyEl = $('seniorEmpty');
  const seniorNextEl = $('seniorNext');

  const scheduleForm = $('scheduleForm');
  const fHospital = $('fHospital');
  const fDept = $('fDept');
  const fDate = $('fDate');
  const fTime = $('fTime');
  const fPrep = $('fPrep');
  const prepCountEl = $('prepCount');
  const prepQuickEl = $('prepQuick');
  const prepLimitMsgEl = $('prepLimitMsg');
  const scheduleMsg = $('scheduleMsg');
  const dateSeg = $('dateSeg');
  const childListEl = $('childList');
  const childEmptyEl = $('childEmpty');
  const scheduleCountEl = $('scheduleCount');

  /* ── 최소 로컬 계측 (외부 전송 없음 · 개인정보 없음) ─────────── */

  const TELEMETRY_KEY = 'seniorCareTelemetry.v1';
  const TELEMETRY_EVENTS = ['senior_invite_create', 'senior_invite_connect', 'senior_schedule_add', 'senior_ack'];
  const TELEMETRY_ALLOWED = ['result', 'day_bucket', 'is_demo'];
  const TELEMETRY_MAX = 200;

  function readTelemetry() {
    try {
      const raw = localStorage.getItem(TELEMETRY_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  // 허용 파라미터(result · day_bucket · is_demo)만 남긴다. 병원명·진료과·준비물 같은 텍스트는 애초에 받지 않는다.
  function sanitizeParams(params) {
    const out = {};
    if (!params || typeof params !== 'object') return out;
    if (typeof params.result === 'string' && /^[a-z_]{1,32}$/.test(params.result)) out.result = params.result;
    if (params.day_bucket === 'today' || params.day_bucket === 'tomorrow' || params.day_bucket === 'later') {
      out.day_bucket = params.day_bucket;
    }
    if (typeof params.is_demo === 'boolean') out.is_demo = params.is_demo;
    return out;
  }

  function track(eventName, params) {
    if (TELEMETRY_EVENTS.indexOf(eventName) === -1) return;
    const entry = {
      event: eventName,
      params: sanitizeParams(params),
      at: new Date().toISOString(),
    };
    const buf = readTelemetry();
    buf.push(entry);
    while (buf.length > TELEMETRY_MAX) buf.shift();
    try {
      localStorage.setItem(TELEMETRY_KEY, JSON.stringify(buf));
    } catch (e) { /* 저장 불가여도 화면은 동작 */ }
  }

  window.__seniorCareTelemetry = {
    version: 1,
    storageKey: TELEMETRY_KEY,
    events: TELEMETRY_EVENTS.slice(),
    allowedParams: TELEMETRY_ALLOWED.slice(),
    track: function (name, params) { track(name, params); },
    getBuffer: readTelemetry,
    clear: function () {
      try { localStorage.removeItem(TELEMETRY_KEY); } catch (e) { /* noop */ }
    },
  };

  /* ── 저장소 ─────────────────────────────── */

  function baseShared() {
    return { invite: null, schedules: [] };
  }

  function loadShared() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return baseShared();
      const parsed = JSON.parse(raw);
      return {
        invite: parsed && typeof parsed.invite === 'object' ? parsed.invite : null,
        schedules: parsed && Array.isArray(parsed.schedules) ? parsed.schedules : [],
      };
    } catch (e) {
      return baseShared();
    }
  }

  function saveShared() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(shared));
    } catch (e) { /* 저장 불가(사생활 보호 모드 등)여도 화면은 동작 */ }
  }

  function loadRole() {
    try {
      const r = sessionStorage.getItem(ROLE_KEY);
      return r === 'senior' || r === 'child' ? r : null;
    } catch (e) {
      return null;
    }
  }

  function saveRole() {
    try {
      if (role) sessionStorage.setItem(ROLE_KEY, role);
      else sessionStorage.removeItem(ROLE_KEY);
    } catch (e) { /* noop */ }
  }

  function loadDemoUsed() {
    try { return sessionStorage.getItem(DEMO_KEY) === '1'; } catch (e) { return false; }
  }

  let shared = loadShared();
  let role = loadRole();
  let demoUsed = loadDemoUsed();
  let wasLocked = false;
  let wasExpired = false;
  let lastRoleChoice = null;
  let dateKindSel = 'today';
  let demoRevealed = false;
  let reconnectConfirmOpen = false;
  let undoState = { id: null, until: 0 };

  function markDemo() {
    demoUsed = true;
    try { sessionStorage.setItem(DEMO_KEY, '1'); } catch (e) { /* noop */ }
  }

  /* ── 날짜·시간·코드 도우미 ───────────────── */

  const pad2 = (n) => String(n).padStart(2, '0');

  function toYMD(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function todayYMD() {
    return toYMD(new Date());
  }

  function tomorrowYMD() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toYMD(d);
  }

  function yesterdayYMD() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toYMD(d);
  }

  function parseYMD(ymd) {
    const p = String(ymd || '').split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }

  function dateKind(ymd) {
    if (ymd === todayYMD()) return 'today';
    if (ymd === tomorrowYMD()) return 'tomorrow';
    return 'upcoming';
  }

  // 계측용 날짜 구분: today | tomorrow | later
  function bucketOf(ymd) {
    const k = dateKind(ymd);
    if (k === 'today') return 'today';
    if (k === 'tomorrow') return 'tomorrow';
    return 'later';
  }

  function dateBadgeText(ymd) {
    const k = dateKind(ymd);
    if (k === 'today') return '오늘';
    if (k === 'tomorrow') return '내일';
    const d = parseYMD(ymd);
    return '예정 · ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }

  // 24시간 표기를 12시간제 한글 표기로: "14:00" → "오후 2시", "09:30" → "오전 9시 30분"
  function formatTimeKorean(hhmm) {
    if (!hhmm) return '';
    const p = String(hhmm).split(':').map(Number);
    const h = isNaN(p[0]) ? 0 : p[0];
    const m = isNaN(p[1]) ? 0 : p[1];
    const ampm = h < 12 ? '오전' : '오후';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return ampm + ' ' + h12 + '시' + (m ? ' ' + m + '분' : '');
  }

  // 확인 시각 등 "오후 2:13" 형태 (자녀 화면용)
  function formatClock(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const h = d.getHours();
    const ampm = h < 12 ? '오전' : '오후';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return ampm + ' ' + h12 + ':' + pad2(d.getMinutes());
  }

  // "오늘 오후 2:13", "어제 오전 9:05", "12월 17일 오후 3:20"처럼 날짜 접두어를 붙인다.
  function dayPrefix(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const ymd = toYMD(d);
    if (ymd === todayYMD()) return '오늘 ';
    if (ymd === yesterdayYMD()) return '어제 ';
    if (ymd === tomorrowYMD()) return '내일 ';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ';
  }

  function normalizeCode(v) {
    return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);
  }

  function groupedCode(code) {
    return code && code.length === CODE_LEN ? code.slice(0, 4) + ' ' + code.slice(4) : '---- ----';
  }

  function genCode() {
    const buf = new Uint32Array(CODE_LEN);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(buf);
    } else {
      for (let i = 0; i < CODE_LEN; i++) buf[i] = Math.floor(Math.random() * 0xffffffff);
    }
    let out = '';
    for (let i = 0; i < CODE_LEN; i++) out += CHARS[buf[i] % CHARS.length];
    return out;
  }

  function freshInvite() {
    return {
      code: genCode(),
      expiresAt: Date.now() + TTL_MS,
      attempts: MAX_ATTEMPTS,
      lockedUntil: 0,
    };
  }

  /* ── 개인정보 패턴 차단 (주민등록번호·전화번호) ───────────── */

  function boundaryOk(s, start, end) {
    const before = start > 0 ? s.charAt(start - 1) : '';
    const after = end < s.length ? s.charAt(end) : '';
    return !/\d/.test(before) && !/\d/.test(after);
  }

  // 주민등록번호: 6자리-7자리(하이픈·공백 허용) 또는 하이픈 없는 13자리 연속 숫자
  function hasResidentNumber(v) {
    const s = String(v || '');
    let m;
    const dashed = /\d{6}\s*-\s*\d{7}/g;
    while ((m = dashed.exec(s)) !== null) {
      if (boundaryOk(s, m.index, m.index + m[0].length)) return true;
    }
    const plain = /\d{13}/g;
    while ((m = plain.exec(s)) !== null) {
      if (boundaryOk(s, m.index, m.index + m[0].length)) return true;
    }
    return false;
  }

  // 전화번호: 010/011/02/03x 등 0으로 시작, 하이픈·점·공백 포함/미포함 모두
  function hasPhoneNumber(v) {
    const s = String(v || '');
    const re = /0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g;
    let m;
    while ((m = re.exec(s)) !== null) {
      if (boundaryOk(s, m.index, m.index + m[0].length)) return true;
    }
    return false;
  }

  /* ── 공통 UI 도우미 ──────────────────────── */

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function setMsg(node, text, kind) {
    node.textContent = text;
    node.className = 'form-msg is-' + kind;
    node.hidden = false;
  }

  function clearMsg(node) {
    node.hidden = true;
    node.textContent = '';
  }

  function compareSchedules(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.time !== b.time) return a.time < b.time ? -1 : 1;
    return String(a.createdAt || '') < String(b.createdAt || '') ? -1 : 1;
  }

  /* ── 연결 화면 ───────────────────────────── */

  function updateTimerVisual(remain) {
    const totalSec = Math.ceil(remain / 1000);
    const mm = Math.floor(totalSec / 60);
    const ss = totalSec % 60;
    const low = remain > 0 && remain <= 60000;
    timerEl.textContent = pad2(mm) + ':' + pad2(ss);
    timerEl.classList.toggle('is-low', low || remain <= 0);
    timerBarEl.style.width = Math.max(0, Math.min(100, (remain / TTL_MS) * 100)) + '%';
    timerBarEl.classList.toggle('is-low', low || remain <= 0);
  }

  function renderConnect() {
    const inv = shared.invite;
    const now = Date.now();
    const locked = !!(inv && inv.lockedUntil > now);
    const expired = !inv || now >= inv.expiresAt;

    inviteCodeEl.textContent = inv ? groupedCode(inv.code) : '---- ----';
    inviteCodeEl.classList.toggle('is-expired', expired || locked);
    updateTimerVisual(inv ? Math.max(0, inv.expiresAt - now) : 0);

    codeInput.disabled = locked;
    connectSeniorBtn.disabled = locked;
    connectChildBtn.disabled = locked;
    newCodeBtn.disabled = locked;
    fillCodeBtn.disabled = locked || expired;

    if (locked) {
      attemptsEl.textContent = '입력 잠금 중';
      attemptsEl.classList.add('is-low');
      codeStatusEl.textContent = '5회 잘못 입력해 잠겼어요. 잠시 후 새 코드로 다시 시도해 주세요.';
    } else {
      const left = inv ? Math.max(0, inv.attempts) : 0;
      attemptsEl.textContent = '남은 입력 기회 ' + left + '번';
      attemptsEl.classList.toggle('is-low', left <= 2);
      codeStatusEl.textContent = expired ? '코드가 만료됐어요. 새 코드를 받아 주세요.' : '10분 안에 입력해야 해요.';
    }
  }

  function tick() {
    // 「확인했어요」 되돌리기 5초 창이 지나면 버튼을 치운다.
    if (undoState.id && Date.now() >= undoState.until) {
      undoState = { id: null, until: 0 };
      if (role === 'senior') renderSenior();
    }

    const inv = shared.invite;
    if (!inv) return;
    const now = Date.now();
    const remain = Math.max(0, inv.expiresAt - now);
    const expired = remain <= 0;
    const locked = inv.lockedUntil > now;

    updateTimerVisual(remain);
    if (locked) {
      const left = Math.max(1, Math.ceil((inv.lockedUntil - now) / 1000));
      setMsg(connectMsg, '5회 잘못 입력했어요. ' + left + '초 동안 입력이 잠깁니다.', 'lock');
    }

    if (locked === wasLocked && expired === wasExpired) return;
    const unlocked = wasLocked && !locked;
    wasLocked = locked;
    wasExpired = expired;

    if (unlocked) {
      shared.invite = freshInvite();
      wasExpired = false;
      saveShared();
      track('senior_invite_create', { result: 'created', is_demo: demoUsed });
      renderConnect();
      setMsg(connectMsg, '잠금이 풀렸어요. 새 코드로 다시 시도해 주세요.', 'ok');
    } else if (locked) {
      renderConnect();
      const left = Math.max(1, Math.ceil((inv.lockedUntil - now) / 1000));
      setMsg(connectMsg, '5회 잘못 입력했어요. ' + left + '초 동안 입력이 잠깁니다.', 'lock');
    } else {
      renderConnect();
    }
  }

  function connect(choice) {
    const inv = shared.invite;
    const now = Date.now();
    if (!inv) {
      track('senior_invite_connect', { result: 'no_invite', is_demo: demoUsed });
      setMsg(connectMsg, '초대 코드가 없어요. 새 코드를 받아 주세요.', 'err');
      return;
    }
    if (inv.lockedUntil > now) {
      track('senior_invite_connect', { result: 'locked', is_demo: demoUsed });
      return;
    }
    if (now >= inv.expiresAt) {
      track('senior_invite_connect', { result: 'expired', is_demo: demoUsed });
      setMsg(connectMsg, '초대 코드가 만료됐어요. 새 코드를 받아 주세요.', 'err');
      renderConnect();
      return;
    }
    const entered = normalizeCode(codeInput.value);
    if (entered.length !== CODE_LEN) {
      track('senior_invite_connect', { result: 'invalid_length', is_demo: demoUsed });
      setMsg(connectMsg, '8자리 코드를 모두 입력해 주세요.', 'err');
      codeInput.focus();
      return;
    }
    if (entered === inv.code) {
      track('senior_invite_connect', { result: 'ok', is_demo: demoUsed });
      role = choice;
      demoRevealed = false;
      reconnectConfirmOpen = false;
      saveRole();
      clearMsg(connectMsg);
      codeInput.value = '';
      render();
      window.scrollTo(0, 0);
      return;
    }
    track('senior_invite_connect', { result: 'mismatch', is_demo: demoUsed });
    inv.attempts = Math.max(0, (typeof inv.attempts === 'number' ? inv.attempts : MAX_ATTEMPTS) - 1);
    codeInput.value = '';
    if (inv.attempts === 0) {
      inv.lockedUntil = now + LOCK_MS;
      wasLocked = true;
      saveShared();
      renderConnect();
      const left = Math.ceil(LOCK_MS / 1000);
      setMsg(connectMsg, '5회 잘못 입력했어요. ' + left + '초 동안 입력이 잠깁니다.', 'lock');
    } else {
      saveShared();
      renderConnect();
      setMsg(connectMsg, '코드가 맞지 않아요. ' + inv.attempts + '번 더 입력할 수 있어요.', 'err');
      codeInput.focus();
    }
  }

  function issueNewCode() {
    if (shared.invite && shared.invite.lockedUntil > Date.now()) return;
    shared.invite = freshInvite();
    wasLocked = false;
    wasExpired = false;
    saveShared();
    track('senior_invite_create', { result: 'created', is_demo: demoUsed });
    clearMsg(connectMsg);
    codeInput.value = '';
    renderConnect();
  }

  connectSeniorBtn.addEventListener('click', () => { lastRoleChoice = 'senior'; connect('senior'); });
  connectChildBtn.addEventListener('click', () => { lastRoleChoice = 'child'; connect('child'); });

  connectForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (lastRoleChoice) {
      connect(lastRoleChoice);
    } else {
      setMsg(connectMsg, '아래에서 「어르신으로 시작」 또는 「자녀로 시작」을 골라 주세요.', 'err');
    }
  });

  codeInput.addEventListener('input', () => {
    const next = normalizeCode(codeInput.value);
    if (codeInput.value !== next) codeInput.value = next;
  });

  fillCodeBtn.addEventListener('click', () => {
    const inv = shared.invite;
    if (!inv || Date.now() >= inv.expiresAt || inv.lockedUntil > Date.now()) return;
    markDemo();   // 시연용 「코드 채우기」 → 이어지는 이벤트를 is_demo: true로 구분
    codeInput.value = inv.code;
    clearMsg(connectMsg);
    codeInput.focus();
  });

  newCodeBtn.addEventListener('click', issueNewCode);

  /* ── 어르신 화면 ─────────────────────────── */

  function actionSentence(s) {
    // "오늘 오후 2시, OO병원 가시는 날이에요" / "내일 오전 10시, OO병원 가시는 날이에요"
    const dayWord = dateKind(s.date) === 'tomorrow' ? '내일' : '오늘';
    return dayWord + ' ' + formatTimeKorean(s.time) + ', ';
  }

  function seniorCard(s) {
    const card = el('article', 'senior-card');
    card.dataset.id = s.id;

    // 첫 줄: 행동 문장 (오늘/내일 + 12시간제 한글 시간 + 병원명)
    const action = el('h2', 'senior-action');
    action.appendChild(document.createTextNode(actionSentence(s)));
    action.appendChild(el('span', 'senior-hosp', s.hospital));
    action.appendChild(document.createTextNode(' 가시는 날이에요'));
    card.appendChild(action);

    if (s.dept) card.appendChild(el('p', 'senior-dept', '진료과 · ' + s.dept));

    if (s.prep) {
      const prep = el('p', 'senior-prep');
      prep.appendChild(el('span', 'prep-key', '챙길 것: '));
      prep.appendChild(el('span', 'prep-val', s.prep));
      card.appendChild(prep);
    }

    if (s.ackedAt) {
      card.classList.add('is-acked');
      const done = el('div', 'ack-done');
      done.appendChild(el('span', 'ack-check', '✓'));
      done.appendChild(el('span', 'ack-done-text', '자녀에게 전달 완료'));
      card.appendChild(done);
      card.appendChild(el('p', 'ack-sub', dayPrefix(s.ackedAt) + formatClock(s.ackedAt) + '에 전달됐어요'));
      if (undoState.id === s.id && Date.now() < undoState.until) {
        const undo = el('button', 'undo-btn', '방금 누름 되돌리기');
        undo.type = 'button';
        undo.dataset.undo = s.id;
        card.appendChild(undo);
      }
    } else {
      const btn = el('button', 'ack-btn', '확인했어요');
      btn.type = 'button';
      btn.dataset.ack = s.id;
      card.appendChild(btn);
      card.appendChild(el('p', 'ack-hint', '일정을 확인하셨다면 버튼을 눌러 주세요'));
    }
    return card;
  }

  function renderSenior() {
    const now = new Date();
    seniorDateEl.textContent = '오늘 · ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + WEEKDAYS[now.getDay()] + '요일';

    const items = shared.schedules
      .filter((s) => {
        const k = dateKind(s.date);
        return k === 'today' || k === 'tomorrow';
      })
      .sort(compareSchedules);

    seniorListEl.textContent = '';
    items.forEach((s) => seniorListEl.appendChild(seniorCard(s)));
    seniorListEl.hidden = items.length === 0;
    seniorEmptyEl.hidden = items.length > 0;

    // 일정이 없는 날: 다음 예정 일정 1줄 (있을 경우)
    if (items.length === 0) {
      const upcoming = shared.schedules
        .filter((s) => s.date > tomorrowYMD())
        .sort(compareSchedules);
      if (upcoming.length) {
        const n = upcoming[0];
        const d = parseYMD(n.date);
        seniorNextEl.textContent = '다음 예정 일정은 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 '
          + WEEKDAYS[d.getDay()] + '요일 ' + formatTimeKorean(n.time) + ', ' + n.hospital + '이에요.';
        seniorNextEl.hidden = false;
      } else {
        seniorNextEl.textContent = '';
        seniorNextEl.hidden = true;
      }
    }
  }

  function ackSchedule(id) {
    const item = shared.schedules.find((s) => s.id === id);
    if (!item || item.ackedAt) return;
    item.ackedAt = new Date().toISOString();
    undoState = { id: id, until: Date.now() + UNDO_MS };
    saveShared();
    track('senior_ack', { result: 'acked', day_bucket: bucketOf(item.date), is_demo: demoUsed });
    renderSenior();
  }

  function undoAck(id) {
    const item = shared.schedules.find((s) => s.id === id);
    if (!item || !item.ackedAt) return;
    if (!(undoState.id === id && Date.now() < undoState.until)) return;
    item.ackedAt = null;
    undoState = { id: null, until: 0 };
    saveShared();
    track('senior_ack', { result: 'undone', day_bucket: bucketOf(item.date), is_demo: demoUsed });
    renderSenior();
  }

  seniorListEl.addEventListener('click', (e) => {
    const undo = e.target.closest('[data-undo]');
    if (undo) { undoAck(undo.dataset.undo); return; }
    const btn = e.target.closest('[data-ack]');
    if (btn) ackSchedule(btn.dataset.ack);
  });

  /* ── 자녀 화면 ───────────────────────────── */

  function childCard(s) {
    const k = dateKind(s.date);
    const card = el('article', 'child-card');
    card.dataset.id = s.id;

    const top = el('div', 'child-card-top');
    top.appendChild(el('span', 'date-badge' + (k === 'tomorrow' ? ' is-tomorrow' : k === 'upcoming' ? ' is-upcoming' : ''), dateBadgeText(s.date)));
    top.appendChild(el('span', 'child-time', formatTimeKorean(s.time)));
    const del = el('button', 'del-btn', '삭제');
    del.type = 'button';
    del.dataset.del = s.id;
    del.setAttribute('aria-label', s.hospital + ' 일정 삭제');
    top.appendChild(del);
    card.appendChild(top);

    card.appendChild(el('h3', 'child-hospital', s.hospital));
    if (s.dept) card.appendChild(el('p', 'child-dept', s.dept));
    if (s.prep) {
      const prep = el('p', 'child-prep');
      prep.appendChild(el('span', 'prep-chip', '준비물'));
      prep.appendChild(document.createTextNode(s.prep));
      card.appendChild(prep);
    }

    const status = el('p', 'child-status ' + (s.ackedAt ? 'is-acked' : 'is-wait'));
    status.appendChild(el('span', 'status-dot'));
    if (s.ackedAt) {
      status.appendChild(el('span', 'status-text', '확인 완료'));
      status.appendChild(el('span', 'status-time', dayPrefix(s.ackedAt) + formatClock(s.ackedAt) + ' 확인'));
    } else {
      status.appendChild(el('span', 'status-text', '아직 확인 전'));
    }
    card.appendChild(status);
    if (!s.ackedAt) {
      card.appendChild(el('p', 'child-advice', '아직 확인 전이에요. 저녁에 한 번 전화해 보세요'));
    }
    return card;
  }

  function renderChild() {
    const items = shared.schedules.slice().sort(compareSchedules);
    childListEl.textContent = '';
    items.forEach((s) => childListEl.appendChild(childCard(s)));
    scheduleCountEl.textContent = String(items.length);
    childListEl.hidden = items.length === 0;
    childEmptyEl.hidden = items.length > 0;
  }

  function setDateKind(kind) {
    dateKindSel = kind;
    dateSeg.querySelectorAll('.seg-btn').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.datekind === kind));
    });
    if (kind === 'custom') {
      fDate.min = todayYMD();
      if (!fDate.value) fDate.value = todayYMD();
      fDate.hidden = false;
    } else {
      fDate.hidden = true;
    }
  }

  function selectedDate() {
    if (dateKindSel === 'today') return todayYMD();
    if (dateKindSel === 'tomorrow') return tomorrowYMD();
    return fDate.value || '';
  }

  function invalidField(field, message) {
    field.setAttribute('aria-invalid', 'true');
    setMsg(scheduleMsg, message, 'err');
    field.focus();
  }

  /* 준비물 빠른 선택 칩 · 글자 수 카운터 */

  function prepParts(v) {
    return String(v || '').split('·').map((x) => x.trim()).filter(Boolean);
  }

  function syncPrepUI() {
    const v = fPrep.value;
    prepCountEl.textContent = v.length + '/' + PREP_MAX;
    prepCountEl.classList.toggle('is-near', v.length >= PREP_MAX - 5);
    const parts = prepParts(v);
    prepQuickEl.querySelectorAll('[data-prep-chip]').forEach((b) => {
      b.setAttribute('aria-pressed', String(parts.indexOf(b.dataset.prepChip) !== -1));
    });
  }

  function clearPrepLimit() {
    prepLimitMsgEl.hidden = true;
    prepLimitMsgEl.textContent = '';
  }

  fPrep.addEventListener('input', () => {
    clearPrepLimit();
    syncPrepUI();
  });

  prepQuickEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-prep-chip]');
    if (!btn) return;
    const label = btn.dataset.prepChip;
    const parts = prepParts(fPrep.value);
    if (parts.indexOf(label) !== -1) {   // 중복 방지: 이미 들어 있으면 그대로 둔다
      syncPrepUI();
      return;
    }
    const next = parts.concat(label).join(PREP_SEP);
    if (next.length > PREP_MAX) {
      prepLimitMsgEl.textContent = '준비물은 30자까지 넣을 수 있어요. 먼저 적은 내용을 줄인 뒤 다시 눌러 주세요.';
      prepLimitMsgEl.hidden = false;
      return;
    }
    clearPrepLimit();
    fPrep.value = next;
    fPrep.removeAttribute('aria-invalid');
    syncPrepUI();
  });

  dateSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (btn) setDateKind(btn.dataset.datekind);
  });

  function trackScheduleAdd(result, bucket) {
    const params = { result: result, is_demo: demoUsed };
    if (bucket) params.day_bucket = bucket;
    track('senior_schedule_add', params);
  }

  scheduleForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const hospital = fHospital.value.trim();
    const dept = fDept.value.trim();
    const prep = fPrep.value.trim();
    const time = fTime.value;
    const date = selectedDate();
    const bucket = date ? bucketOf(date) : undefined;

    [fHospital, fDept, fPrep, fTime, fDate].forEach((x) => x.removeAttribute('aria-invalid'));
    if (!hospital) { invalidField(fHospital, '병원명을 적어 주세요.'); trackScheduleAdd('invalid', bucket); return; }
    if (!date) { invalidField(fDate, '예정 날짜를 골라 주세요.'); trackScheduleAdd('invalid', bucket); return; }
    if (date < todayYMD()) { invalidField(fDate, '오늘 이후 날짜를 골라 주세요.'); trackScheduleAdd('invalid', bucket); return; }
    if (!time) { invalidField(fTime, '시간을 골라 주세요.'); trackScheduleAdd('invalid', bucket); return; }

    if (prep.length > PREP_MAX) {
      invalidField(fPrep, '준비물은 30자까지 적을 수 있어요.');
      trackScheduleAdd('blocked_length', bucket);
      return;
    }

    const fields = [[fHospital, hospital], [fDept, dept], [fPrep, prep]];
    for (const [field, value] of fields) {
      if (value && SENSITIVE.test(value)) {
        invalidField(field, '진단명·복약·처방 정보는 입력할 수 없어요. 병원명·시간·준비물만 적어 주세요.');
        trackScheduleAdd('blocked_sensitive', bucket);
        return;
      }
    }
    for (const [field, value] of fields) {
      if (!value) continue;
      if (hasResidentNumber(value)) {
        invalidField(field, '주민등록번호로 보이는 숫자는 입력할 수 없어요. 개인정보는 적지 마세요.');
        trackScheduleAdd('blocked_pii', bucket);
        return;
      }
      if (hasPhoneNumber(value)) {
        invalidField(field, '전화번호로 보이는 숫자는 입력할 수 없어요. 개인정보는 적지 마세요.');
        trackScheduleAdd('blocked_pii', bucket);
        return;
      }
    }

    const item = {
      id: 'sc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      hospital: hospital,
      dept: dept,
      date: date,
      time: time,
      prep: prep,
      createdAt: new Date().toISOString(),
      ackedAt: null,
    };
    shared.schedules.push(item);
    saveShared();
    trackScheduleAdd('ok', bucket);

    fHospital.value = '';
    fDept.value = '';
    fPrep.value = '';
    clearPrepLimit();
    syncPrepUI();
    renderChild();
    setMsg(scheduleMsg, '일정을 등록했어요. 어르신 화면에 바로 보여요.', 'ok');
    const card = childListEl.querySelector('[data-id="' + item.id + '"]');
    if (card && card.scrollIntoView) card.scrollIntoView({ block: 'nearest' });
  });

  childListEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-del]');
    if (!btn) return;
    const id = btn.dataset.del;
    shared.schedules = shared.schedules.filter((s) => s.id !== id);
    saveShared();
    renderChild();
    setMsg(scheduleMsg, '일정을 삭제했어요.', 'ok');
  });

  /* ── 화면 전환 ───────────────────────────── */

  function render() {
    const screen = role === 'senior' ? 'senior' : role === 'child' ? 'child' : 'connect';
    screenConnect.hidden = screen !== 'connect';
    screenSenior.hidden = screen !== 'senior';
    screenChild.hidden = screen !== 'child';

    const isSenior = screen === 'senior';
    if (!isSenior) {
      demoRevealed = false;
      reconnectConfirmOpen = false;
    }

    // 어르신 화면(실사용·연결 완료 상태)에서는 데모 전환 UI와 연결 이탈 버튼을
    // 작은 「데모 도구」 버튼 뒤에 접어 두어 실수로 빠져나가지 않게 한다.
    demoToggleBtn.hidden = !isSenior;
    demoToggleBtn.setAttribute('aria-expanded', String(isSenior && demoRevealed));
    modeSwitch.hidden = screen === 'connect' || (isSenior && !demoRevealed);
    reconnectBtn.hidden = screen === 'connect' || (isSenior && !demoRevealed);
    reconnectConfirm.hidden = !(isSenior && reconnectConfirmOpen);

    modeSeniorBtn.setAttribute('aria-pressed', String(screen === 'senior'));
    modeChildBtn.setAttribute('aria-pressed', String(screen === 'child'));

    if (screen === 'connect') renderConnect();
    if (screen === 'senior') renderSenior();
    if (screen === 'child') renderChild();
  }

  function switchRole(next) {
    if (next !== 'senior' && next !== 'child') return;
    role = next;
    demoRevealed = false;
    reconnectConfirmOpen = false;
    saveRole();
    clearMsg(scheduleMsg);
    render();
    window.scrollTo(0, 0);
  }

  function exitToConnect() {
    role = null;
    demoRevealed = false;
    reconnectConfirmOpen = false;
    saveRole();
    clearMsg(connectMsg);
    render();
    window.scrollTo(0, 0);
  }

  modeSeniorBtn.addEventListener('click', () => { markDemo(); switchRole('senior'); });
  modeChildBtn.addEventListener('click', () => { markDemo(); switchRole('child'); });

  demoToggleBtn.addEventListener('click', () => {
    demoRevealed = !demoRevealed;
    reconnectConfirmOpen = false;
    render();
  });

  reconnectBtn.addEventListener('click', () => {
    if (role === 'senior') {
      // 어르신 화면에서는 한 번 더 확인을 받는다
      reconnectConfirmOpen = true;
      render();
      reconnectCancelBtn.focus();
      return;
    }
    exitToConnect();
  });

  reconnectCancelBtn.addEventListener('click', () => {
    reconnectConfirmOpen = false;
    render();
  });

  reconnectYesBtn.addEventListener('click', exitToConnect);

  // 다른 탭에서 일정 등록·확인/초대 코드가 바뀌면 이 탭 화면에도 바로 반영
  window.addEventListener('storage', (e) => {
    if (e.key !== STORE_KEY && e.key !== null) return;
    shared = loadShared();
    if (shared.invite) {
      wasLocked = shared.invite.lockedUntil > Date.now();
    }
    if (role === 'senior') renderSenior();
    else if (role === 'child') renderChild();
    else renderConnect();
  });

  /* ── 시작 ────────────────────────────────── */

  if (!shared.invite || Date.now() >= shared.invite.expiresAt) {
    shared.invite = freshInvite();
    saveShared();
    track('senior_invite_create', { result: 'created', is_demo: demoUsed });
  }
  wasLocked = shared.invite.lockedUntil > Date.now();
  wasExpired = false;

  setDateKind('today');
  syncPrepUI();
  render();
  tick();
  setInterval(tick, 250);
})();
