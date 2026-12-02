/* 무인도 생존 시뮬레이터 — 화면 · 연출 · 공유 카드 (한/영 공용)
   Island Survival Simulator — UI, shared by both language pages. */
(function () {
  'use strict';
  const html = document.documentElement;
  const Core = window.IslandCore;
  const LANG = html.getAttribute('data-lang') === 'en' ? 'en' : 'ko';
  const BASE = html.getAttribute('data-base') || './';
  const HREF = { ko: html.getAttribute('data-href-ko') || './', en: html.getAttribute('data-href-en') || './en/' };
  Core.setLang(LANG);

  const T = (k, v) => Core.t(k, v);
  const $ = (s, r) => (r || document).querySelector(s);
  const HKEY = 'island-survival-history-v2-' + LANG;
  const SKEY = 'island-survival-save-v2-' + LANG;
  const EKEY = 'island-survival-endings-v2-' + LANG;

  let S = null;
  let savedGame = null;
  let busy = false;
  let lastCardBlob = null;
  let activeSeed = Core.normalizeSeed(new URLSearchParams(location.search).get('seed'));

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const show = (id) => document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));

  /* ── 정적 문구 채우기 ───────────────────────────────── */
  function applyStatic() {
    document.querySelectorAll('[data-i18n]').forEach((n) => { n.textContent = T(n.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-i18n-html]').forEach((n) => { n.innerHTML = T(n.getAttribute('data-i18n-html')); });
    document.querySelectorAll('[data-i18n-aria]').forEach((n) => { n.setAttribute('aria-label', T(n.getAttribute('data-i18n-aria'))); });
    const ph = $('#seedInput');
    if (ph) ph.setAttribute('placeholder', T('ui.seedPlaceholder'));
    const seedInput = $('#seedInput');
    if (seedInput) seedInput.setAttribute('aria-label', T('ui.seedTitle'));
    document.querySelectorAll('.lang-switch a').forEach((a) => {
      const code = a.getAttribute('data-lang');
      a.href = HREF[code] + (activeSeed ? '?seed=' + encodeURIComponent(activeSeed) : '');
      a.classList.toggle('on', code === LANG);
      if (code === LANG) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    $$('[data-privacy]').forEach((a) => { a.href = BASE + 'privacy.html'; });
  }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ── 시작 화면 ───────────────────────────────────────── */
  function renderStart() {
    renderContinue();
    renderDex();
    renderHistory();
    renderSeed();
    const box = $('#history');
    if (box && !box.children.length) box.appendChild(el('p', 'history-empty', T('ui.historyEmpty')));
  }

  function renderSeed() {
    const daily = $('#dailyCode');
    if (daily) daily.textContent = Core.dailySeed();
    const note = $('#seedNote');
    const input = $('#seedInput');
    const start = $('#btn-start');
    if (input && activeSeed) input.value = activeSeed;
    if (note) {
      note.hidden = !activeSeed;
      note.textContent = activeSeed ? T('ui.seedActive', { seed: activeSeed }) : '';
    }
    if (start) start.textContent = activeSeed ? T('ui.startSeed') : T('ui.start');
    const more = $('#seedMore');
    if (more && activeSeed) more.open = true;
  }

  function renderContinue() {
    savedGame = loadSave();
    const wrap = $('#continueWrap');
    if (!wrap) return;
    wrap.innerHTML = '';
    const usable = savedGame && (!activeSeed || savedGame.seed === activeSeed);
    wrap.hidden = !usable;
    if (!usable) return;
    const b = el('button', 'continue-btn');
    b.appendChild(el('span', 'cb-label', T('ui.continueLabel')));
    b.appendChild(el('span', 'cb-meta', 'Day ' + savedGame.day + ' · ' + savedGame.island.icon + ' ' + Core.islandName(savedGame.island)));
    b.setAttribute('aria-label', T('ui.continueLabel') + ': Day ' + savedGame.day + ', ' + Core.islandName(savedGame.island));
    b.onclick = () => startGame(savedGame);
    wrap.appendChild(b);
    wrap.appendChild(el('p', 'continue-note', T('ui.continueNote')));
  }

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
    head.appendChild(el('span', '', T('ui.dexTitle')));
    head.appendChild(el('b', 'dex-count', n + ' / ' + Core.ENDINGS.length));
    box.appendChild(head);
    const list = el('div', 'dex-list');
    Core.ENDINGS.forEach((e) => {
      const on = !!got[e.type];
      const name = T('endingNames.' + e.type);
      const chip = el('span', 'dex-chip' + (on ? ' got' : ''), on ? e.icon + ' ' + name : '❔ ???');
      chip.setAttribute('aria-label', on ? name : '???');
      list.appendChild(chip);
    });
    box.appendChild(list);
    if (n === Core.ENDINGS.length) box.appendChild(el('p', 'dex-done', T('ui.dexDone')));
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
  function renderHistory() {
    const box = $('#history');
    if (!box) return;
    const hist = loadHistory();
    box.innerHTML = '';
    if (!hist.length) return;
    const best = hist.reduce((a, b) => (b.day > a.day ? b : a), hist[0]);
    const head = el('div', 'history-head');
    head.appendChild(el('span', '', T('ui.historyTitle')));
    head.appendChild(el('span', 'history-best', T('ui.best', { n: best.day })));
    box.appendChild(head);
    hist.slice(0, 4).forEach((h) => {
      const row = el('div', 'history-row');
      row.appendChild(el('span', 'hr-icon', h.icon || '🏝️'));
      row.appendChild(el('span', 'hr-main', T('islands.' + h.island + '.name')));
      row.appendChild(el('span', 'hr-day', T('ui.dayN', { n: h.day })));
      row.appendChild(el('span', 'hr-end', Core.endingLabel({ type: h.type, causeKey: h.causeKey })));
      box.appendChild(row);
    });
  }

  function renderHow() {
    const box = $('#howBody');
    if (!box) return;
    box.innerHTML = '';
    (T('ui.howSteps') || []).forEach((p) => {
      const item = el('p');
      item.innerHTML = p;
      box.appendChild(item);
    });
  }

  /* ── 가이드 ─────────────────────────────────────────── */
  function renderGuide() {
    const box = $('#guideBody');
    if (!box) return;
    box.innerHTML = '';
    box.appendChild(el('p', 'guide-intro', T('guide.intro')));
    (T('guide.sections') || []).forEach((sec) => {
      const h = el('h3', 'guide-h', sec.h);
      const p = el('p', 'guide-p', sec.p);
      box.appendChild(h);
      box.appendChild(p);
    });
    box.appendChild(el('h3', 'guide-h', T('guide.endingsTitle')));
    const list = el('ul', 'guide-ends');
    (T('guide.endings') || []).forEach((e) => {
      const li = el('li', 'guide-end');
      li.appendChild(el('b', '', e.icon + ' ' + e.name));
      li.appendChild(el('span', '', e.cond));
      list.appendChild(li);
    });
    box.appendChild(list);
    box.appendChild(el('h3', 'guide-h', T('guide.rankTitle')));
    box.appendChild(el('p', 'guide-p', T('guide.rankBody')));
    box.appendChild(el('h3', 'guide-h', T('guide.seedTitle')));
    box.appendChild(el('p', 'guide-p', T('guide.seedBody')));
    box.appendChild(el('h3', 'guide-h', T('guide.storageTitle')));
    box.appendChild(el('p', 'guide-p', T('guide.storageBody')));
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
  function startGame(resume, seedCode) {
    const useSeed = seedCode || activeSeed;
    if (resume && resume.items) {
      S = Core.activate(resume);
    } else {
      S = Core.newGame({ seed: useSeed });
    }
    lastCardBlob = null;
    $('#log').innerHTML = '';
    show('screen-game');
    $('#islandChip').textContent = S.island.icon + ' ' + Core.islandName(S.island);
    const seedChip = $('#seedChip');
    if (seedChip) seedChip.textContent = T('ui.seedBadge', { seed: S.seed });
    dayHeader();
    const intro = [];
    const itemsText = S.items.map((k) => { const i = Core.itemOf(k); return i ? i.icon + ' ' + Core.itemName(k) : k; }).join(', ') || T('logIntro.empty');
    if (S.resumed) {
      intro.push({ t: 'story', text: T('logIntro.resume1', { day: S.day, icon: S.island.icon, island: Core.islandName(S.island) }) });
      intro.push({ t: 'story', text: T('logIntro.resume2', { tag: T('islands.' + S.island.key + '.tag'), desc: T('islands.' + S.island.key + '.desc') }) });
      intro.push({ t: 'story', text: T('logIntro.resume3', { items: itemsText }) });
    } else {
      intro.push({ t: 'story', text: T('logIntro.new1') });
      intro.push({ t: 'story', text: T('logIntro.new2', { icon: S.island.icon, island: Core.islandName(S.island), tag: T('islands.' + S.island.key + '.tag'), desc: T('islands.' + S.island.key + '.desc') }) });
      intro.push({ t: 'story', text: T('logIntro.new3', { items: itemsText }) });
      intro.push({ t: 'story', text: T('logIntro.new4') });
    }
    appendLog(intro);
    renderAll();
    saveGame();
  }

  function dayHeader() {
    const wrap = el('div', 'log-day');
    wrap.appendChild(el('span', 'd-num', T('ui.day') + ' ' + S.day));
    wrap.appendChild(el('span', 'd-txt', Core.islandName(S.island)));
    $('#log').appendChild(wrap);
    scrollLog();
  }

  /* ── 렌더링 ─────────────────────────────────────────── */
  const STATS = [
    { k: 'hp', icon: '❤️' },
    { k: 'water', icon: '💧' },
    { k: 'hunger', icon: '🍖' },
    { k: 'mental', icon: '🧠' }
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
      row.setAttribute('aria-label', Core.statName(st.k) + ' ' + v);
      box.appendChild(row);
    });
  }

  function renderInv() {
    const box = $('#inv');
    box.innerHTML = '';
    S.items.forEach((k) => {
      const it = Core.itemOf(k);
      if (!it) return;
      const name = Core.itemName(k);
      const desc = T('items.' + k + '.desc');
      const chip = el('span', 'chip item');
      chip.appendChild(el('span', 'c-ico', it.icon));
      chip.appendChild(el('span', 'c-txt', name));
      chip.title = desc;
      chip.setAttribute('role', 'button');
      chip.setAttribute('tabindex', '0');
      chip.setAttribute('aria-label', name + ': ' + desc);
      const showInfo = () => toast(T('toast.item', { icon: it.icon, name, desc }));
      chip.onclick = showInfo;
      chip.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showInfo(); }
      };
      box.appendChild(chip);
    });
    const resIcons = { wood: '🪵', stone: '🪨', fiber: '🌿' };
    ['wood', 'stone', 'fiber'].forEach((k) => {
      if (!S.res[k]) return;
      const chip = el('span', 'chip res');
      chip.textContent = resIcons[k] + ' ' + S.res[k];
      chip.setAttribute('role', 'button');
      chip.setAttribute('tabindex', '0');
      chip.setAttribute('aria-label', Core.resName(k) + ' ' + S.res[k]);
      chip.onclick = () => toast(T('toast.res', { icon: resIcons[k], name: Core.resName(k) }));
      box.appendChild(chip);
    });
    const badges = [];
    if (S.fire) badges.push(T('badges.fire'));
    if (S.shelter) badges.push(T('badges.shelter', { n: S.shelter }));
    if (S.purifier) badges.push(T('badges.purifier'));
    if (S.raft) badges.push(T('badges.raft', { n: S.raft }));
    if (S.signal) badges.push(T('badges.signal', { n: S.signal }));
    if (S.radio) badges.push(T('badges.radio'));
    badges.forEach((b) => box.appendChild(el('span', 'chip badge', b)));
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
      b.title = a.desc;
      b.onclick = () => onAction(a.id);
      box.appendChild(b);
    });
  }

  function renderAll() {
    $('#dayNum').textContent = S.day;
    $('#islandChip').textContent = S.island.icon + ' ' + Core.islandName(S.island);
    renderStats();
    renderInv();
    renderActions();
  }

  function compact(lines) {
    const out = [];
    (lines || []).forEach((l) => {
      if (!l) return;
      if (l.t !== 'delta') { out.push(l); return; }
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
      appendLog([{ t: 'bad', text: T('ui.errUnexpected') }]);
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
      $('#evTitle').textContent = T('events.' + ev.id + '.title');
      $('#evText').textContent = T('events.' + ev.id + '.text');
      const box = $('#evChoices');
      box.innerHTML = '';
      ev.choices.forEach((c, i) => {
        if (c.cond && !c.cond(S)) return;
        const label = Core.getPath('events.' + ev.id + '.choices.' + c.id + '.label') || '';
        const b = el('button', 'choice');
        b.appendChild(el('span', 'ch-num', String(box.children.length + 1)));
        b.appendChild(el('span', 'ch-label', label));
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
    if (!recs.length) list.appendChild(el('p', 'history-empty', T('ui.craftEmpty')));
    recs.forEach((r) => {
      const row = el('div', 'recipe' + (r.disabled ? ' disabled' : ''));
      const head = el('div', 'r-head');
      head.appendChild(el('span', 'r-ico', r.icon));
      head.appendChild(el('span', 'r-name', r.name));
      head.appendChild(el('span', 'r-res', r.res));
      row.appendChild(head);
      row.appendChild(el('p', 'r-desc', r.desc || ''));
      const cost = el('div', 'r-cost');
      Object.keys(r.cost).forEach((k) => {
        const have = S.res[k] || 0;
        const need = r.cost[k];
        const c = el('span', 'cost-chip' + (have < need ? ' lack' : ''), T('ui.costChip', { name: Core.resName(k), have, need }));
        cost.appendChild(c);
      });
      if (r.hint) cost.appendChild(el('span', 'cost-hint', r.hint));
      row.appendChild(cost);
      const btn = el('button', 'r-btn', r.disabled ? T('ui.craftLack') : T('ui.craftMake'));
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
      appendLog([{ t: 'bad', text: T('ui.errUnexpected') }]);
    } finally {
      if (!S.over) setBusy(false);
    }
  }

  /* ── 엔딩 ───────────────────────────────────────────── */
  function finishGame() {
    const e = S.over;
    if (!e) return;
    setBusy(true);
    clearSave();
    saveEnding(e.type);
    saveHistory({
      day: e.day, type: e.type, causeKey: e.causeKey,
      island: S.island.key, icon: S.island.icon,
      rank: e.rank, seed: S.seed, at: Date.now()
    });

    const info = $('#endInfo');
    info.innerHTML = '';
    const badge = el('div', 'end-badge ' + e.type);
    badge.textContent = Core.endingLabel(e);
    info.appendChild(badge);
    info.appendChild(el('h2', 'end-title', e.title ? e.title.icon + ' ' + Core.titleName(e.title) : ''));

    const rankBox = el('div', 'end-rank');
    rankBox.appendChild(el('span', 'er-label', T('card.rank')));
    rankBox.appendChild(el('span', 'er-letter rank-' + e.rank, e.rank));
    info.appendChild(rankBox);

    const grid = el('div', 'end-grid');
    const cells = [
      [T('ui.cellDays'), T('ui.daysUnit', { n: e.day || S.day })],
      [T('ui.cellIsland'), S.island.icon + ' ' + Core.islandName(S.island)],
      [T('ui.cellEnding'), Core.endingLabel(e)],
      [T('ui.cellSeed'), S.seed || '-']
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
      e.achievements.forEach((a) => ac.appendChild(el('span', 'ach-chip', Core.achievementName(a))));
      info.appendChild(ac);
    }
    const epitaph = Core.epitaphOf(S);
    if (epitaph) info.appendChild(el('p', 'end-epitaph', '“' + epitaph + '”'));
    info.appendChild(el('p', 'end-summary', Core.summaryOf(S)));

    const img = drawCardImage();
    const holder = $('#endCardImg');
    holder.innerHTML = '';
    if (img) holder.appendChild(img);
    else {
      const c = drawCard();
      c.className = 'share-img';
      holder.appendChild(c);
    }

    show('screen-end');
    window.scrollTo(0, 0);
    busy = false;
  }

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
    img.alt = T('ui.cardAlt', { n: S.over ? S.over.day : S.day });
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

  const FONT_KO = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","Noto Sans CJK KR",sans-serif';
  const FONT_EN = '"Helvetica Neue","Segoe UI","Roboto","Noto Sans","Liberation Sans","DejaVu Sans","Noto Sans CJK KR",Arial,sans-serif';
  const FONT = LANG === 'ko' ? FONT_KO : FONT_EN;

  function drawCard() {
    const W = 1080, H = 1350;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    c.className = 'share-canvas';
    const g = c.getContext('2d');
    const e = S.over || {};
    const fam = FONT;
    const rank = e.rank || Core.rankOf(S);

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
      const x = (((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1 * W;
      const y = (((Math.sin(i * 78.233) * 12543.213) % 1) + 1) % 1 * H * 0.6;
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

    // 야자수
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
    g.fillText(T('card.top'), 84, 118);
    g.fillStyle = 'rgba(160,214,226,0.35)';
    g.font = '600 24px ' + fam;
    g.fillText(T('card.sub'), 84, 158);

    // 섬 이름
    g.fillStyle = '#8fe3c8';
    g.font = '700 42px ' + fam;
    g.fillText(S.island.icon + '  ' + Core.islandName(S.island), 84, 268);

    // 생존 일수
    g.fillStyle = '#ffffff';
    g.font = '800 150px ' + fam;
    const dayTxt = String(e.day || S.day);
    g.fillText(dayTxt, 78, 452);
    const dw = g.measureText(dayTxt).width;
    g.fillStyle = '#cfe9f2';
    g.font = '700 48px ' + fam;
    g.fillText(T('card.daysUnit'), 78 + dw + 24, 448);

    // 등급 (오른쪽, 달 아래)
    const rx = 930, ry = 452;
    g.beginPath(); g.arc(rx, ry, 92, 0, Math.PI * 2);
    g.fillStyle = 'rgba(95,227,182,0.08)'; g.fill();
    g.strokeStyle = 'rgba(122,232,197,0.45)'; g.lineWidth = 3; g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#a6f0d6';
    g.font = '700 24px ' + fam;
    g.fillText(T('card.rank'), rx, ry - 34);
    g.fillStyle = '#ffffff';
    g.font = '800 88px ' + fam;
    g.fillText(rank, rx, ry + 44);
    g.textAlign = 'left';

    // 결말 뱃지
    const label = Core.endingLabel(e);
    g.font = '700 32px ' + fam;
    const lw = g.measureText(label).width + 64;
    g.fillStyle = e.type === 'death' ? 'rgba(220,110,110,0.18)' : 'rgba(107,227,188,0.16)';
    roundRect(g, 84, 500, lw, 64, 32);
    g.fill();
    g.strokeStyle = e.type === 'death' ? 'rgba(226,130,130,0.6)' : 'rgba(122,232,197,0.55)';
    g.lineWidth = 2;
    roundRect(g, 84, 500, lw, 64, 32);
    g.stroke();
    g.fillStyle = e.type === 'death' ? '#f0b3b3' : '#a6f0d6';
    g.fillText(label, 116, 543);

    // 칭호
    if (e.title) {
      g.fillStyle = '#e8d9a8';
      g.font = '600 36px ' + fam;
      g.fillText(e.title.icon + '  ' + Core.titleName(e.title), 84, 622);
    }

    // 지표 바
    const stats = [
      [Core.statName('hp'), S.hp, '#ef6f6f'],
      [Core.statName('water'), S.water, '#5cc8f0'],
      [Core.statName('hunger'), S.hunger, '#f0b45c'],
      [Core.statName('mental'), S.mental, '#b79cf5']
    ];
    const barX = LANG === 'ko' ? 190 : 246;
    const barW = LANG === 'ko' ? 520 : 470;
    stats.forEach((st, i) => {
      const y = 690 + i * 56;
      g.fillStyle = 'rgba(255,255,255,0.72)';
      g.font = '600 27px ' + fam;
      g.fillText(st[0], 84, y + 18);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      roundRect(g, barX, y + 1, barW, 15, 8); g.fill();
      g.fillStyle = st[2];
      roundRect(g, barX, y + 1, Math.max(8, barW * (st[1] / 100)), 15, 8); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.font = '700 24px ' + fam;
      g.fillText(String(Math.round(st[1])), barX + barW + 20, y + 18);
    });

    // 소지품
    g.fillStyle = 'rgba(160,214,226,0.6)';
    g.font = '600 24px ' + fam;
    g.fillText(T('card.items'), 84, 942);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.font = '600 28px ' + fam;
    const items = S.items.map((k) => { const it = Core.itemOf(k); return it ? it.icon + ' ' + Core.itemName(k) : k; }).join('   ');
    g.fillText(items || '-', 84, 980);

    // 업적
    if (e.achievements && e.achievements.length) {
      g.fillStyle = 'rgba(207,233,242,0.75)';
      g.font = '600 24px ' + fam;
      g.fillText(e.achievements.slice(0, 5).map(Core.achievementName).join('  ·  '), 84, 1024);
    }

    // 한 줄 사인 / 결말
    const epi = Core.epitaphOf(S);
    if (epi) {
      g.fillStyle = 'rgba(232,217,168,0.85)';
      g.font = '700 34px ' + fam;
      drawWrapped(g, '“' + epi + '”', 84, 1080, 900, 44, 2);
    }

    // 하단 스크림
    const foot = g.createLinearGradient(0, 1150, 0, 1346);
    foot.addColorStop(0, 'rgba(3,14,20,0)');
    foot.addColorStop(1, 'rgba(3,14,20,0.92)');
    g.fillStyle = foot;
    g.fillRect(0, 1150, W, 200);

    // 하단: 태그라인 · 시드 · URL
    g.fillStyle = 'rgba(150,196,208,0.7)';
    g.font = '500 21px ' + fam;
    g.fillText(T('card.footer'), 84, 1206);

    const seedTxt = T('card.seed') + ' ' + (S.seed || '-');
    g.font = '700 24px ' + fam;
    const sw = g.measureText(seedTxt).width + 40;
    g.fillStyle = 'rgba(95,227,182,0.12)';
    roundRect(g, 84, 1222, sw, 48, 24); g.fill();
    g.strokeStyle = 'rgba(122,232,197,0.4)'; g.lineWidth = 2;
    roundRect(g, 84, 1222, sw, 48, 24); g.stroke();
    g.fillStyle = '#a6f0d6';
    g.fillText(seedTxt, 104, 1254);

    g.fillStyle = 'rgba(150,218,228,0.9)';
    g.font = '600 22px ' + fam;
    g.textAlign = 'right';
    g.fillText(T('card.url'), W - 84, 1254);
    g.textAlign = 'left';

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
    const name = 'island-survival-' + (S.over ? S.over.day : S.day) + 'days-' + (S.seed || 'seed') + '.png';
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
    toast(T('toast.cardSaved'));
  }

  async function copyText(text, okMsg, failMsg) {
    try {
      await navigator.clipboard.writeText(text);
      toast(okMsg);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
      toast(ok ? okMsg : failMsg);
      return ok;
    }
  }

  function copyResult() {
    return copyText(Core.shareText(S), T('toast.copied'), T('toast.copyFail'));
  }
  function copySeedLink() {
    if (!S || !S.seed) return;
    return copyText(Core.seedUrl(S.seed), T('toast.linkCopied'), T('toast.linkFail'));
  }

  async function shareResult() {
    const text = Core.shareText(S);
    const c = drawCard();
    lastCardBlob = await canvasToBlob(c);
    const file = lastCardBlob ? new File([lastCardBlob], 'island-survival.png', { type: 'image/png' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: T('ui.logo1') + ' ' + T('ui.logo2'), text });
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
    toastTimer = setTimeout(() => t.classList.remove('on'), 2400);
  }

  /* ── 시드 진입 ──────────────────────────────────────── */
  function startWithSeed(code) {
    const norm = Core.normalizeSeed(code);
    if (!norm) {
      const note = $('#seedNote');
      if (note) { note.hidden = false; note.textContent = T('ui.seedInvalid'); }
      return;
    }
    activeSeed = norm;
    applyStatic();
    renderSeed();
    if (history.replaceState) history.replaceState(null, '', '?seed=' + encodeURIComponent(norm));
    if (savedGame && !confirm(T('ui.confirmNew'))) return;
    startGame(null, norm);
  }

  /* ── 이벤트 연결 ────────────────────────────────────── */
  function bind() {
    const start = $('#btn-start');
    if (start) start.onclick = () => {
      if (savedGame && !confirm(T('ui.confirmNew'))) return;
      startGame(null, activeSeed);
    };
    const daily = $('#btn-daily');
    if (daily) daily.onclick = () => startWithSeed(Core.dailySeed());
    const form = $('#seedForm');
    if (form) form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      startWithSeed(($('#seedInput') || {}).value || '');
    });
    const how = $('#btn-how');
    if (how) how.onclick = () => $('#how-modal').classList.remove('hidden');
    const howClose = $('#how-close');
    if (howClose) howClose.onclick = () => $('#how-modal').classList.add('hidden');
    const craftClose = $('#craft-close');
    if (craftClose) craftClose.onclick = () => $('#craft-modal').classList.add('hidden');
    $('#btn-png').onclick = downloadCard;
    $('#btn-copy').onclick = copyResult;
    $('#btn-share').onclick = shareResult;
    $('#btn-seedlink').onclick = copySeedLink;
    $('#btn-again').onclick = () => {
      activeSeed = null;
      if (history.replaceState) history.replaceState(null, '', location.pathname);
      applyStatic();
      renderStart();
      show('screen-start');
    };
    $('#btn-retry').onclick = () => {
      const retrySeed = S && S.seed;
      if (!retrySeed) return;
      activeSeed = retrySeed;
      applyStatic();
      if (history.replaceState) history.replaceState(null, '', '?seed=' + encodeURIComponent(retrySeed));
      startGame(null, retrySeed);
    };
    $('#btn-quit').onclick = () => {
      if (S && !S.over) saveGame();
      renderStart();
      show('screen-start');
    };
    document.querySelectorAll('.modal').forEach((m) => {
      m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'event-modal') m.classList.add('hidden'); });
    });
  }

  applyStatic();
  renderHow();
  renderGuide();
  bind();
  renderStart();


  // PWA
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(BASE + 'sw.js', { scope: BASE }).catch(() => {});
    });
  }
})();
