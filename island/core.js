/* 무인도 생존 시뮬레이터 — 게임 엔진 (DOM 비의존 · 한/영 공용)
   Island Survival Simulator — game engine (no DOM, shared by ko/en). */
window.IslandCore = (function () {
  'use strict';

  const D = window.IslandData;
  const clamp = (v, a = 0, b = 100) => (v < a ? a : v > b ? b : v);

  /* ── 언어 ─────────────────────────────────────────────── */
  let Lang = (window.IslandLangs && (window.IslandLangs.ko || Object.values(window.IslandLangs)[0])) || {};
  let LANG_CODE = 'ko';

  function setLang(code) {
    if (window.IslandLangs && window.IslandLangs[code]) {
      Lang = window.IslandLangs[code];
      LANG_CODE = code;
    }
    return LANG_CODE;
  }
  function getPath(path) {
    return String(path).split('.').reduce((o, k) => (o == null ? null : o[k]), Lang);
  }
  function fill(str, vars) {
    return String(str).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? vars[k] : m));
  }
  function t(path, vars) {
    const v = getPath(path);
    if (v === undefined || v === null) return path;
    return typeof v === 'string' ? fill(v, vars) : v;
  }
  const statName = (k) => t('stats.' + k);
  const resName = (k) => t('res.' + k);
  function itemOf(key) { return D.ITEMS.find((i) => i.key === key); }
  function itemName(key) { const it = itemOf(key); return it ? t('items.' + key + '.name') : key; }
  function islandName(island) { return t('islands.' + island.key + '.name'); }

  /* ── 시드 · 결정론적 난수 ─────────────────────────────── */
  const WORDS = ['TIDE', 'REEF', 'PALM', 'SALT', 'WAVE', 'CORAL', 'DRIFT', 'DUNE', 'STORM', 'LAGOON', 'SHELL', 'FERN', 'ASH', 'CLIFF', 'MIST'];
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function hash32(str) {
    let h = 1779033703 ^ String(str).length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      h ^= h >>> 16;
      return h >>> 0;
    };
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let x = Math.imul(a ^ (a >>> 15), 1 | a);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  let RNG = Math.random;
  let seed = null;
  let rngCalls = 0;

  function normalizeSeed(raw) {
    if (raw === undefined || raw === null) return null;
    const s = String(raw).trim().toUpperCase().replace(/\s+/g, '-');
    if (!/^[A-Z0-9-]{1,16}$/.test(s)) return null;
    if (s.replace(/-/g, '').length < 1) return null;
    return s;
  }
  function setSeed(raw) {
    const s = normalizeSeed(raw);
    seed = s;
    rngCalls = 0;
    if (s) {
      const base = mulberry32(hash32('island-survival:' + s)());
      RNG = function () { rngCalls++; return base(); };
    } else {
      RNG = function () { rngCalls++; return Math.random(); };
    }
    return seed;
  }
  function fastForward(n) {
    const k = Math.max(0, Math.min(1000000, Math.floor(n) || 0));
    for (let i = 0; i < k; i++) RNG();
    return rngCalls;
  }
  function randomSeed() {
    const w = WORDS[Math.floor(Math.random() * WORDS.length)];
    let c = '';
    for (let i = 0; i < 4; i++) c += ALPHA[Math.floor(Math.random() * ALPHA.length)];
    return w + '-' + c;
  }
  function dailySeed(date) {
    const d = date instanceof Date ? date : new Date();
    const p = (n) => (n < 10 ? '0' + n : String(n));
    return 'DAILY-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
  }
  function playUrl() { return (Lang && Lang.url) || 'https://bunsinkomo.github.io/minwon24-guide/island/'; }
  function seedUrl(s) {
    const base = playUrl();
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'seed=' + encodeURIComponent(s);
  }

  const rand = (a, b) => a + Math.floor(RNG() * (b - a + 1));
  const chance = (p) => RNG() < p;
  const pick = (arr) => arr[Math.floor(RNG() * arr.length)];
  const L = (type, text) => ({ t: type, text });
  const D_ = (text) => ({ t: 'delta', text });

  const EVENT_RATE = 0.62;
  const MAX_DAY = 60;
  const SAVE_VERSION = 2;
  const ENDINGS = [
    { type: 'rescue', icon: '🚢' },
    { type: 'raft', icon: '🛶' },
    { type: 'king', icon: '👑' },
    { type: 'death', icon: '💀' }
  ];
  const RANK_STEPS = [['S', 345], ['A', 225], ['B', 170], ['C', 130], ['D', 95]];

  function has(s, key) { return s.items.indexOf(key) >= 0; }
  function newRngState() { return { seed, calls: rngCalls }; }

  /* ── 새 게임 ─────────────────────────────────────────── */
  function newGame(opts) {
    opts = opts || {};
    const wanted = normalizeSeed(opts.seed);
    setSeed(wanted || randomSeed());

    const island = pick(D.ISLANDS);
    const pool = D.ITEMS.slice();
    const items = [];
    while (items.length < 2 && pool.length) {
      items.push(pool.splice(Math.floor(RNG() * pool.length), 1)[0].key);
    }
    const s = {
      v: SAVE_VERSION,
      lang: LANG_CODE,
      seed,
      day: 1,
      hp: 100, water: 100, hunger: 100, mental: 100,
      island,
      items,
      res: { wood: 0, stone: 0, fiber: 0 },
      fire: false, shelter: 0, purifier: false, raft: 0, signal: 0, radio: false,
      flags: {},
      stats: { actions: 0, explore: 0, water: 0, food: 0, crafted: 0, signals: 0, events: 0, kills: 0 },
      log: [],
      over: null,
      startedAt: Date.now()
    };
    if (items.indexOf('chocolate') >= 0) s.mental = clamp(s.mental + 6);
    return s;
  }

  /* ── 효과 적용 ──────────────────────────────────────── */
  function applyEff(s, e) {
    const notes = [];
    if (!e) return notes;
    const add = (k, v) => {
      if (!v) return;
      s[k] = clamp(s[k] + v);
      notes.push(D_(statName(k) + ' ' + (v > 0 ? '+' : '') + v));
    };
    add('hp', e.hp); add('water', e.water); add('hunger', e.hunger); add('mental', e.mental);

    if (e.res) {
      Object.keys(e.res).forEach((k) => {
        const v = e.res[k];
        if (!v) return;
        s.res[k] = Math.max(0, s.res[k] + v);
        notes.push(D_(resName(k) + ' ' + (v > 0 ? '+' : '') + v));
      });
    }
    if (e.fire && !s.fire) { s.fire = true; notes.push(L('good', t('notes.fire'))); }
    if (e.shelter !== undefined && e.shelter > s.shelter) {
      s.shelter = e.shelter;
      notes.push(L('good', t('notes.shelterUp', { n: s.shelter })));
    }
    if (e.shelter === 0 && s.shelter > 0) { s.shelter = 0; notes.push(L('bad', t('notes.shelterDown'))); }
    if (e.purifier && !s.purifier) { s.purifier = true; notes.push(L('good', t('notes.purifier'))); }
    if (e.radio && !s.radio) { s.radio = true; notes.push(L('good', t('notes.radio'))); }
    if (e.raft) {
      s.raft = Math.max(0, Math.min(3, s.raft + e.raft));
      notes.push(L(e.raft > 0 ? 'good' : 'bad', t('notes.raft', { n: s.raft })));
    }
    if (e.signal) {
      const before = s.signal;
      s.signal = Math.min(5, s.signal + e.signal);
      if (s.signal > before) notes.push(L('good', t('notes.signal', { n: s.signal })));
    }
    if (e.item && !has(s, e.item)) {
      s.items.push(e.item);
      notes.push(L('good', t('notes.itemGain', { item: itemName(e.item) })));
    }
    if (e.removeItem) {
      const i = s.items.indexOf(e.removeItem);
      if (i >= 0) {
        s.items.splice(i, 1);
        notes.push(L('bad', t('notes.itemUsed', { item: itemName(e.removeItem) })));
      }
    }
    if (e.flags) Object.keys(e.flags).forEach((k) => { s.flags[k] = e.flags[k]; });
    if (e.kill) s.stats.kills++;
    if (e.rescue) finish(s, { type: 'rescue' });
    if (e.kill && e.causeKey) finish(s, { type: 'death', causeKey: e.causeKey });
    return notes;
  }

  /* ── HP 낮을 때 자동 구급상자 ───────────────────────── */
  function autoFirstAid(s) {
    if (has(s, 'firstaid') && s.hp > 0 && s.hp < 26) {
      s.items.splice(s.items.indexOf('firstaid'), 1);
      s.hp = clamp(s.hp + 28);
      return [L('good', t('notes.firstAid'))];
    }
    return [];
  }

  /* ── 엔딩 확정 ──────────────────────────────────────── */
  function finish(s, e) {
    if (s.over) return;
    s.over = {
      day: s.day,
      at: Date.now(),
      island: s.island.key,
      type: e.type
    };
    if (e.causeKey) s.over.causeKey = e.causeKey;
    s.over.title = titleFor(s, s.over);
    s.over.achievements = achievements(s);
    s.over.rank = rankOf(s);
  }

  function checkDeath(s) {
    if (s.over) return null;
    let causeKey = null;
    if (s.water <= 0) causeKey = 'thirst';
    else if (s.hunger <= 0) causeKey = 'starvation';
    else if (s.hp <= 0) causeKey = 'exhaustion';
    else if (s.mental <= 0) causeKey = 'despair';
    if (causeKey) { finish(s, { type: 'death', causeKey }); return true; }
    return false;
  }

  /* ── 행동 목록 ──────────────────────────────────────── */
  function actions(s) {
    const list = [
      { id: 'explore', icon: '🌿' },
      { id: 'water', icon: '💧' },
      { id: 'food', icon: '🍖' },
      { id: 'craft', icon: '🔨' },
      { id: 'rest', icon: '😴' },
      { id: 'signal', icon: '📡', needFire: true }
    ];
    if (s.raft >= 3) list.push({ id: 'raft', icon: '🛶' });
    if (s.day >= 18 && s.shelter >= 2) list.push({ id: 'settle', icon: '👑' });
    return list.map((a) => {
      const dis = (a.needFire && !s.fire) || (a.id === 'settle' && s.mental < 35);
      const hint = dis ? (a.needFire ? t('ui.needFire') : t('ui.needMental')) : '';
      return {
        id: a.id, icon: a.icon,
        name: t('actions.' + a.id + '.name'),
        desc: t('actions.' + a.id + '.desc'),
        disabled: !!dis, hint
      };
    });
  }

  /* ── 하루 행동 ──────────────────────────────────────── */
  function act(s, id) {
    if (s.over) return { lines: [], ending: s.over };
    const lines = [];
    let event = null;
    const F = Lang.flavors || {};

    if (id === 'explore') {
      lines.push(L('info', pick(F.explore || [''])));
      const m = s.island.mods;
      const k = has(s, 'knife') ? 1.25 : 1;
      const g = {
        wood: Math.max(1, Math.round(rand(3, 5) * m.wood * k)),
        stone: Math.max(0, Math.round(rand(1, 3) * m.stone * k)),
        fiber: Math.max(1, Math.round(rand(3, 5) * m.fiber * k))
      };
      s.res.wood += g.wood; s.res.stone += g.stone; s.res.fiber += g.fiber;
      lines.push(L('good', t('lines.exploreGain', g)));
      if (chance(0.38)) {
        const f = Math.round((8 + rand(0, 5)) * m.food);
        s.hunger = clamp(s.hunger + f);
        lines.push(L('good', t('lines.exploreFood', { n: f })));
      }
      if (chance(0.16 * m.danger)) {
        const dmg = 6 + rand(0, 7);
        s.hp = clamp(s.hp - dmg);
        lines.push(L('bad', t('lines.exploreHurt', { n: dmg })));
      }
      s.mental = clamp(s.mental - 2);
      s.stats.explore++;

    } else if (id === 'water') {
      lines.push(L('info', pick(F.water || [''])));
      const m = s.island.mods;
      let gain = Math.round(30 * m.water);
      if (has(s, 'bottle')) gain += 6;
      if (has(s, 'bag')) gain += 4;
      if (has(s, 'tarp')) gain += 3;
      if (s.purifier) {
        gain += 8;
        s.water = clamp(s.water + gain);
        lines.push(L('good', t('lines.waterPurified', { n: gain })));
      } else if (chance(waterRiskP(s))) {
        const g2 = Math.round(gain * 0.5);
        s.water = clamp(s.water + g2);
        s.hp = clamp(s.hp - 8);
        lines.push(L('bad', t('lines.waterBad', { n: g2 })));
      } else {
        s.water = clamp(s.water + gain);
        lines.push(L('good', t('lines.waterOk', { n: gain })));
      }
      s.mental = clamp(s.mental - 1);
      s.stats.water++;

    } else if (id === 'food') {
      lines.push(L('info', pick(F.food || [''])));
      const m = s.island.mods;
      let gain = Math.round(27 * m.food);
      if (has(s, 'knife')) gain += 5;
      if (has(s, 'fishingline')) gain += 6;
      s.hunger = clamp(s.hunger + gain);
      lines.push(L('good', t('lines.foodGain', { n: gain })));
      if (chance(has(s, 'fishingline') ? 0.08 : 0.18)) {
        const dmg = 4 + rand(0, 6);
        s.hp = clamp(s.hp - dmg);
        lines.push(L('bad', t('lines.foodHurt', { n: dmg })));
      }
      s.water = clamp(s.water - 2);
      s.stats.food++;

    } else if (id === 'rest') {
      lines.push(L('info', pick(F.rest || [''])));
      const h = 16 + s.shelter * 3;
      const mnt = 12 + (s.fire ? 2 : 0) + (has(s, 'flashlight') ? 2 : 0);
      s.hp = clamp(s.hp + h);
      s.mental = clamp(s.mental + mnt);
      lines.push(L('good', t('lines.rest', { hp: h, mental: mnt })));

    } else if (id === 'signal') {
      if (!s.fire) return { lines: [L('bad', t('lines.signalNoFire'))], event: null, ending: null, noTurn: true };
      if (s.res.wood < 1) return { lines: [L('bad', t('lines.signalNoWood'))], event: null, ending: null, noTurn: true };
      s.res.wood -= 1;
      lines.push(L('info', pick(F.signal || [''])));
      const before = s.signal;
      s.signal = Math.min(5, s.signal + (s.radio ? 2 : 1));
      if (s.signal > before) {
        lines.push(L('good', t(s.radio ? 'lines.signalRadio' : 'lines.signalSmoke', { n: s.signal })));
      } else {
        lines.push(L('info', t('lines.signalMax')));
      }
      s.mental = clamp(s.mental - 4);
      s.stats.signals++;

    } else if (id === 'raft') {
      if (s.raft < 3) return { lines: [L('bad', t('lines.raftIncomplete'))], noTurn: true };
      lines.push(L('info', t('lines.raftGo')));
      const ok = s.hp >= 45 && s.water >= 45 ? 0.8 : 0.4;
      if (chance(ok)) {
        lines.push(L('title', t('lines.raftWin')));
        finish(s, { type: 'raft' });
      } else {
        s.raft = 2;
        s.hp = clamp(s.hp - 24);
        s.water = clamp(s.water - 12);
        s.mental = clamp(s.mental - 8);
        lines.push(L('bad', t('lines.raftFail')));
      }

    } else if (id === 'settle') {
      if (s.day < 18 || s.shelter < 2) return { lines: [L('bad', t('lines.settleNotReady'))], noTurn: true };
      if (s.mental < 35) return { lines: [L('bad', t('lines.settleMind'))], noTurn: true };
      lines.push(L('info', t('lines.settleGo')));
      finish(s, { type: 'king' });

    } else if (id === 'craft') {
      return { lines: [L('bad', t('lines.pickRecipe'))], noTurn: true };
    } else {
      return { lines: [L('bad', t('lines.unknownAction'))], noTurn: true };
    }

    s.stats.actions++;
    if (!s.over) {
      const aid = autoFirstAid(s);
      if (aid.length) lines.push.apply(lines, aid);
      checkDeath(s);
    }
    if (!s.over && !event && chance(EVENT_RATE)) event = rollEvent(s);
    return { lines, event, ending: s.over || null };
  }

  function waterRiskP(s) {
    const k = s.island.key;
    if (s.day <= 3 && (k === 'volcanic' || k === 'coral')) return 0.1;
    return 0.15;
  }

  /* ── 이벤트 ─────────────────────────────────────────── */
  function rollEvent(s) {
    const pool = D.EVENTS.filter((e) => {
      if (e.once && s.flags['ev_' + e.id]) return false;
      if (e.cond && !e.cond(s)) return false;
      return true;
    });
    if (!pool.length) return null;
    let total = 0;
    pool.forEach((e) => { total += (e.weight || 1); });
    let r = RNG() * total;
    let chosen = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) {
      r -= (pool[i].weight || 1);
      if (r <= 0) { chosen = pool[i]; break; }
    }
    if (chosen.once) s.flags['ev_' + chosen.id] = true;
    s.stats.events++;
    return chosen;
  }

  function outcomeText(dictOut, key, oi, vars) {
    if (dictOut === undefined || dictOut === null) return '';
    if (typeof dictOut === 'string') return fill(dictOut, vars);
    if (Array.isArray(dictOut)) return fill(String(dictOut[oi] === undefined ? '' : dictOut[oi]), vars);
    if (typeof dictOut === 'object') {
      const v = dictOut[key] !== undefined ? dictOut[key] : dictOut.default;
      return v === undefined ? '' : fill(String(v), vars);
    }
    return '';
  }

  function choose(s, ev, idx) {
    const lines = [];
    if (!ev || s.over) return { lines, ending: s.over };
    const ch = ev.choices[idx];
    if (!ch) return { lines, ending: null };
    const dictChoice = getPath('events.' + ev.id + '.choices.' + ch.id) || {};
    lines.push(L('event', t('ui.eventLine', { title: t('events.' + ev.id + '.title'), label: dictChoice.label || '' })));

    const outs = ch.outcomes;
    let r = RNG(), acc = 0, oi = outs.length - 1, out = outs[oi];
    for (let i = 0; i < outs.length; i++) {
      acc += outs[i].p;
      if (r <= acc) { oi = i; out = outs[i]; break; }
    }

    let text = '';
    let eff = out.eff;
    let vars = {};
    if (out.roll) {
      const res = out.roll(s, {
        rand, chance, pick,
        items: D.ITEMS,
        res: (w, st, fi) => ({ wood: w, stone: st, fiber: fi })
      });
      const params = res.params || {};
      Object.keys(params).forEach((k) => { vars[k] = k === 'item' ? itemName(params[k]) : params[k]; });
      text = outcomeText(dictChoice.outcomes, res.key, oi, vars);
      eff = res.eff;
    } else {
      const key = typeof out.textKey === 'function' ? out.textKey(s) : out.textKey;
      text = outcomeText(dictChoice.outcomes, key, oi, vars);
      if (typeof eff === 'function') eff = eff(s, { rand, chance, pick });
    }
    if (typeof text === 'function') text = text(s);
    lines.push(L('info', text));
    const notes = applyEff(s, eff);
    lines.push.apply(lines, notes);
    if (!s.over) {
      const aid = autoFirstAid(s);
      if (aid.length) lines.push.apply(lines, aid);
      checkDeath(s);
    }
    return { lines, ending: s.over || null };
  }

  /* ── 제작 ───────────────────────────────────────────── */
  function costOf(s, r) {
    const c = Object.assign({}, r.cost);
    if (has(s, 'rope') && /^raft/.test(r.id) && c.fiber) c.fiber = Math.max(1, c.fiber - 1);
    if (has(s, 'tarp') && r.id === 'shelter1') c.wood = Math.max(1, c.wood - 1);
    if ((has(s, 'lighter') || has(s, 'lens')) && r.id === 'fire') c.stone = 0;
    return c;
  }

  function recipes(s) {
    return D.RECIPES.filter((r) => !r.show || r.show(s)).map((r) => {
      const c = costOf(s, r);
      const lack = Object.keys(c).some((k) => (s.res[k] || 0) < c[k]);
      const needFire = !!r.needFire && !s.fire;
      return {
        id: r.id, icon: r.icon, cost: c,
        name: t('recipes.' + r.id + '.name'),
        res: t('recipes.' + r.id + '.res'),
        desc: t('recipes.' + r.id + '.desc'),
        disabled: lack || needFire,
        hint: needFire ? t('ui.needFire') : lack ? t('ui.craftLack') : ''
      };
    });
  }

  function craft(s, id) {
    if (s.over) return { lines: [], ending: s.over };
    const r = D.RECIPES.find((x) => x.id === id);
    if (!r) return { lines: [L('bad', t('lines.craftUnknown'))], noTurn: true };
    if (r.show && !r.show(s)) return { lines: [L('bad', t('lines.craftNow'))], noTurn: true };
    if (r.needFire && !s.fire) return { lines: [L('bad', t('lines.fireFirst'))], noTurn: true };
    const c = costOf(s, r);
    const lack = Object.keys(c).filter((k) => (s.res[k] || 0) < c[k]);
    if (lack.length) {
      return { lines: [L('bad', t('lines.craftLack', { list: lack.map(resName).join(', ') }))], noTurn: true };
    }
    Object.keys(c).forEach((k) => { s.res[k] -= c[k]; });
    const lines = [L('info', t('lines.craftStart', { name: t('recipes.' + r.id + '.name') }))];
    const costText = Object.keys(c).map((k) => resName(k) + ' -' + c[k]).join(' · ');
    lines.push(L('info', costText));

    if (r.id === 'fire') {
      const sure = has(s, 'lighter') || has(s, 'lens');
      if (sure || chance(0.75)) {
        s.fire = true;
        lines.push(L('good', t('lines.craftFireOk')));
      } else {
        s.res.wood += 1;
        lines.push(L('bad', t('lines.craftFireFail')));
      }
    } else if (r.id === 'shelter1') {
      s.shelter = 1; lines.push(L('good', t('lines.craftShelter1')));
    } else if (r.id === 'shelter2') {
      s.shelter = 2; lines.push(L('good', t('lines.craftShelter2')));
    } else if (r.id === 'shelter3') {
      s.shelter = 3; lines.push(L('good', t('lines.craftShelter3')));
    } else if (r.id === 'purifier') {
      s.purifier = true; lines.push(L('good', t('lines.craftPurifier')));
    } else if (r.id === 'spear') {
      s.flags.spear = true; lines.push(L('good', t('lines.craftSpear')));
    } else if (/^raft/.test(r.id)) {
      s.raft = Math.min(3, s.raft + 1);
      lines.push(L('good', t('lines.craftRaft', { n: s.raft })));
      if (s.raft >= 3) lines.push(L('title', t('lines.craftRaftDone')));
    }
    s.stats.crafted++;
    s.stats.actions++;
    s.mental = clamp(s.mental - 2);
    if (!s.over) checkDeath(s);
    const event = !s.over && chance(EVENT_RATE) ? rollEvent(s) : null;
    return { lines, event, ending: s.over || null };
  }

  /* ── 밤 ─────────────────────────────────────────────── */
  function night(s) {
    const lines = [];
    if (s.over) return { lines, ending: s.over };
    let dw = 9, dh = 7, dm = 4;
    const key = s.island.key;
    const early = s.day <= 3;
    if (key === 'volcanic') dw += early ? 0 : 2;
    if (key === 'coral') dw += early ? 0 : 1;
    if (key === 'jungle') dh -= 2;
    if (s.shelter >= 1) { dm -= 1; dh -= 1; }
    if (s.shelter >= 2) { dm -= 1; dw -= 1; }
    if (s.shelter >= 3) { dm -= 2; dw -= 1; dh -= 1; }
    if (s.fire) dm -= 2;
    if (has(s, 'flashlight')) dm -= 1;
    dw = Math.max(6, dw); dh = Math.max(4, dh); dm = Math.max(0, dm);

    s.water = clamp(s.water - dw);
    s.hunger = clamp(s.hunger - dh);
    s.mental = clamp(s.mental - dm);
    lines.push(L('night', t('notes.night', { water: dw, hunger: dh, mental: dm })));

    if (s.water < 25) { s.hp = clamp(s.hp - 9); lines.push(L('bad', t('notes.nightThirst'))); }
    if (s.hunger < 25) { s.hp = clamp(s.hp - 7); lines.push(L('bad', t('notes.nightHunger'))); }
    if (s.mental < 20) { s.hp = clamp(s.hp - 5); lines.push(L('bad', t('notes.nightMind'))); }
    if (s.mental < 10) { s.hp = clamp(s.hp - 5); lines.push(L('bad', t('notes.nightDespair'))); }

    const aid = autoFirstAid(s);
    if (aid.length) lines.push.apply(lines, aid);

    if (checkDeath(s)) return { lines, ending: s.over };

    if (s.signal >= 2 && s.day >= 3) {
      let p = 0.05 + (s.signal - 2) * 0.075 + (s.radio ? 0.15 : 0);
      p = Math.min(0.6, p);
      if (chance(p)) {
        finish(s, { type: 'rescue' });
        lines.push(L('title', t('lines.dawnRescue')));
        return { lines, ending: s.over };
      }
    }

    s.day++;
    if (s.day > MAX_DAY) {
      finish(s, { type: 'king' });
      lines.push(L('title', t('lines.maxDayKing')));
    }
    return { lines, ending: s.over || null };
  }

  /* ── 등급 · 칭호 · 업적 · 요약 ──────────────────────── */
  function scoreOf(s) {
    const e = s.over || {};
    const day = e.day || s.day;
    let sc = day * 6;
    sc += ({ rescue: 55, raft: 65, king: 85, death: 0 })[e.type] || 0;
    sc += s.shelter * 4 + (s.fire ? 3 : 0) + (s.purifier ? 5 : 0) + (s.radio ? 8 : 0) + s.raft * 3 + s.signal * 2;
    sc += (e.achievements ? e.achievements.length : 0) * 2;
    return Math.round(sc);
  }
  function rankOf(s) {
    const sc = scoreOf(s);
    for (let i = 0; i < RANK_STEPS.length; i++) {
      if (sc >= RANK_STEPS[i][1]) return RANK_STEPS[i][0];
    }
    return 'F';
  }

  function titleFor(s, e) {
    if (e.type === 'rescue') {
      return s.signal >= 5 ? { icon: '📡', key: 'masterSignal' } : s.radio ? { icon: '📻', key: 'radioReviver' } : { icon: '🚢', key: 'rescued' };
    }
    if (e.type === 'raft') return { icon: '🛶', key: 'raftsman' };
    if (e.type === 'king') return { icon: '👑', key: 'king' };
    if (s.day >= 20) return { icon: '🕯️', key: 'stubborn' };
    if (s.day >= 10) return { icon: '🌾', key: 'survivor' };
    return { icon: '💀', key: 'unlucky' };
  }
  function titleName(title) { return title ? t('titles.' + title.key) : ''; }

  function achievements(s) {
    const list = [];
    if (s.day >= 10) list.push({ key: 'days10' });
    if (s.day >= 20) list.push({ key: 'days20' });
    if (s.shelter >= 3) list.push({ key: 'hut' });
    else if (s.shelter >= 1) list.push({ key: 'shelter', vars: { n: s.shelter } });
    if (s.purifier) list.push({ key: 'purifier' });
    if (s.signal >= 5) list.push({ key: 'signal' });
    if (s.radio) list.push({ key: 'radio' });
    if (s.raft >= 1) list.push({ key: 'raft', vars: { n: s.raft } });
    if (s.stats.kills >= 1) list.push({ key: 'hunt' });
    if (s.flags.spring) list.push({ key: 'spring' });
    if (s.flags.cave) list.push({ key: 'cave' });
    return list;
  }
  function achievementName(a) { return t('achievements.' + a.key, a.vars || {}); }

  function summaryOf(s) {
    const e = s.over || {};
    const island = islandName(s.island);
    const day = e.day || s.day;
    if (!e.type) return '';
    if (e.type === 'death') {
      const phrase = t('summary.deathCause.' + (e.causeKey || 'exhaustion'));
      return t('summary.death', { island, day, phrase });
    }
    return t('summary.' + e.type, { island, day });
  }

  function epitaphOf(s) {
    const e = s.over || {};
    const key = e.type === 'death' ? (e.causeKey || 'exhaustion') : (e.type || 'death');
    const arr = getPath('epitaphs.' + key);
    if (!Array.isArray(arr) || !arr.length) return '';
    const h = hash32((s.seed || '') + ':' + (e.day || s.day) + ':' + key)();
    return arr[h % arr.length];
  }

  function endingLabel(e) {
    if (!e || !e.type) return '-';
    const base = t('endings.' + e.type);
    if (e.type === 'death') return base + ' · ' + t('causes.' + (e.causeKey || 'exhaustion'));
    return base;
  }

  function shareText(s) {
    const e = s.over || {};
    const day = e.day || s.day;
    const items = s.items.map(itemName).join(', ');
    const lines = [];
    lines.push(t('share.header'));
    lines.push(t('share.line', { icon: s.island.icon, island: islandName(s.island), day }));
    lines.push(t('share.rank', { rank: rankOf(s) }));
    lines.push(t('share.ending', { ending: endingLabel(e) }));
    if (epitaphOf(s)) lines.push(t('share.epitaph', { epitaph: epitaphOf(s) }));
    lines.push(t('share.seed', { seed: s.seed || '-' }));
    if (s.seed) lines.push(t('share.challenge', { url: seedUrl(s.seed) }));
    if (items) lines.push(t('share.items', { items }));
    if (e.achievements && e.achievements.length) {
      lines.push(t('share.records', { records: e.achievements.map(achievementName).join(' · ') }));
    }
    lines.push('');
    lines.push(summaryOf(s));
    lines.push('');
    if (!s.seed) lines.push(t('share.play', { url: playUrl() }));
    return lines.join('\n');
  }

  /* ── 저장 · 이어하기 ────────────────────────────────── */
  function snapshot(s) {
    const o = {};
    Object.keys(s).forEach((k) => {
      if (k === 'island' || k === 'over') return;
      o[k] = s[k];
    });
    o.islandKey = s.island.key;
    o.v = SAVE_VERSION;
    o.lang = LANG_CODE;
    o.seed = s.seed;
    o.rngCalls = rngCalls;
    return o;
  }

  function importState(raw) {
    let o = raw;
    if (typeof raw === 'string') {
      try { o = JSON.parse(raw); } catch (e) { return null; }
    }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    if (o.v !== SAVE_VERSION || o.over) return null;
    if (o.lang && o.lang !== LANG_CODE) return null;
    const seedCode = normalizeSeed(o.seed);
    if (!seedCode) return null;
    const num = (v) => typeof v === 'number' && isFinite(v);
    const island = D.ISLANDS.find((i) => i.key === o.islandKey);
    if (!island) return null;
    if (!num(o.day) || o.day % 1 || o.day < 1 || o.day > MAX_DAY) return null;
    if (!['hp', 'water', 'hunger', 'mental'].every((k) => num(o[k]) && o[k] >= 0 && o[k] <= 100)) return null;
    if (!Array.isArray(o.items) || o.items.length > D.ITEMS.length) return null;
    const items = [];
    for (let i = 0; i < o.items.length; i++) {
      const k = o.items[i];
      if (typeof k !== 'string' || !itemOf(k) || items.indexOf(k) >= 0) return null;
      items.push(k);
    }
    if (!o.res || typeof o.res !== 'object' || Array.isArray(o.res)) return null;
    if (!['wood', 'stone', 'fiber'].every((k) => num(o.res[k]) && o.res[k] >= 0 && o.res[k] <= 9999)) return null;
    if (typeof o.fire !== 'boolean' || typeof o.purifier !== 'boolean' || typeof o.radio !== 'boolean') return null;
    if (!num(o.shelter) || o.shelter % 1 || o.shelter < 0 || o.shelter > 3) return null;
    if (!num(o.raft) || o.raft % 1 || o.raft < 0 || o.raft > 3) return null;
    if (!num(o.signal) || o.signal % 1 || o.signal < 0 || o.signal > 5) return null;
    if (!o.flags || typeof o.flags !== 'object' || Array.isArray(o.flags)) return null;
    if (!o.stats || typeof o.stats !== 'object' || Array.isArray(o.stats)) return null;
    const stats = {};
    ['actions', 'explore', 'water', 'food', 'crafted', 'signals', 'events', 'kills'].forEach((k) => {
      const v = o.stats[k];
      stats[k] = num(v) && v >= 0 && v <= 100000 ? Math.floor(v) : 0;
    });
    const flags = {};
    Object.keys(o.flags).slice(0, 80).forEach((k) => {
      if (!/^[\w-]{1,40}$/.test(k)) return;
      const v = o.flags[k];
      if (typeof v === 'boolean' || num(v) || typeof v === 'string') flags[k] = v;
    });
    return {
      v: SAVE_VERSION,
      lang: LANG_CODE,
      seed: seedCode,
      day: Math.floor(o.day),
      hp: o.hp, water: o.water, hunger: o.hunger, mental: o.mental,
      island, items,
      res: { wood: Math.floor(o.res.wood), stone: Math.floor(o.res.stone), fiber: Math.floor(o.res.fiber) },
      fire: o.fire, shelter: o.shelter, purifier: o.purifier,
      raft: o.raft, signal: o.signal, radio: o.radio,
      flags, stats, log: [], over: null,
      startedAt: num(o.startedAt) ? o.startedAt : Date.now(),
      rngCalls: num(o.rngCalls) && o.rngCalls >= 0 && o.rngCalls <= 1000000 ? Math.floor(o.rngCalls) : 0,
      resumed: true
    };
  }

  /* 저장된 판을 이어서 쓸 때 난수 상태를 같은 지점으로 되돌린다 */
  function activate(s) {
    if (!s) return null;
    setSeed(s.seed);
    fastForward(s.rngCalls || 0);
    return s;
  }

  return {
    newGame, act, choose, night, craft, recipes, costOf, actions,
    applyEff, shareText, endingLabel, itemOf, itemName, islandName, titleName, achievementName,
    summaryOf, epitaphOf, rankOf, scoreOf,
    snapshot, importState, activate, waterRiskP,
    setLang, t, fill, getPath, setSeed, fastForward, normalizeSeed, randomSeed, dailySeed, seedUrl, playUrl,
    statName, resName, ENDINGS, MAX_DAY, SAVE_VERSION,
    get lang() { return LANG_CODE; },
    get seed() { return seed; },
    get rngCalls() { return rngCalls; },
    __rngState: newRngState
  };
})();
