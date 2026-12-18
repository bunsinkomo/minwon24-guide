/* 어르신 병원 일정 — 1차 프로토타입 (noindex · /senior-care/)
 * 서버·로그인 없는 브라우저 시연용입니다.
 * - 연결(초대 코드): localStorage 공유 (같은 브라우저의 다른 탭과 실시간 동기화)
 * - 화면 모드(어르신/자녀): sessionStorage — 탭마다 따로 두어 두 탭 동시 시연 가능
 */
(() => {
  'use strict';

  const STORE_KEY = 'seniorCareProto.v1';
  const ROLE_KEY = 'seniorCareProto.role.v1';
  const CODE_LEN = 8;
  const TTL_MS = 10 * 60 * 1000;   // 초대 코드 10분 만료
  const MAX_ATTEMPTS = 5;          // 5회 오입력 잠금
  const LOCK_MS = 30 * 1000;       // 잠금 시뮬레이션 30초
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

  const scheduleForm = $('scheduleForm');
  const fHospital = $('fHospital');
  const fDept = $('fDept');
  const fDate = $('fDate');
  const fTime = $('fTime');
  const fPrep = $('fPrep');
  const scheduleMsg = $('scheduleMsg');
  const dateSeg = $('dateSeg');
  const childListEl = $('childList');
  const childEmptyEl = $('childEmpty');
  const scheduleCountEl = $('scheduleCount');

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

  let shared = loadShared();
  let role = loadRole();
  let wasLocked = false;
  let wasExpired = false;
  let lastRoleChoice = null;
  let dateKindSel = 'today';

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

  function parseYMD(ymd) {
    const p = String(ymd || '').split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }

  function dateKind(ymd) {
    if (ymd === todayYMD()) return 'today';
    if (ymd === tomorrowYMD()) return 'tomorrow';
    return 'upcoming';
  }

  function dateBadgeText(ymd) {
    const k = dateKind(ymd);
    if (k === 'today') return '오늘';
    if (k === 'tomorrow') return '내일';
    const d = parseYMD(ymd);
    return '예정 · ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }

  function formatTime(hhmm) {
    if (!hhmm) return '';
    const p = String(hhmm).split(':').map(Number);
    const h = p[0] || 0;
    const m = p[1] || 0;
    const ampm = h < 12 ? '오전' : '오후';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return ampm + ' ' + h12 + ':' + pad2(m);
  }

  function formatClock(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const h = d.getHours();
    const ampm = h < 12 ? '오전' : '오후';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return ampm + ' ' + h12 + ':' + pad2(d.getMinutes());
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
      setMsg(connectMsg, '초대 코드가 없어요. 새 코드를 받아 주세요.', 'err');
      return;
    }
    if (inv.lockedUntil > now) return;
    if (now >= inv.expiresAt) {
      setMsg(connectMsg, '초대 코드가 만료됐어요. 새 코드를 받아 주세요.', 'err');
      renderConnect();
      return;
    }
    const entered = normalizeCode(codeInput.value);
    if (entered.length !== CODE_LEN) {
      setMsg(connectMsg, '8자리 코드를 모두 입력해 주세요.', 'err');
      codeInput.focus();
      return;
    }
    if (entered === inv.code) {
      role = choice;
      saveRole();
      clearMsg(connectMsg);
      codeInput.value = '';
      render();
      window.scrollTo(0, 0);
      return;
    }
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
    codeInput.value = inv.code;
    clearMsg(connectMsg);
    codeInput.focus();
  });

  newCodeBtn.addEventListener('click', issueNewCode);

  /* ── 어르신 화면 ─────────────────────────── */

  function seniorCard(s) {
    const k = dateKind(s.date);
    const card = el('article', 'senior-card');
    card.dataset.id = s.id;

    const when = el('div', 'senior-when');
    when.appendChild(el('span', 'when-badge' + (k === 'tomorrow' ? ' is-tomorrow' : ''), k === 'today' ? '오늘' : '내일'));
    card.appendChild(when);

    card.appendChild(el('h2', 'senior-hospital', s.hospital));
    if (s.dept) card.appendChild(el('p', 'senior-dept', s.dept));

    const timeRow = el('p', 'senior-time');
    timeRow.appendChild(el('span', 'time-label', '진료 시간'));
    timeRow.appendChild(el('strong', 'time-value', formatTime(s.time)));
    card.appendChild(timeRow);

    if (s.prep) {
      const prep = el('div', 'senior-prep');
      prep.appendChild(el('span', 'prep-label', '준비물'));
      prep.appendChild(el('strong', 'prep-value', s.prep));
      card.appendChild(prep);
    }

    if (s.ackedAt) {
      card.classList.add('is-acked');
      const done = el('div', 'ack-done');
      done.appendChild(el('span', 'ack-check', '✓'));
      done.appendChild(el('span', '', '확인 완료'));
      card.appendChild(done);
      card.appendChild(el('p', 'ack-sub', '자녀에게 확인 완료가 전달됐어요 · ' + formatClock(s.ackedAt)));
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
  }

  function ackSchedule(id) {
    const item = shared.schedules.find((s) => s.id === id);
    if (!item || item.ackedAt) return;
    item.ackedAt = new Date().toISOString();
    saveShared();
    renderSenior();
  }

  seniorListEl.addEventListener('click', (e) => {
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
    top.appendChild(el('span', 'child-time', formatTime(s.time)));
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
      status.appendChild(el('span', 'status-time', formatClock(s.ackedAt) + ' 확인'));
    } else {
      status.appendChild(el('span', 'status-text', '아직 확인 전'));
    }
    card.appendChild(status);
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

  dateSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (btn) setDateKind(btn.dataset.datekind);
  });

  scheduleForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const hospital = fHospital.value.trim();
    const dept = fDept.value.trim();
    const prep = fPrep.value.trim();
    const time = fTime.value;
    const date = selectedDate();

    [fHospital, fDept, fPrep, fTime, fDate].forEach((x) => x.removeAttribute('aria-invalid'));
    if (!hospital) { invalidField(fHospital, '병원명을 적어 주세요.'); return; }
    if (!date) { invalidField(fDate, '예정 날짜를 골라 주세요.'); return; }
    if (date < todayYMD()) { invalidField(fDate, '오늘 이후 날짜를 골라 주세요.'); return; }
    if (!time) { invalidField(fTime, '시간을 골라 주세요.'); return; }

    const fields = [[fHospital, hospital], [fDept, dept], [fPrep, prep]];
    for (const [field, value] of fields) {
      if (value && SENSITIVE.test(value)) {
        invalidField(field, '진단명·복약·처방 정보는 입력할 수 없어요. 병원명·시간·준비물만 적어 주세요.');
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

    fHospital.value = '';
    fDept.value = '';
    fPrep.value = '';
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
    modeSwitch.hidden = screen === 'connect';
    reconnectBtn.hidden = screen === 'connect';
    modeSeniorBtn.setAttribute('aria-pressed', String(screen === 'senior'));
    modeChildBtn.setAttribute('aria-pressed', String(screen === 'child'));

    if (screen === 'connect') renderConnect();
    if (screen === 'senior') renderSenior();
    if (screen === 'child') renderChild();
  }

  function switchRole(next) {
    if (next !== 'senior' && next !== 'child') return;
    role = next;
    saveRole();
    clearMsg(scheduleMsg);
    render();
    window.scrollTo(0, 0);
  }

  modeSeniorBtn.addEventListener('click', () => switchRole('senior'));
  modeChildBtn.addEventListener('click', () => switchRole('child'));
  reconnectBtn.addEventListener('click', () => {
    role = null;
    saveRole();
    clearMsg(connectMsg);
    render();
    window.scrollTo(0, 0);
  });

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
  }
  wasLocked = shared.invite.lockedUntil > Date.now();
  wasExpired = false;

  setDateKind('today');
  render();
  tick();
  setInterval(tick, 250);
})();
