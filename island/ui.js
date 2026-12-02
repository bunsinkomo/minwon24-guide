/* 무인도 생존 시뮬레이터 — 화면 · 연출 · 공유 카드 */
(function () {
  'use strict';
  const Core = window.IslandCore;
  const D = window.IslandData;
  const $ = (s, r) => (r || document).querySelector(s);
  const HKEY = 'island-survival-history-v1';
  const SKEY = Core.SAVE_KEY;
  const EKEY = 'island-survival-endings-v1';
  const PLAY_URL = Core.PLAY_URL;

  let S = null;
  let savedGame = null;
  let busy = false;
  let lastCardBlob = null;

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const show = (id) => document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));

  /* ── 시작 화면 ───────────────────────────────────────── */
  function renderStart() {
    const hist = loadHistory();
    renderContinue();
    renderDex();
    const box = $('#history');
    box.innerHTML = '';
    if (!hist.length) {
      box.appendChild(el('p', 'history-empty', '아직 기록이 없다. 첫 표류를 시작해 보자.'));
      return;
    }
    const best = hist.reduce((a, b) => (b.day > a.day ? b : a), hist[0]);
    const head = el('div', 'history-head');
    head.appendChild(el('span', '', '최근 기록'));
    head.appendChild(el('span', 'history-best', '최고 ' + best.day + '일'));
    box.appendChild(head);
    hist.slice(0, 4).forEach((h) => {
      const row = el('div', 'history-row');
      row.appendChild(el('span', 'hr-icon', h.icon || '🏝️'));
      row.appendChild(el('span', 'hr-main', h.islandName || '-'));
      row.appendChild(el('span', 'hr-day', h.day + '일'));
      row.appendChild(el('span', 'hr-end', Core.endingLabel({ type: h.type, cause: h.cause })));
      box.appendChild(row);
    });
  }

  /* 저장된 판 이어하기 버튼 */
  function renderContinue() {
    savedGame = loadSave();
    const wrap = $('#continueWrap');
    if (!wrap) return;
    wrap.innerHTML = '';
    wrap.hidden = !savedGame;
    if (!savedGame) return;
    const b = el('button', 'continue-btn');
    b.appendChild(el('span', 'cb-label', '↩︎ 이어하기'));
    b.appendChild(el('span', 'cb-meta', 'Day ' + savedGame.day + ' · ' + savedGame.island.icon + ' ' + savedGame.island.name));
    b.setAttribute('aria-label', '이어하기: Day ' + savedGame.day + ', ' + savedGame.island.name);
    b.onclick = () => startGame(savedGame);
    wrap.appendChild(b);
    wrap.appendChild(el('p', 'continue-note', '새로 시작하면 저장된 판은 덮어쓴다.'));
  }

  /* 엔딩 도감 (N/4) */
  function loadEndings() {
    const out = {};
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(EKEY) || '{}'); } catch (e) { raw = {}; }
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      Core.ENDINGS.forEach((e) => { if (raw[e.type] === true) out[e.type] = true; });
    }
    loadHistory().forEach((h) => { if (h && h.type) out[h.type] = true; });
    return out;
  }
  function saveEnding(type) {
    if (!type) return;
    try {
      const cur = loadEndings();
      cur[type] = true;
      const out = {};
      Core.ENDINGS.forEach((e) => { if (cur[e.type]) out[e.type] = true; });
      localStorage.setItem(EKEY, JSON.stringify(out));
    } catch (e) { /* 저장 불가 환경 무시 */ }
  }
  function renderDex() {
    const box = $('#endingDex');
    if (!box) return;
    const got = loadEndings();
    const n = Core.ENDINGS.filter((e) => got[e.type]).length;
    box.innerHTML = '';
    const head = el('div', 'dex-head');
    head.appendChild(el('span', '', '엔딩 도감'));
    head.appendChild(el('b', 'dex-count', n + ' / ' + Core.ENDINGS.length));
    box.appendChild(head);
    const list = el('div', 'dex-list');
    Core.ENDINGS.forEach((e) => {
      const on = !!got[e.type];
      const chip = el('span', 'dex-chip' + (on ? ' got' : ''), (on ? e.icon + ' ' + e.name : '❔ ???'));
      chip.setAttribute('aria-label', on ? '달성: ' + e.name : '미달성');
      list.appendChild(chip);
    });
    box.appendChild(list);
    if (n === Core.ENDINGS.length) box.appendChild(el('p', 'dex-done', '모든 결말을 모았다. 섬이 전부 기억하고 있다.'));
  }

  function loadHistory() {
    let arr;
    try { arr = JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch (e) { return []; }
    if (!Array.isArray(arr)) return [];
    const types = {};
    Core.ENDINGS.forEach((e) => { types[e.type] = true; });
    return arr.filter((h) => h && typeof h === 'object' && !Array.isArray(h) &&
      typeof h.day === 'number' && isFinite(h.day) && h.day >= 1 && h.day <= 100 &&
      typeof h.type === 'string' && types[h.type]).slice(0, 24);
  }
  function saveHistory(rec) {
    try {
      const arr = loadHistory();
      arr.unshift(rec);
      localStorage.setItem(HKEY, JSON.stringify(arr.slice(0, 24)));
    } catch (e) { /* 저장 불가 환경 무시 */ }
  }

  /* ── 자동 저장 ───────────────────────────────────────── */
  function loadSave() {
    let raw = null;
    try { raw = localStorage.getItem(SKEY); } catch (e) { return null; }
    if (!raw) return null;
    const st = Core.importState(raw);
    if (!st) { try { localStorage.removeItem(SKEY); } catch (e) { /* 무시 */ } }
    return st;
  }
  function saveGame() {
    if (!S || S.over) return;
    try { localStorage.setItem(SKEY, JSON.stringify(Core.snapshot(S))); } catch (e) { /* 저장 불가 환경 무시 */ }
  }
  function clearSave() {
    try { localStorage.removeItem(SKEY); } catch (e) { /* 무시 */ }
  }

  /* ── 게임 시작 ───────────────────────────────────────── */
  function startGame(resume) {
    const saved = resume && resume.items ? resume : null;
    S = saved || Core.newGame();
    lastCardBlob = null;
    $('#log').innerHTML = '';
    show('screen-game');
    $('#islandChip').textContent = S.island.icon + ' ' + S.island.name;
    dayHeader();
    const intro = [];
    if (saved) {
      intro.push({ t: 'story', text: '저장된 기록에서 이어진다. DAY ' + S.day + ', ' + S.island.icon + ' ' + S.island.name + '.' });
      intro.push({ t: 'story', text: S.island.tag + '. ' + S.island.desc });
      intro.push({ t: 'story', text: '주머니 속은 ' + (S.items.map((k) => { const i = Core.itemOf(k); return i ? i.icon + ' ' + i.name : k; }).join(', ') || '텅 비었다') + '. 아직 살아 있다.' });
    } else {
      intro.push({ t: 'story', text: '눈을 떴다. 입안에 모래가 씹혔다. 파도 소리, 그리고 낯선 새 소리.' });
      intro.push({ t: 'story', text: S.island.icon + ' ' + S.island.name + ' — ' + S.island.tag + '. ' + S.island.desc });
      intro.push({ t: 'story', text: '주머니를 뒤졌다. ' + S.items.map((k) => { const i = Core.itemOf(k); return i ? i.icon + ' ' + i.name : k; }).join(', ') + '. 이게 전부다.' });
      intro.push({ t: 'story', text: '구조선이 올까. 아니면 내가 배를 만들어야 할까. 우선 살아야 한다.' });
    }
    appendLog(intro);
    renderAll();
    saveGame();
  }

  function dayHeader() {
    const wrap = el('div', 'log-day');
    wrap.appendChild(el('span', 'd-num', 'DAY ' + S.day));
    wrap.appendChild(el('span', 'd-txt', S.island.name));
    $('#log').appendChild(wrap);
    scrollLog();
  }

  /* ── 렌더링 ─────────────────────────────────────────── */
  const STATS = [
    { k: 'hp', icon: '❤️', name: '체력' },
    { k: 'water', icon: '💧', name: '수분' },
    { k: 'hunger', icon: '🍖', name: '허기' },
    { k: 'mental', icon: '🧠', name: '멘탈' }
  ];

  function renderStats() {
    const box = $('#stats');
    box.innerHTML = '';
    STATS.forEach((st) => {
      const v = Math.round(S[st.k]);
      const row = el('div', 'stat' + (v < 25 ? ' danger' : v < 50 ? ' warn' : ''));
      row.appendChild(el('span', 's-ico', st.icon));
      const bar = el('div', 'bar');
      const fill = el('i');
      fill.style.width = v + '%';
      bar.appendChild(fill);
      row.appendChild(bar);
      row.appendChild(el('b', 's-val', String(v)));
      row.setAttribute('aria-label', st.name + ' ' + v);
      box.appendChild(row);
    });
  }

  function renderInv() {
    const box = $('#inv');
    box.innerHTML = '';
    S.items.forEach((k) => {
      const it = Core.itemOf(k);
      if (!it) return;
      const chip = el('span', 'chip item');
      chip.appendChild(el('span', 'c-ico', it.icon));
      chip.appendChild(el('span', 'c-txt', it.name));
      chip.title = it.desc;
      chip.setAttribute('role', 'button');
      chip.setAttribute('tabindex', '0');
      chip.setAttribute('aria-label', it.name + ': ' + it.desc);
      const showInfo = () => toast(it.icon + ' ' + it.name + ' — ' + it.desc);
      chip.onclick = showInfo;
      chip.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showInfo(); }
      };
      box.appendChild(chip);
    });
    const resInfo = { wood: '🪵 나무 — 제작 재료', stone: '🪨 돌 — 제작 재료', fiber: '🌿 섬유 — 제작 재료' };
    ['wood', 'stone', 'fiber'].forEach((k) => {
      if (!S.res[k]) return;
      const chip = el('span', 'chip res');
      chip.textContent = { wood: '🪵', stone: '🪨', fiber: '🌿' }[k] + ' ' + S.res[k];
      chip.setAttribute('role', 'button');
      chip.setAttribute('tabindex', '0');
      chip.onclick = () => toast(resInfo[k]);
      box.appendChild(chip);
    });
    const badges = [];
    if (S.fire) badges.push('🔥 불씨');
    if (S.shelter) badges.push('⛺ 쉘터 Lv.' + S.shelter);
    if (S.purifier) badges.push('⚗️ 정수기');
    if (S.raft) badges.push('🪵 뗏목 ' + S.raft + '/3');
    if (S.signal) badges.push('📡 신호 ' + S.signal + '/5');
    if (S.radio) badges.push('📻 무전기');
    badges.forEach((b) => {
      const chip = el('span', 'chip badge', b);
      box.appendChild(chip);
    });
  }

  function renderActions() {
    const box = $('#actions');
    box.innerHTML = '';
    Core.actions(S).forEach((a) => {
      const b = el('button', 'act-btn' + (a.disabled ? ' disabled' : ''));
      b.appendChild(el('span', 'a-ico', a.icon));
      b.appendChild(el('span', 'a-name', a.name));
      if (a.hint) b.appendChild(el('span', 'a-hint', a.hint));
      b.disabled = !!a.disabled;
      b.onclick = () => onAction(a.id);
      box.appendChild(b);
    });
  }

  function renderAll() {
    $('#dayNum').textContent = S.day;
    $('#islandChip').textContent = S.island.icon + ' ' + S.island.name;
    renderStats();
    renderInv();
    renderActions();
  }

  const DELTA_RE = /^(체력|수분|허기|멘탈|나무|돌|섬유) [+-]\d+$/;
  function compact(lines) {
    const out = [];
    (lines || []).forEach((l) => {
      if (!l || !DELTA_RE.test(l.text || '')) { out.push(l); return; }
      const prev = out[out.length - 1];
      if (prev && prev.t === 'delta') { prev.text += ' · ' + l.text; return; }
      out.push({ t: 'delta', text: l.text });
    });
    return out;
  }

  function appendLog(rawLines) {
    const log = $('#log');
    const lines = compact(rawLines);
    lines.forEach((l) => {
      if (!l || !l.text) return;
      const d = el('div', 'log-item t-' + (l.t || 'info'));
      d.textContent = l.text;
      log.appendChild(d);
    });
    if (log.children.length > 260) {
      for (let i = 0; i < 40; i++) log.removeChild(log.firstChild);
    }
    scrollLog();
  }

  function scrollLog() {
    const log = $('#log');
    requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  }

  function setBusy(b) {
    busy = b;
    document.querySelectorAll('.act-btn').forEach((x) => { x.disabled = b || x.classList.contains('disabled'); });
    $('#screen-game').classList.toggle('thinking', b);
  }

  /* ── 행동 처리 ──────────────────────────────────────── */
  async function onAction(id) {
    if (busy || !S || S.over) return;
    if (id === 'craft') { openCraft(); return; }
    setBusy(true);
    try {
      const r = Core.act(S, id);
      await resolve(r);
    } catch (e) {
      console.error(e);
      appendLog([{ t: 'bad', text: '예기치 못한 문제가 생겼다. (개발자 도구 콘솔 참고)' }]);
    } finally {
      if (!S.over) setBusy(false);
    }
  }

  async function resolve(r) {
    appendLog(r.lines);
    if (r.noTurn) return;
    if (r.ending) return finishGame();
    if (r.event) {
      const idx = await askEvent(r.event);
      const res = Core.choose(S, r.event, idx);
      appendLog(res.lines);
      if (res.ending) return finishGame();
    }
    await waitTurn(260);
    const n = Core.night(S);
    appendLog(n.lines);
    if (n.ending) return finishGame();
    saveGame();
    dayHeader();
    renderAll();
  }

  /* 대기 중 화면을 탭하면 바로 다음으로 */
  function waitTurn(ms) {
    return new Promise((res) => {
      const node = $('#log');
      const hint = $('#skipHint');
      let done = false;
      const end = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (node) node.removeEventListener('pointerdown', end);
        if (hint) hint.classList.remove('on');
        res();
      };
      const timer = setTimeout(end, ms);
      if (node) node.addEventListener('pointerdown', end, { passive: true });
      if (hint) hint.classList.add('on');
    });
  }

  /* ── 이벤트 모달 ────────────────────────────────────── */
  function askEvent(ev) {
    return new Promise((res) => {
      $('#evIcon').textContent = ev.icon || '❔';
      $('#evTitle').textContent = ev.title;
      $('#evText').textContent = ev.text;
      const box = $('#evChoices');
      box.innerHTML = '';
      ev.choices.forEach((c, i) => {
        if (c.cond && !c.cond(S)) return;
        const b = el('button', 'choice');
        b.appendChild(el('span', 'ch-num', String(box.children.length + 1)));
        b.appendChild(el('span', 'ch-label', c.label));
        b.onclick = () => {
          $('#event-modal').classList.add('hidden');
          res(i);
        };
        box.appendChild(b);
      });
      $('#event-modal').classList.remove('hidden');
    });
  }

  /* ── 제작 모달 ──────────────────────────────────────── */
  function openCraft() {
    const list = $('#craftList');
    list.innerHTML = '';
    const recs = Core.recipes(S);
    if (!recs.length) {
      list.appendChild(el('p', 'history-empty', '지금 만들 수 있는 것이 없다.'));
    }
    recs.forEach((r) => {
      const row = el('div', 'recipe' + (r.disabled ? ' disabled' : ''));
      const head = el('div', 'r-head');
      head.appendChild(el('span', 'r-ico', r.icon));
      head.appendChild(el('span', 'r-name', r.name));
      if (r.res) head.appendChild(el('span', 'r-res', r.res));
      row.appendChild(head);
      row.appendChild(el('p', 'r-desc', r.desc || ''));
      const cost = el('div', 'r-cost');
      Object.keys(r.cost).forEach((k) => {
        const have = S.res[k] || 0;
        const need = r.cost[k];
        const c = el('span', 'cost-chip' + (have < need ? ' lack' : ''), { wood: '나무', stone: '돌', fiber: '섬유' }[k] + ' ' + have + '/' + need);
        cost.appendChild(c);
      });
      if (r.hint) cost.appendChild(el('span', 'cost-hint', r.hint));
      row.appendChild(cost);
      const btn = el('button', 'r-btn', r.disabled ? '재료 부족' : '만들기');
      btn.disabled = r.disabled;
      btn.onclick = () => { $('#craft-modal').classList.add('hidden'); craftNow(r.id); };
      row.appendChild(btn);
      list.appendChild(row);
    });
    $('#craft-modal').classList.remove('hidden');
  }

  async function craftNow(id) {
    if (busy || S.over) return;
    setBusy(true);
    try {
      const r = Core.craft(S, id);
      await resolve(r);
    } catch (e) {
      console.error(e);
    } finally {
      if (!S.over) setBusy(false);
    }
  }

  /* ── 엔딩 ───────────────────────────────────────────── */
  function finishGame() {
    setBusy(true);
    const e = S.over;
    if (!e) return;
    clearSave();
    saveEnding(e.type);
    saveHistory({
      day: e.day, type: e.type, cause: e.cause,
      island: S.island.key, islandName: S.island.name, icon: S.island.icon,
      title: e.title, at: Date.now()
    });

    const info = $('#endInfo');
    info.innerHTML = '';
    const badge = el('div', 'end-badge ' + e.type);
    badge.textContent = Core.endingLabel(e);
    info.appendChild(badge);
    info.appendChild(el('h2', 'end-title', e.title ? e.title.icon + ' ' + e.title.name : ''));

    const grid = el('div', 'end-grid');
    const cells = [
      ['생존 일수', (e.day || S.day) + '일'],
      ['출발 섬', S.island.icon + ' ' + S.island.name],
      ['결말', Core.endingLabel(e)],
      ['소지품', S.items.map((k) => { const it = Core.itemOf(k); return it ? it.name : k; }).join(', ') || '-']
    ];
    cells.forEach(([k, v]) => {
      const c = el('div', 'end-cell');
      c.appendChild(el('span', 'ec-k', k));
      c.appendChild(el('span', 'ec-v', v));
      grid.appendChild(c);
    });
    info.appendChild(grid);

    if (e.achievements && e.achievements.length) {
      const ac = el('div', 'end-ach');
      e.achievements.forEach((a) => ac.appendChild(el('span', 'ach-chip', a)));
      info.appendChild(ac);
    }
    info.appendChild(el('p', 'end-summary', e.summary || ''));

    const img = drawCardImage();
    const holder = $('#endCardImg');
    holder.innerHTML = '';
    if (img) {
      holder.appendChild(img);
    } else {
      const c = drawCard();
      c.className = 'share-img';
      holder.appendChild(c);
    }

    show('screen-end');
    window.scrollTo(0, 0);
    busy = false;
  }

  /* 카드 canvas → <img data:image/png> (모바일 인앱 브라우저 길게 눌러 저장) */
  function drawCardImage() {
    let url = '';
    try {
      url = drawCard().toDataURL('image/png');
    } catch (e) {
      return null;
    }
    if (!url || url.indexOf('data:image/png') !== 0) return null;
    const img = new Image();
    img.className = 'share-img';
    img.alt = '무인도 생존 결과 카드 — ' + (S.over ? S.over.day : S.day) + '일 생존';
    img.setAttribute('draggable', 'false');
    img.decoding = 'async';
    img.src = url;
    return img;
  }

  /* ── 공유 카드 (Canvas) ─────────────────────────────── */
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function drawWrapped(g, text, x, y, maxW, lh, maxLines) {
    const words = String(text).split(' ');
    let line = '';
    let lines = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + ' ' + words[i] : words[i];
      if (g.measureText(test).width > maxW && line) {
        g.fillText(line, x, y + lines * lh);
        lines++;
        line = words[i];
        if (maxLines && lines >= maxLines) return y + lines * lh;
      } else {
        line = test;
      }
    }
    if (line) { g.fillText(line, x, y + lines * lh); lines++; }
    return y + lines * lh;
  }

  function drawCard() {
    const W = 1080, H = 1350;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    c.className = 'share-canvas';
    const g = c.getContext('2d');
    const e = S.over;
    const fam = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';

    // 배경
    const bg = g.createLinearGradient(0, 0, W * 0.3, H);
    bg.addColorStop(0, '#04121b');
    bg.addColorStop(0.45, '#0a2735');
    bg.addColorStop(0.75, '#0d3543');
    bg.addColorStop(1, '#04121b');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // 별
    for (let i = 0; i < 150; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * W;
      const y = (Math.sin(i * 78.233) * 12543.213 % 1 + 1) % 1 * H * 0.6;
      const r = ((i % 5) / 5) * 1.6 + 0.4;
      g.globalAlpha = 0.25 + ((i % 7) / 7) * 0.5;
      g.fillStyle = '#cfe9f2';
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;

    // 달
    const moon = g.createRadialGradient(820, 250, 20, 820, 250, 230);
    moon.addColorStop(0, 'rgba(233,244,247,0.30)');
    moon.addColorStop(1, 'rgba(233,244,247,0)');
    g.fillStyle = moon;
    g.beginPath(); g.arc(820, 250, 230, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#eaf4f6';
    g.beginPath(); g.arc(820, 250, 62, 0, Math.PI * 2); g.fill();

    // 수평선
    const sea = g.createLinearGradient(0, 760, 0, H);
    sea.addColorStop(0, 'rgba(20,80,96,0.55)');
    sea.addColorStop(1, 'rgba(3,16,22,0.95)');
    g.fillStyle = sea;
    g.fillRect(0, 760, W, H - 760);

    // 수평선 아래 바다 띠
    const bandTop = 1236;
    g.fillStyle = '#03151d';
    g.beginPath();
    g.moveTo(0, bandTop + 40);
    g.bezierCurveTo(180, bandTop + 6, 330, bandTop + 34, 470, bandTop + 10);
    g.bezierCurveTo(620, bandTop - 14, 700, bandTop + 26, 840, bandTop + 30);
    g.bezierCurveTo(960, bandTop + 34, 1030, bandTop + 18, W, bandTop + 26);
    g.lineTo(W, H); g.lineTo(0, H);
    g.closePath();
    g.fill();

    // 야자수 (오른쪽 아래)
    const px = 905, pbase = 1342, ptop = 1258;
    g.strokeStyle = '#020c11';
    g.lineWidth = 13;
    g.beginPath(); g.moveTo(px, pbase); g.quadraticCurveTo(px + 8, ptop + 40, px + 24, ptop); g.stroke();
    g.lineWidth = 8;
    [[-1, 40], [-0.55, 20], [0.15, 26], [0.85, 30], [-0.2, 52]].forEach((f) => {
      g.beginPath();
      g.moveTo(px + 24, ptop);
      g.quadraticCurveTo(px + 24 + f[0] * 70, ptop - f[1] - 8, px + 24 + f[0] * 118, ptop + 12 + f[1] * 0.2);
      g.stroke();
    });

    // 상단 라벨
    g.textAlign = 'left';
    g.fillStyle = 'rgba(160,214,226,0.75)';
    g.font = '600 26px ' + fam;
    g.fillText('ISLAND SURVIVAL SIMULATOR', 84, 118);
    g.fillStyle = 'rgba(160,214,226,0.35)';
    g.font = '600 26px ' + fam;
    g.fillText('무인도 생존 시뮬레이터', 84, 160);

    // 섬 이름
    g.fillStyle = '#8fe3c8';
    g.font = '700 44px ' + fam;
    g.fillText(S.island.icon + '  ' + S.island.name, 84, 320);

    // 생존 일수
    g.fillStyle = '#ffffff';
    g.font = '800 168px ' + fam;
    const dayTxt = String(e.day || S.day);
    g.fillText(dayTxt, 78, 500);
    const dw = g.measureText(dayTxt).width;
    g.fillStyle = '#cfe9f2';
    g.font = '700 56px ' + fam;
    g.fillText('일 생존', 78 + dw + 22, 500);

    // 결말 뱃지
    const label = Core.endingLabel(e);
    g.font = '700 34px ' + fam;
    const lw = g.measureText(label).width + 64;
    g.fillStyle = e.type === 'death' ? 'rgba(220,110,110,0.18)' : 'rgba(107,227,188,0.16)';
    roundRect(g, 84, 545, lw, 66, 33);
    g.fill();
    g.strokeStyle = e.type === 'death' ? 'rgba(226,130,130,0.6)' : 'rgba(122,232,197,0.55)';
    g.lineWidth = 2;
    roundRect(g, 84, 545, lw, 66, 33);
    g.stroke();
    g.fillStyle = e.type === 'death' ? '#f0b3b3' : '#a6f0d6';
    g.fillText(label, 116, 590);

    // 칭호
    if (e.title) {
      g.fillStyle = '#e8d9a8';
      g.font = '600 38px ' + fam;
      g.fillText(e.title.icon + '  ' + e.title.name, 84, 676);
    }

    // 지표 바
    const stats = [
      ['체력', S.hp, '#ef6f6f'],
      ['수분', S.water, '#5cc8f0'],
      ['허기', S.hunger, '#f0b45c'],
      ['멘탈', S.mental, '#b79cf5']
    ];
    stats.forEach((st, i) => {
      const y = 748 + i * 60;
      g.fillStyle = 'rgba(255,255,255,0.72)';
      g.font = '600 28px ' + fam;
      g.fillText(st[0], 84, y + 20);
      const bx = 190, bw = 520, bh = 16;
      g.fillStyle = 'rgba(255,255,255,0.12)';
      roundRect(g, bx, y + 2, bw, bh, 8); g.fill();
      g.fillStyle = st[2];
      roundRect(g, bx, y + 2, Math.max(8, bw * (st[1] / 100)), bh, 8); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.font = '700 26px ' + fam;
      g.fillText(String(Math.round(st[1])), bx + bw + 22, y + 20);
    });

    // 소지품 · 업적
    g.fillStyle = 'rgba(160,214,226,0.6)';
    g.font = '600 26px ' + fam;
    const items = S.items.map((k) => { const it = Core.itemOf(k); return it ? it.icon + ' ' + it.name : k; }).join('   ');
    g.fillText('표류 소지품', 84, 1030);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.font = '600 30px ' + fam;
    g.fillText(items || '-', 84, 1068);

    if (e.achievements && e.achievements.length) {
      g.fillStyle = 'rgba(207,233,242,0.8)';
      g.font = '600 27px ' + fam;
      g.fillText(e.achievements.slice(0, 5).join('  ·  '), 84, 1116);
    }

    // 요약
    g.fillStyle = 'rgba(230,245,248,0.92)';
    g.font = '500 31px ' + fam;
    drawWrapped(g, e.summary || '', 84, 1172, 900, 44, 2);

    // 하단 스크림 (글자 가독성)
    const foot = g.createLinearGradient(0, 1200, 0, 1346);
    foot.addColorStop(0, 'rgba(3,14,20,0)');
    foot.addColorStop(1, 'rgba(3,14,20,0.9)');
    g.fillStyle = foot;
    g.fillRect(0, 1200, W, 150);

    // 하단
    g.fillStyle = 'rgba(150,196,208,0.75)';
    g.font = '500 23px ' + fam;
    g.fillText('무인도 생존 시뮬레이터 · 3종의 섬 · 38가지 이벤트 · 4가지 결말', 84, 1284);
    g.fillStyle = 'rgba(150,218,228,0.9)';
    g.font = '600 24px ' + fam;
    g.fillText('bunsinkomo.github.io/minwon24-guide/island/', 84, 1318);

    // 테두리
    g.strokeStyle = 'rgba(140,200,215,0.16)';
    g.lineWidth = 3;
    roundRect(g, 24, 24, W - 48, H - 48, 36);
    g.stroke();

    return c;
  }

  function canvasToBlob(c) {
    return new Promise((res) => {
      if (c.toBlob) c.toBlob((b) => res(b), 'image/png');
      else res(null);
    });
  }

  async function downloadCard() {
    const c = drawCard();
    const name = 'island-survival-' + (S.over ? S.over.day : S.day) + 'days.png';
    lastCardBlob = await canvasToBlob(c);
    const a = document.createElement('a');
    a.download = name;
    if (lastCardBlob) {
      a.href = URL.createObjectURL(lastCardBlob);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } else {
      a.href = c.toDataURL('image/png');
      document.body.appendChild(a); a.click(); a.remove();
    }
    toast('카드 이미지를 저장했다');
  }

  async function copyResult() {
    const text = Core.shareText(S);
    try {
      await navigator.clipboard.writeText(text);
      toast('결과 텍스트를 복사했다');
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('결과 텍스트를 복사했다'); }
      catch (e2) { toast('복사에 실패했다. 길게 눌러 선택해 주세요.'); }
      ta.remove();
    }
  }

  async function shareResult() {
    const text = Core.shareText(S);
    const c = drawCard();
    lastCardBlob = await canvasToBlob(c);
    const file = lastCardBlob ? new File([lastCardBlob], 'island-survival.png', { type: 'image/png' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: '무인도 생존 시뮬레이터', text });
        return;
      } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyResult();
  }

  let toastTimer = null;
  function toast(msg) {
    let t = $('#toast');
    if (!t) { t = el('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
  }

  /* ── 이벤트 연결 ────────────────────────────────────── */
  function bind() {
    $('#btn-start').onclick = () => {
      if (savedGame && !confirm('저장된 판이 있다. 새로 시작하면 이어하기 기록이 사라진다.')) return;
      startGame();
    };
    $('#btn-how').onclick = () => $('#how-modal').classList.remove('hidden');
    $('#how-close').onclick = () => $('#how-modal').classList.add('hidden');
    $('#craft-close').onclick = () => $('#craft-modal').classList.add('hidden');
    $('#btn-png').onclick = downloadCard;
    $('#btn-copy').onclick = copyResult;
    $('#btn-share').onclick = shareResult;
    $('#btn-again').onclick = () => { renderStart(); show('screen-start'); };
    $('#btn-quit').onclick = () => {
      if (S && !S.over) saveGame();
      renderStart();
      show('screen-start');
    };
    document.querySelectorAll('.modal').forEach((m) => {
      m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'event-modal') m.classList.add('hidden'); });
    });
  }

  bind();
  renderStart();


  // PWA
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
