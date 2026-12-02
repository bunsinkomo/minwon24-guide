/* 무인도 생존 시뮬레이터 — 게임 엔진 (DOM 비의존) */
window.IslandCore = (function () {
  'use strict';

  const D = window.IslandData;
  const clamp = (v, a = 0, b = 100) => (v < a ? a : v > b ? b : v);
  let RNG = Math.random;

  const setRng = (f) => { RNG = typeof f === 'function' ? f : Math.random; };
  const rand = (a, b) => a + Math.floor(RNG() * (b - a + 1));
  const chance = (p) => RNG() < p;
  const pick = (arr) => arr[Math.floor(RNG() * arr.length)];
  const F = D.FLAVORS;
  const L = (t, text) => ({ t, text });

  const RES_NAME = { wood: '나무', stone: '돌', fiber: '섬유' };
  const STAT_NAME = { hp: '체력', water: '수분', hunger: '허기', mental: '멘탈' };
  const EVENT_RATE = 0.62;
  const MAX_DAY = 60;
  const PLAY_URL = 'https://bunsinkomo.github.io/minwon24-guide/island/';
  const SAVE_KEY = 'island-survival-save-v1';
  const SAVE_VERSION = 1;
  const ENDINGS = [
    { type: 'rescue', icon: '🚢', name: '구조선 발견' },
    { type: 'raft', icon: '🛶', name: '뗏목 탈출' },
    { type: 'king', icon: '👑', name: '섬의 왕' },
    { type: 'death', icon: '💀', name: '사망' }
  ];

  function itemOf(key) { return D.ITEMS.find((i) => i.key === key); }
  function has(s, key) { return s.items.indexOf(key) >= 0; }

  /* ── 새 게임 ─────────────────────────────────────────── */
  function newGame() {
    const island = pick(D.ISLANDS);
    const pool = D.ITEMS.slice();
    const items = [];
    while (items.length < 2 && pool.length) {
      items.push(pool.splice(Math.floor(RNG() * pool.length), 1)[0].key);
    }
    const s = {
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
      notes.push(L(v > 0 ? 'good' : 'bad', STAT_NAME[k] + ' ' + (v > 0 ? '+' : '') + v));
    };
    add('hp', e.hp); add('water', e.water); add('hunger', e.hunger); add('mental', e.mental);

    if (e.res) {
      Object.keys(e.res).forEach((k) => {
        const v = e.res[k];
        if (!v) return;
        s.res[k] = Math.max(0, s.res[k] + v);
        notes.push(L(v > 0 ? 'good' : 'bad', RES_NAME[k] + ' ' + (v > 0 ? '+' : '') + v));
      });
    }
    if (e.fire && !s.fire) { s.fire = true; notes.push(L('good', '불씨를 얻었다')); }
    if (e.shelter !== undefined && e.shelter > s.shelter) { s.shelter = e.shelter; notes.push(L('good', '쉘터 Lv.' + s.shelter)); }
    if (e.shelter === 0 && s.shelter > 0) { s.shelter = 0; notes.push(L('bad', '쉘터가 무너졌다')); }
    if (e.purifier && !s.purifier) { s.purifier = true; notes.push(L('good', '정수기 완성')); }
    if (e.radio && !s.radio) { s.radio = true; notes.push(L('good', '무전기 수리')); }
    if (e.raft) {
      s.raft = Math.max(0, Math.min(3, s.raft + e.raft));
      notes.push(L(e.raft > 0 ? 'good' : 'bad', '뗏목 ' + s.raft + '/3'));
    }
    if (e.signal) {
      const before = s.signal;
      s.signal = Math.min(5, s.signal + e.signal);
      if (s.signal > before) notes.push(L('good', '구조 신호 ' + s.signal + '/5'));
    }
    if (e.item && !has(s, e.item)) {
      s.items.push(e.item);
      const it = itemOf(e.item);
      notes.push(L('good', '획득: ' + (it ? it.name : e.item)));
    }
    if (e.removeItem) {
      const i = s.items.indexOf(e.removeItem);
      if (i >= 0) {
        s.items.splice(i, 1);
        const it = itemOf(e.removeItem);
        notes.push(L('bad', (it ? it.name : e.removeItem) + ' 사용'));
      }
    }
    if (e.flags) Object.keys(e.flags).forEach((k) => { s.flags[k] = e.flags[k]; });
    if (e.kill) { s.stats.kills++; }
    if (e.rescue) { finish(s, { type: 'rescue' }); }
    if (e.kill && e.cause) { finish(s, { type: 'death', cause: e.cause }); }
    return notes;
  }

  /* ── HP 낮을 때 자동 구급상자 ───────────────────────── */
  function autoFirstAid(s) {
    if (has(s, 'firstaid') && s.hp > 0 && s.hp < 26) {
      const i = s.items.indexOf('firstaid');
      s.items.splice(i, 1);
      s.hp = clamp(s.hp + 28);
      return [L('good', '구급상자를 꺼내 스스로를 치료했다. 체력 +28')];
    }
    return [];
  }

  /* ── 사망 · 엔딩 확정 ───────────────────────────────── */
  function finish(s, e) {
    if (s.over) return;
    const base = { day: s.day, at: Date.now(), island: s.island };
    s.over = Object.assign(base, e);
    s.over.title = titleFor(s, s.over);
    s.over.achievements = achievements(s);
    s.over.summary = summaryFor(s, s.over);
  }

  function checkDeath(s) {
    if (s.over) return null;
    let cause = null;
    if (s.water <= 0) cause = '탈수';
    else if (s.hunger <= 0) cause = '아사';
    else if (s.hp <= 0) cause = '체력 고갈';
    else if (s.mental <= 0) cause = '멘탈 붕괴';
    if (cause) { finish(s, { type: 'death', cause }); return true; }
    return false;
  }

  /* ── 행동 목록 ──────────────────────────────────────── */
  function actions(s) {
    const list = [
      { id: 'explore', icon: '🌿', name: '숲 탐색', desc: '자원·식량·단서를 찾는다' },
      { id: 'water', icon: '💧', name: '물 구하기', desc: '수분을 채운다' },
      { id: 'food', icon: '🍖', name: '사냥·채집', desc: '허기를 채운다' },
      { id: 'craft', icon: '🔨', name: '제작', desc: '도구·쉘터·뗏목을 만든다' },
      { id: 'rest', icon: '😴', name: '휴식', desc: '체력과 멘탈을 회복한다' },
      { id: 'signal', icon: '📡', name: '구조 신호', desc: '불을 피워 구조를 요청한다', needFire: true }
    ];
    if (s.raft >= 3) list.push({ id: 'raft', icon: '🛶', name: '뗏목 타기', desc: '바다로 나간다' });
    if (s.day >= 18 && s.shelter >= 2) list.push({ id: 'settle', icon: '👑', name: '섬에 남기', desc: '이 섬의 주인이 된다' });
    return list.map((a) => {
      const dis = (a.needFire && !s.fire) || (a.id === 'raft' && s.raft < 3) ||
        (a.id === 'settle' && s.mental < 35);
      return Object.assign({}, a, { disabled: !!dis, hint: dis ? (a.needFire && !s.fire ? '불씨가 필요하다' : a.id === 'settle' ? '멘탈이 35 이상이어야 한다' : '') : '' });
    });
  }

  /* ── 하루 행동 ──────────────────────────────────────── */
  function act(s, id) {
    if (s.over) return { lines: [], ending: s.over };
    const lines = [];
    let event = null;

    if (id === 'explore') {
      lines.push(L('info', pick(F.explore)));
      const m = s.island.mods;
      const k = has(s, 'knife') ? 1.25 : 1;
      const g = {
        wood: Math.max(1, Math.round(rand(3, 5) * m.wood * k)),
        stone: Math.max(0, Math.round(rand(1, 3) * m.stone * k)),
        fiber: Math.max(1, Math.round(rand(3, 5) * m.fiber * k))
      };
      s.res.wood += g.wood; s.res.stone += g.stone; s.res.fiber += g.fiber;
      lines.push(L('good', '나무 +' + g.wood + ' · 돌 +' + g.stone + ' · 섬유 +' + g.fiber));
      if (chance(0.38)) {
        const f = Math.round((8 + rand(0, 5)) * m.food);
        s.hunger = clamp(s.hunger + f);
        lines.push(L('good', '먹을 것을 찾았다. 허기 +' + f));
      }
      if (chance(0.16 * m.danger)) {
        const dmg = 6 + rand(0, 7);
        s.hp = clamp(s.hp - dmg);
        lines.push(L('bad', '숲에서 넘어져 다쳤다. 체력 -' + dmg));
      }
      s.mental = clamp(s.mental - 2);
      s.stats.explore++;

    } else if (id === 'water') {
      lines.push(L('info', pick(F.water)));
      const m = s.island.mods;
      let gain = Math.round(30 * m.water);
      if (has(s, 'bottle')) gain += 6;
      if (has(s, 'bag')) gain += 4;
      if (has(s, 'tarp')) gain += 3;
      if (s.purifier) {
        s.purifier = true;
        gain += 8;
        s.water = clamp(s.water + gain);
        lines.push(L('good', '정수기로 걸러 마셨다. 수분 +' + gain));
      } else if (chance(waterRiskP(s))) {
        const g2 = Math.round(gain * 0.5);
        s.water = clamp(s.water + g2);
        s.hp = clamp(s.hp - 8);
        lines.push(L('bad', '물이 상했다. 설사가 멈추지 않았다. 수분 +' + g2 + ', 체력 -8'));
      } else {
        s.water = clamp(s.water + gain);
        lines.push(L('good', '물을 채웠다. 수분 +' + gain));
      }
      s.mental = clamp(s.mental - 1);
      s.stats.water++;

    } else if (id === 'food') {
      lines.push(L('info', pick(F.food)));
      const m = s.island.mods;
      let gain = Math.round(27 * m.food);
      if (has(s, 'knife')) gain += 5;
      if (has(s, 'fishingline')) gain += 6;
      s.hunger = clamp(s.hunger + gain);
      lines.push(L('good', '먹을 것을 얻었다. 허기 +' + gain));
      if (chance(has(s, 'fishingline') ? 0.08 : 0.18)) {
        const dmg = 4 + rand(0, 6);
        s.hp = clamp(s.hp - dmg);
        lines.push(L('bad', '채집 중에 다쳤다. 체력 -' + dmg));
      }
      s.water = clamp(s.water - 2);
      s.stats.food++;

    } else if (id === 'rest') {
      lines.push(L('info', pick(F.rest)));
      let h = 16 + s.shelter * 3;
      let mnt = 12 + (s.fire ? 2 : 0) + (has(s, 'flashlight') ? 2 : 0);
      s.hp = clamp(s.hp + h);
      s.mental = clamp(s.mental + mnt);
      lines.push(L('good', '몸을 눕혔다. 체력 +' + h + ', 멘탈 +' + mnt));

    } else if (id === 'signal') {
      if (!s.fire) {
        return { lines: [L('bad', '불씨 없이는 연기를 낼 수 없다.')], event: null, ending: null, noTurn: true };
      }
      if (s.res.wood < 1) {
        return { lines: [L('bad', '불을 땔 나무가 없다.')], event: null, ending: null, noTurn: true };
      }
      s.res.wood -= 1;
      lines.push(L('info', pick(F.signal)));
      const before = s.signal;
      s.signal = Math.min(5, s.signal + (s.radio ? 2 : 1));
      if (s.signal > before) {
        lines.push(L('good', s.radio ? '무전기와 연기를 함께 썼다. 구조 신호 ' + s.signal + '/5' : '연기가 하늘 높이 올랐다. 구조 신호 ' + s.signal + '/5'));
      } else {
        lines.push(L('info', '이미 충분한 신호를 보내고 있다. 하늘만 오래 바라보았다.'));
      }
      s.mental = clamp(s.mental - 4);
      s.stats.signals++;

    } else if (id === 'raft') {
      if (s.raft < 3) return { lines: [L('bad', '뗏목이 아직 완성되지 않았다.')], noTurn: true };
      lines.push(L('info', '뗏목을 밀어 바다로 나섰다. 파도가 발밑에서 부서졌다.'));
      const ok = s.hp >= 45 && s.water >= 45 ? 0.8 : 0.4;
      if (chance(ok)) {
        lines.push(L('title', '돛이 바람을 받았다. 섬이 뒤로 멀어진다.'));
        finish(s, { type: 'raft' });
      } else {
        s.raft = 2;
        s.hp = clamp(s.hp - 24);
        s.water = clamp(s.water - 12);
        s.mental = clamp(s.mental - 8);
        lines.push(L('bad', '큰 파도에 뗏목이 부서졌다. 겨우 헤엄쳐 돌아왔다. 체력 -24, 뗏목 2/3'));
      }

    } else if (id === 'settle') {
      if (s.day < 18 || s.shelter < 2) return { lines: [L('bad', '아직 이 섬에 남을 준비가 되지 않았다.')], noTurn: true };
      if (s.mental < 35) {
        return { lines: [L('bad', '지금은 마음이 버티지 못한다. 조금 더 회복하고 결정하자.')], noTurn: true };
      }
      lines.push(L('info', '수평선을 오래 바라보다가, 돌아서서 집으로 걸어갔다.'));
      finish(s, { type: 'king' });

    } else if (id === 'craft') {
      return { lines: [L('bad', '만들 물건을 고르세요.')], noTurn: true };
    } else {
      return { lines: [L('bad', '알 수 없는 행동이다.')], noTurn: true };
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

  /* ── 물 위험 확률 ──────────────────────────────────── */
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

  function choose(s, ev, idx) {
    const lines = [];
    if (!ev || s.over) return { lines, ending: s.over };
    const ch = ev.choices[idx];
    if (!ch) return { lines, ending: null };
    lines.push(L('event', '『' + ev.title + '』 ' + (ch.label || '')));
    const outs = ch.outcomes;
    let r = RNG(), acc = 0, out = outs[outs.length - 1];
    for (let i = 0; i < outs.length; i++) {
      acc += outs[i].p;
      if (r <= acc) { out = outs[i]; break; }
    }
    let text = out.text, eff = out.eff;
    if (out.roll) {
      const res = out.roll(s, {
        rand, chance, pick,
        items: D.ITEMS,
        res: (w, st, fi) => ({ wood: w, stone: st, fiber: fi })
      });
      text = res.text; eff = res.eff;
    } else if (typeof eff === 'function') {
      eff = eff(s, { rand, chance, pick });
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
    if (has(s, 'tarp') && /^shelter1$/.test(r.id)) c.wood = Math.max(1, c.wood - 1);
    if (has(s, 'lighter') && r.id === 'fire') c.stone = 0;
    if (has(s, 'lens') && r.id === 'fire') c.stone = 0;
    return c;
  }

  function recipes(s) {
    return D.RECIPES.filter((r) => !r.show || r.show(s)).map((r) => {
      const c = costOf(s, r);
      const lack = Object.keys(c).some((k) => (s.res[k] || 0) < c[k]);
      const needFire = !!r.needFire && !s.fire;
      return Object.assign({}, r, { cost: c, disabled: lack || needFire, hint: needFire ? '불씨가 필요하다' : lack ? '재료 부족' : '' });
    });
  }

  function craft(s, id) {
    if (s.over) return { lines: [], ending: s.over };
    const r = D.RECIPES.find((x) => x.id === id);
    if (!r) return { lines: [L('bad', '그런 제작품은 없다.')], noTurn: true };
    if (r.show && !r.show(s)) return { lines: [L('bad', '지금은 만들 수 없다.')], noTurn: true };
    if (r.needFire && !s.fire) return { lines: [L('bad', '불씨가 먼저 필요하다.')], noTurn: true };
    const c = costOf(s, r);
    const lack = Object.keys(c).filter((k) => (s.res[k] || 0) < c[k]);
    if (lack.length) {
      return { lines: [L('bad', '재료가 부족하다: ' + lack.map((k) => RES_NAME[k]).join(', '))], noTurn: true };
    }
    Object.keys(c).forEach((k) => { s.res[k] -= c[k]; });
    const lines = [L('info', '재료를 모아 ' + r.name + ' 작업을 시작했다.')];
    const costText = Object.keys(c).map((k) => RES_NAME[k] + ' -' + c[k]).join(' · ');
    lines.push(L('info', costText));

    if (r.id === 'fire') {
      const sure = has(s, 'lighter') || has(s, 'lens');
      if (sure || chance(0.75)) {
        s.fire = true;
        lines.push(L('good', '불씨를 피웠다. 이제 밤이 조금 덜 두렵다.'));
      } else {
        s.res.wood += 1;
        lines.push(L('bad', '비벼도 비벼도 불이 붙지 않았다. 나무만 닳았다.'));
      }
    } else if (r.id === 'shelter1') {
      s.shelter = 1; lines.push(L('good', '쉘터를 세웠다. Lv.1'));
    } else if (r.id === 'shelter2') {
      s.shelter = 2; lines.push(L('good', '지붕을 덧댔다. 쉘터 Lv.2'));
    } else if (r.id === 'shelter3') {
      s.shelter = 3; lines.push(L('good', '단단한 오두막이 완성됐다. 쉘터 Lv.3'));
    } else if (r.id === 'purifier') {
      s.purifier = true; lines.push(L('good', '돌과 숯을 층층이 쌓아 정수기를 만들었다. 물이 안전해졌다.'));
    } else if (r.id === 'spear') {
      s.flags.spear = true; lines.push(L('good', '작살을 만들었다. 사냥이 수월해질 것이다.'));
    } else if (/^raft/.test(r.id)) {
      s.raft = Math.min(3, s.raft + 1);
      lines.push(L('good', '뗏목 ' + s.raft + '/3 완성'));
      if (s.raft >= 3) lines.push(L('title', '뗏목이 완성됐다. 이제 바다로 나갈 수 있다.'));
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
    lines.push(L('night', '밤이 지났다. 수분 -' + dw + ' · 허기 -' + dh + ' · 멘탈 -' + dm));

    if (s.water < 25) { s.hp = clamp(s.hp - 9); lines.push(L('bad', '목이 타들어 간다. 체력 -9')); }
    if (s.hunger < 25) { s.hp = clamp(s.hp - 7); lines.push(L('bad', '배에서 쥐가 난다. 체력 -7')); }
    if (s.mental < 20) { s.hp = clamp(s.hp - 5); lines.push(L('bad', '잠을 이루지 못했다. 체력 -5')); }
    if (s.mental < 10) { s.hp = clamp(s.hp - 5); lines.push(L('bad', '하루가 끝나지 않기를 바랐다. 체력 -5')); }

    const aid = autoFirstAid(s);
    if (aid.length) lines.push.apply(lines, aid);

    if (checkDeath(s)) return { lines, ending: s.over };

    if (s.signal >= 2 && s.day >= 3) {
      let p = 0.05 + (s.signal - 2) * 0.075 + (s.radio ? 0.15 : 0);
      p = Math.min(0.6, p);
      if (chance(p)) {
        finish(s, { type: 'rescue' });
        lines.push(L('title', '새벽, 수평선에서 배 한 척이 이쪽으로 방향을 틀었다.'));
        return { lines, ending: s.over };
      }
    }

    s.day++;
    if (s.day > MAX_DAY) {
      finish(s, { type: 'king', cause: 'long' });
      lines.push(L('title', '어느새 이 섬의 모든 길이 익숙해졌다. 나는 여기 남기로 했다.'));
    }
    return { lines, ending: s.over };
  }

  /* ── 칭호 · 업적 · 요약 ─────────────────────────────── */
  function titleFor(s, e) {
    if (e.type === 'rescue') return s.signal >= 5 ? { icon: '📡', name: '신호의 장인' } : s.radio ? { icon: '📻', name: '전파를 되살린 자' } : { icon: '🚢', name: '구조된 표류자' };
    if (e.type === 'raft') return { icon: '🛶', name: '뗏목 항해자' };
    if (e.type === 'king') return { icon: '👑', name: '섬의 왕' };
    if (s.day >= 20) return { icon: '🕯️', name: '집념의 생존자' };
    if (s.day >= 10) return { icon: '🌾', name: '버틴 자' };
    return { icon: '💀', name: '불운한 표류자' };
  }

  function achievements(s) {
    const list = [];
    if (s.day >= 10) list.push('10일 생존');
    if (s.day >= 20) list.push('20일 생존');
    if (s.shelter >= 3) list.push('오두막 완성');
    else if (s.shelter >= 1) list.push('쉘터 Lv.' + s.shelter);
    if (s.purifier) list.push('정수기 제작');
    if (s.signal >= 5) list.push('신호 5/5');
    if (s.radio) list.push('무전기 수리');
    if (s.raft >= 1) list.push('뗏목 ' + s.raft + '/3');
    if (s.stats.kills >= 1) list.push('사냥 성공');
    if (s.flags.spring) list.push('숨은 샘 발견');
    if (s.flags.cave) list.push('동굴 탐사');
    return list;
  }

  function summaryFor(s, e) {
    const name = s.island.name;
    if (e.type === 'rescue') return name + '에서 ' + s.day + '일을 버티고 구조선을 만났다.';
    if (e.type === 'raft') return name + '에서 ' + s.day + '일 만에 뗏목을 완성해 바다로 나갔다.';
    if (e.type === 'king') return name + '에서 ' + s.day + '일을 살아남아, 스스로 이 섬의 주인이 되었다.';
    const cause = e.cause || '체력 고갈';
    const phrase = {
      '탈수': '탈수로 쓰러졌다',
      '아사': '굶주림에 쓰러졌다',
      '체력 고갈': '체력이 바닥나 쓰러졌다',
      '멘탈 붕괴': '마음이 먼저 무너졌다'
    }[cause] || '더는 버티지 못했다';
    return name + '에서 ' + s.day + '일을 버텼다. 결국 ' + phrase + '.';
  }

  function shareText(s) {
    const e = s.over || {};
    const items = s.items.map((k) => { const it = itemOf(k); return it ? it.name : k; }).join(', ');
    const lines = [];
    lines.push('🏝️ 무인도 생존 시뮬레이터');
    lines.push((s.island.icon || '') + ' ' + s.island.name + ' · ' + (e.day || s.day) + '일 생존');
    lines.push('결말: ' + endingLabel(e));
    lines.push('칭호: ' + (e.title ? e.title.icon + ' ' + e.title.name : '-'));
    if (items) lines.push('표류 소지품: ' + items);
    if (e.achievements && e.achievements.length) lines.push('기록: ' + e.achievements.join(' · '));
    lines.push('');
    lines.push(e.summary || '');
    lines.push('');
    lines.push('플레이: ' + PLAY_URL);
    return lines.join('\n');
  }

  function endingLabel(e) {
    if (!e || !e.type) return '-';
    if (e.type === 'rescue') return '🚢 구조선 발견';
    if (e.type === 'raft') return '🛶 뗏목 탈출';
    if (e.type === 'king') return '👑 섬의 왕으로 정착';
    return '💀 사망 · ' + (e.cause || '체력 고갈');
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
    return o;
  }

  function importState(raw) {
    let o = raw;
    if (typeof raw === 'string') {
      try { o = JSON.parse(raw); } catch (e) { return null; }
    }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    if (o.v !== SAVE_VERSION || o.over) return null;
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
      day: Math.floor(o.day),
      hp: o.hp, water: o.water, hunger: o.hunger, mental: o.mental,
      island, items,
      res: { wood: Math.floor(o.res.wood), stone: Math.floor(o.res.stone), fiber: Math.floor(o.res.fiber) },
      fire: o.fire, shelter: o.shelter, purifier: o.purifier,
      raft: o.raft, signal: o.signal, radio: o.radio,
      flags, stats, log: [], over: null,
      startedAt: num(o.startedAt) ? o.startedAt : Date.now(),
      resumed: true
    };
  }

  return {
    newGame, act, choose, night, craft, recipes, costOf, actions,
    applyEff, shareText, endingLabel, itemOf, has, setRng, finish,
    snapshot, importState, waterRiskP,
    RES_NAME, STAT_NAME, MAX_DAY, PLAY_URL, SAVE_KEY, SAVE_VERSION, ENDINGS
  };
})();
