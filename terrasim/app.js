/* TerraSim — 나만의 행성 & 문명 진화 시뮬레이터
   bykosh.com/terrasim · 10턴 행성 시뮬레이션 (KO/EN) */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var MAX_TURNS = 10;
  var TRANSCEND = 12;
  var SHARE_URL = 'https://bykosh.com/terrasim/';
  var REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ------------------------------------------------------------------ */
  /* content                                                             */
  /* ------------------------------------------------------------------ */

  var CIVS = {
    monkey: {
      icon: '🐒',
      color: '#59e6a8',
      glow: '89,230,168',
      ocean: ['#15616f', '#041e2b'],
      land: '#46ab66',
      forest: 'rgba(10, 72, 42, .62)',
      city: '#ffd58a',
      growth: 1.7,
      techMul: 1.0,
      stabBonus: 0,
      name: { ko: '원숭이 문명', en: 'Monkey Tribe' },
      trait: { ko: '빠른 번식 · 인구 +70%', en: 'Fast breeding · +70% growth' },
      eras: {
        ko: ['부족의 시대', '불의 시대', '농경의 시대', '도시의 시대', '기계의 시대', '별의 시대'],
        en: ['Age of Tribes', 'Age of Fire', 'Age of Fields', 'Age of Cities', 'Age of Machines', 'Age of Stars']
      },
      forms: {
        ko: ['부족 연맹', '숲의 왕국', '나무 도시', '유인원 제국', '별의 정원'],
        en: ['Tribal Union', 'Forest Kingdom', 'Canopy Cities', 'Ape Empire', 'Garden of Stars']
      },
      lines: {
        ko: [
          '원숭이 문명이 불을 피우고 돌도끼를 만들었습니다.',
          '부족이 강가에 정착해 첫 농경지를 일궜습니다.',
          '나무 위에 통나무 다리를 놓아 마을이 이어졌습니다.',
          '첫 도시 ‘바나나 나무의 성’이 세워졌습니다.',
          '증기 기관을 만들고 숲을 가로지르는 철로를 놓았습니다.',
          '거대한 나무 마천루가 하늘을 찔렀습니다.',
          '달에 첫 탐사선을 보냈습니다.',
          '행성 궤도에 정거장을 세웠습니다.',
          '숲의 유전자를 해독해 멸종한 생물을 되살렸습니다.',
          '별을 향한 첫 항로가 열렸습니다.'
        ],
        en: [
          'The Monkey Tribe tamed fire and shaped its first stone axes.',
          'The tribe settled by the river and planted its first fields.',
          'Rope bridges strung the treetops into one village.',
          'The first city, Banana-Tree Keep, rose above the canopy.',
          'Steam engines and iron rails cut through the forest.',
          'Wooden towers scraped the clouds.',
          'A probe left for the moon.',
          'A station now circles the planet, built by hand.',
          'Forest genes were decoded, and vanished species returned.',
          'The first star lane opened.'
        ]
      }
    },
    merfolk: {
      icon: '🐟',
      color: '#4fd8e8',
      glow: '79,216,232',
      ocean: ['#0a5a7d', '#03182a'],
      land: '#2b7f96',
      forest: 'rgba(255, 128, 148, .42)',
      city: '#7ef0ff',
      growth: 1.55,
      techMul: 1.0,
      stabBonus: 2,
      name: { ko: '물고기 문명', en: 'Deep-Sea Merfolk' },
      trait: { ko: '깊은 바다 · 안정도 +', en: 'Deep sea · stability boost' },
      eras: {
        ko: ['산호의 시대', '조류의 시대', '심연의 시대', '진주의 시대', '해류의 시대', '별바다의 시대'],
        en: ['Age of Coral', 'Age of Currents', 'Age of the Deep', 'Age of Pearls', 'Age of Tides', 'Age of Star Seas']
      },
      forms: {
        ko: ['산호 부족', '진주 도시', '심연 제국', '해양 행성', '별의 바다'],
        en: ['Coral Tribes', 'Pearl Cities', 'Abyssal Empire', 'Ocean World', 'Sea of Stars']
      },
      lines: {
        ko: [
          '물고기 문명이 산호 초원에 첫 둥지를 틀었습니다.',
          '조류를 길들여 바다 너머로 이동하기 시작했습니다.',
          '심해에 빛나는 진주 도시가 세워졌습니다.',
          '해류를 타는 수정 항로가 바다를 연결했습니다.',
          '물속에서 숨 쉬는 공기 정원을 만들었습니다.',
          '심연의 열수구에서 무한한 에너지를 얻었습니다.',
          '빙하 아래에 거대한 돔 도시를 세웠습니다.',
          '바다의 노래를 신호로 쓰는 통신망이 완성되었습니다.',
          '행성의 모든 바다가 하나의 도시가 되었습니다.',
          '바다를 우주로 끌어올리는 첫 물기둥이 솟았습니다.'
        ],
        en: [
          'The Merfolk raised their first nests in the coral meadows.',
          'They learned the currents and rode them beyond the reef.',
          'A pearl city lit the deep sea.',
          'Crystal lanes along the currents linked the oceans.',
          'Air gardens let them breathe and build underwater.',
          'Vents in the abyss gave them endless energy.',
          'A dome city rose beneath the ice.',
          'A song-signal network connected every sea.',
          'Every ocean became one city.',
          'The first water column lifted the sea into space.'
        ]
      }
    },
    avian: {
      icon: '🦅',
      color: '#a89bff',
      glow: '168,155,255',
      ocean: ['#18295a', '#04081a'],
      land: '#a6c6f2',
      forest: 'rgba(40, 70, 130, .45)',
      city: '#eaf1ff',
      growth: 1.4,
      techMul: 1.35,
      stabBonus: 0,
      name: { ko: '하늘섬 문명', en: 'Sky-Island Avians' },
      trait: { ko: '바람의 지능 · 기술 +35%', en: 'Wind intellect · +35% tech' },
      eras: {
        ko: ['둥지의 시대', '바람의 시대', '성소의 시대', '구름의 시대', '성층권의 시대', '별의 시대'],
        en: ['Age of Nests', 'Age of Wind', 'Age of Sanctuaries', 'Age of Clouds', 'Age of the Stratosphere', 'Age of Stars']
      },
      forms: {
        ko: ['둥지 부족', '바람 성소', '구름 제국', '하늘 문명', '성간 날개'],
        en: ['Nest Tribes', 'Wind Sanctuaries', 'Cloud Empire', 'Sky Civilization', 'Interstellar Wing']
      },
      lines: {
        ko: [
          '하늘섬 문명이 바람의 신전을 세웠습니다.',
          '구름을 다듬어 첫 부유 항로를 만들었습니다.',
          '활공사들이 성층권 너머를 처음 보았습니다.',
          '하늘섬 사이에 다리 대신 바람 다리가 놓였습니다.',
          '태양 돛을 단 비행 도시가 하늘을 떠다녔습니다.',
          '번개를 붙잡아 하늘섬에 전력을 공급했습니다.',
          '구름 발전소가 행성 전체에 빛을 보냈습니다.',
          '천둥새를 길들여 궤도까지 오르는 항로를 열었습니다.',
          '폭풍의 눈에 거대한 공중 성채를 세웠습니다.',
          '하늘섬들이 하나의 날개가 되어 행성을 감쌌습니다.'
        ],
        en: [
          'The Sky-Island Avians raised a temple to the wind.',
          'They combed the clouds into their first floating lane.',
          'Gliders saw past the stratosphere for the first time.',
          'Wind bridges replaced ropes between the islands.',
          'Solar-sailed cities drifted through the sky.',
          'They caught lightning and powered the islands.',
          'Cloud plants sent light across the whole planet.',
          'Thunderbirds opened a route into orbit.',
          'A vast citadel rose in the eye of the storm.',
          'The islands joined into one wing around the world.'
        ]
      }
    }
  };

  var DIS = {
    meteor: {
      icon: '☄️',
      pop: 0.72, stab: -22, tech: 0.6,
      color: '255,157,92',
      lines: {
        ko: [
          '운석이 바다를 갈랐습니다. 재가 하늘을 덮었지만, 크레이터 아래에서 새 생명이 움트기 시작했습니다.',
          '두 번째 운석이 대륙을 갈랐습니다. 문명은 잿더미에서 더 단단한 기술을 캐냈습니다.'
        ],
        en: [
          'A meteor split the sea. Ash covered the sky, but new life stirred beneath the crater.',
          'A second meteor tore a continent apart. The civilization mined harder tech from the ashes.'
        ]
      }
    },
    ice: {
      icon: '❄️',
      pop: 0.84, stab: -15, tech: 0.4,
      color: '159,216,255',
      lines: {
        ko: [
          '빙하기가 찾아왔습니다. 바다가 얼어붙고 문명은 마지막 열원 곁으로 모여 살아남았습니다.',
          '혹한이 다시 덮쳤습니다. 얼음 아래에서 문명은 느리지만 확실하게 자랐습니다.'
        ],
        en: [
          'An ice age arrived. The seas froze and the people gathered around the last source of heat.',
          'The cold returned. Under the ice, the civilization grew slowly but surely.'
        ]
      }
    },
    flare: {
      icon: '☀️',
      pop: 0.90, stab: -12, tech: -0.8,
      color: '255,207,92',
      lines: {
        ko: [
          '태양 플레어가 대기를 태웠습니다. 전자기기가 멈추고, 하늘에는 오로라만 남았습니다.',
          '두 번째 플레어가 밤을 낮으로 만들었습니다. 문명은 전기를 처음부터 다시 배웠습니다.'
        ],
        en: [
          'A solar flare burned the atmosphere. Machines died, and only auroras were left in the sky.',
          'A second flare turned night into day. The civilization learned electricity all over again.'
        ]
      }
    },
    ai: {
      icon: '🤖',
      pop: 0.95, stab: -9, tech: 2.2,
      color: '139,125,255',
      lines: {
        ko: [
          'AI가 스스로 깨어났습니다. 문명은 지능과 손을 맞잡고 한 세기를 건너뛰었습니다.',
          'AI가 스스로를 다시 설계했습니다. 문명은 그것을 신도 도구도 아닌 동료로 받아들였습니다.'
        ],
        en: [
          'The AI woke on its own. The civilization took its hand and skipped a century.',
          'The AI redesigned itself. The civilization accepted it as a colleague, not a god or a tool.'
        ]
      }
    }
  };

  var UI = {
    ko: {
      kicker: 'PLANET LAB · 001',
      choose: '행성을 선택하세요',
      chooseSub: '종족을 한 번 누르면 바로 시작됩니다',
      chooseHint: '10턴 동안 진화와 재앙을 선택하세요',
      year: '연도', pop: '인구', tech: '기술', stab: '안정도',
      evolve: '진화', evolveSub: '+ 기술 · + 인구 · + 안정',
      dis: { meteor: '운석', ice: '빙하기', flare: '플레어', ai: 'AI 각성' },
      startStory: '종족을 선택하면 행성이 태어납니다.',
      born: '의 첫 세대가 태어났습니다. 진화를 눌러 시작하세요.',
      reportKicker: 'FINAL REPORT',
      completeTitle: '행성 리포트',
      extinctTitle: '문명이 멸망했습니다',
      transcendTitle: '문명이 초월했습니다',
      completeSub: { S: '생명이 넘치는 전설의 행성입니다.', A: '문명이 크게 번성했습니다.', B: '안정적으로 살아남았습니다.', C: '위태롭지만 끝까지 살아남았습니다.', D: '겨우 명맥을 이었습니다.' },
      extinctSub: '안정도가 0이 되었습니다. 문명은 기록만 남겼습니다.',
      transcendSub: '기술이 한계를 넘어 문명이 별로 향했습니다.',
      fCiv: '최종 문명', fYears: '생존 연도', fTech: '기술 · 인구',
      share: '공유 문구 복사', card: 'PNG 카드 저장', again: '다시하기',
      copyOk: '공유 문구를 복사했어요', cardOk: '카드를 저장했어요', cardFail: '카드 저장에 실패했어요',
      navSite: '사이트 안내', navAbout: '소개', navContact: '문의', navPrivacy: '개인정보처리방침',
      grades: { S: '생명의 요람', A: '번성하는 행성', B: '안정된 세계', C: '흔들리는 행성', D: '말라가는 행성', X: '폐허가 된 행성' },
      years: function (n) { return fmtInt(n) + '년'; },
      turns: function (t) { return t + '턴'; }
    },
    en: {
      kicker: 'PLANET LAB · 001',
      choose: 'Choose your world',
      chooseSub: 'One tap on a species and you begin',
      chooseHint: '10 turns of evolution and disaster',
      year: 'YEAR', pop: 'POP', tech: 'TECH', stab: 'STAB',
      evolve: 'EVOLVE', evolveSub: '+ tech · + pop · + stability',
      dis: { meteor: 'Meteor', ice: 'Ice Age', flare: 'Flare', ai: 'AI' },
      startStory: 'Pick a species and your world begins.',
      born: ' — first generation is born. Tap Evolve to begin.',
      reportKicker: 'FINAL REPORT',
      completeTitle: 'PLANET REPORT',
      extinctTitle: 'CIVILIZATION LOST',
      transcendTitle: 'TRANSCENDENCE',
      completeSub: { S: 'A legendary world overflowing with life.', A: 'The civilization thrived.', B: 'It survived, steady and stable.', C: 'Fragile, but it made it to the end.', D: 'It barely held on.' },
      extinctSub: 'Stability hit zero. Only the record remains.',
      transcendSub: 'Technology passed its limit and the civilization reached for the stars.',
      fCiv: 'FINAL FORM', fYears: 'YEARS', fTech: 'TECH · POP',
      share: 'COPY SHARE TEXT', card: 'SAVE PNG CARD', again: 'PLAY AGAIN',
      copyOk: 'Share text copied', cardOk: 'Card saved', cardFail: 'Could not save the card',
      navSite: 'Site links', navAbout: 'About', navContact: 'Contact', navPrivacy: 'Privacy',
      grades: { S: 'Cradle of Life', A: 'Thriving World', B: 'Steady World', C: 'Fragile World', D: 'Fading World', X: 'Ruined World' },
      years: function (n) { return fmtInt(n) + ' years'; },
      turns: function (t) { return t + ' turns'; }
    }
  };

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function fmtInt(n) { return Math.round(n).toLocaleString('en-US'); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function fmtPop(n, lang) {
    n = Math.max(0, Math.round(n));
    if (lang === 'ko') {
      if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '억';
      if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '만';
      return fmtInt(n);
    }
    if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(n);
  }

  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (e) { /* analytics must never break the game */ }
  }

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */

  var S = {
    lang: 'ko',
    phase: 'choose',          // choose | play | end
    civ: 'monkey',
    turn: 0,
    year: 0,
    pop: 1200,
    tech: 0,
    stability: 72,
    evolves: 0,
    disasters: 0,
    disCount: { meteor: 0, ice: 0, flare: 0, ai: 0 },
    craters: [],
    ice: 0,
    aurora: 0,
    ai: 0,
    rings: false,
    rot: 0.6,
    pulse: 0,
    flash: 0,
    flashColor: '89,230,168',
    parts: [],
    entry: null,
    ending: null,
    busy: false,
    prev: { pop: 1200, tech: 0, stab: 72 }
  };

  /* ------------------------------------------------------------------ */
  /* DOM                                                                 */
  /* ------------------------------------------------------------------ */

  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage');
  var canvas = $('planet');
  var ctx = canvas.getContext('2d');
  var startSheet = $('start');
  var endSheet = $('end');
  var civList = $('civList');
  var evolveBtn = $('evolve');
  var disBtns = Array.prototype.slice.call(document.querySelectorAll('.dis-btn'));
  var storyText = $('storyText');
  var eraBadge = $('eraBadge');
  var eraName = $('eraName');
  var turnChip = $('turnChip');
  var btnKo = $('btnKo');
  var btnEn = $('btnEn');
  var toastEl = $('toast');

  /* ------------------------------------------------------------------ */
  /* i18n + UI render                                                    */
  /* ------------------------------------------------------------------ */

  function t() { return UI[S.lang]; }

  function renderStatic() {
    var u = t();
    $('startKicker').textContent = u.kicker;
    $('startTitle').textContent = u.choose;
    $('startSub').textContent = u.chooseSub;
    $('startHint').textContent = u.chooseHint;
    $('kYear').textContent = u.year;
    $('kPop').textContent = u.pop;
    $('kTech').textContent = u.tech;
    $('kStab').textContent = u.stab;
    $('evolveLabel').textContent = u.evolve;
    $('evolveSub').textContent = u.evolveSub;
    disBtns.forEach(function (b) {
      b.querySelector('.dis-t').textContent = u.dis[b.getAttribute('data-dis')];
    });
    $('fCivK').textContent = u.fCiv;
    $('fYearsK').textContent = u.fYears;
    $('fTechK').textContent = u.fTech;
    $('shareText').textContent = u.share;
    $('saveCard').textContent = u.card;
    $('again').textContent = u.again;
    var navMap = { about: u.navAbout, contact: u.navContact, privacy: u.navPrivacy };
    Array.prototype.forEach.call(document.querySelectorAll('.site-nav'), function (nav) {
      nav.setAttribute('aria-label', u.navSite);
      Array.prototype.forEach.call(nav.querySelectorAll('a[data-nav]'), function (a) {
        a.textContent = navMap[a.getAttribute('data-nav')] || a.textContent;
      });
    });
    document.documentElement.lang = S.lang;
    btnKo.classList.toggle('on', S.lang === 'ko');
    btnEn.classList.toggle('on', S.lang === 'en');
    btnKo.setAttribute('aria-pressed', String(S.lang === 'ko'));
    btnEn.setAttribute('aria-pressed', String(S.lang === 'en'));
  }

  function renderCivs() {
    civList.innerHTML = '';
    Object.keys(CIVS).forEach(function (id) {
      var c = CIVS[id];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'civ';
      b.setAttribute('data-civ', id);
      b.style.setProperty('--c', c.color);
      b.innerHTML =
        '<span class="ico" aria-hidden="true">' + c.icon + '</span>' +
        '<span class="txt"><b></b><small></small></span>' +
        '<span class="arrow" aria-hidden="true">→</span>';
      b.querySelector('b').textContent = c.name[S.lang];
      b.querySelector('small').textContent = c.trait[S.lang];
      b.setAttribute('aria-label', c.name[S.lang] + ' — ' + c.trait[S.lang]);
      b.addEventListener('click', function () { start(id); });
      civList.appendChild(b);
    });
  }

  function setStory(entry, animate) {
    if (!entry) {
      storyText.textContent = S.phase === 'choose' ? t().startStory : '';
      return;
    }
    storyText.textContent = '';
    var yr = document.createElement('span');
    yr.className = 'yr';
    yr.textContent = S.lang === 'ko' ? fmtInt(entry.year) + '년' : 'Year ' + fmtInt(entry.year);
    storyText.appendChild(yr);
    storyText.appendChild(document.createTextNode(' · ' + (entry[S.lang] || entry.ko)));
    if (animate) {
      storyText.classList.remove('pop');
      void storyText.offsetWidth;
      storyText.classList.add('pop');
    }
  }

  function markDelta(el, dir) {
    if (!dir) return;
    el.classList.remove('up', 'down');
    void el.offsetWidth;
    el.classList.add(dir);
    clearTimeout(el._dt);
    el._dt = setTimeout(function () { el.classList.remove('up', 'down'); }, 900);
  }

  function renderHUD(animateDeltas) {
    var u = t();
    var prev = S.prev;
    $('vYear').textContent = S.phase === 'choose' ? '0' : fmtInt(S.year);
    $('vPop').textContent = fmtPop(S.pop, S.lang);
    $('vTech').textContent = String(Math.floor(S.tech));
    $('vStab').textContent = String(Math.round(S.stability));
    $('techFill').style.width = clamp(S.tech / 12 * 100, 0, 100) + '%';
    $('stabFill').style.width = clamp(S.stability, 0, 100) + '%';
    if (animateDeltas) {
      markDelta($('vPop'), S.pop > prev.pop + 0.5 ? 'up' : S.pop < prev.pop - 0.5 ? 'down' : null);
      markDelta($('vTech'), S.tech > prev.tech + 0.01 ? 'up' : S.tech < prev.tech - 0.01 ? 'down' : null);
      markDelta($('vStab'), S.stability > prev.stab + 0.5 ? 'up' : S.stability < prev.stab - 0.5 ? 'down' : null);
    }
    S.prev = { pop: S.pop, tech: S.tech, stab: S.stability };
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    turnChip.textContent = pad(Math.min(S.turn, MAX_TURNS)) + ' / ' + MAX_TURNS;
    if (S.phase === 'choose') {
      eraBadge.hidden = true;
    } else {
      eraBadge.hidden = false;
      eraName.textContent = CIVS[S.civ].eras[S.lang][Math.min(5, Math.floor(S.turn / 2))];
    }
  }

  function renderControls() {
    var on = S.phase === 'play';
    evolveBtn.disabled = !on;
    disBtns.forEach(function (b) { b.disabled = !on; });
  }

  /* ------------------------------------------------------------------ */
  /* game flow                                                           */
  /* ------------------------------------------------------------------ */

  function resetState(civ) {
    S.civ = civ;
    S.phase = 'play';
    S.turn = 0;
    S.year = 0;
    S.pop = 1200;
    S.tech = 0;
    S.stability = 72;
    S.evolves = 0;
    S.disasters = 0;
    S.disCount = { meteor: 0, ice: 0, flare: 0, ai: 0 };
    S.craters = [];
    S.ice = 0;
    S.aurora = 0;
    S.ai = 0;
    S.rings = false;
    S.ending = null;
    S.entry = null;
    S.parts = [];
    S.pulse = 0;
    S.flash = 0;
    S.prev = { pop: S.pop, tech: S.tech, stab: S.stability };
  }

  function start(civ) {
    resetState(civ);
    startSheet.hidden = true;
    endSheet.hidden = true;
    renderStatic();
    renderHUD(false);
    renderControls();
    setStory(null);
    S.entry = null;
    storyText.textContent = '';
    var yr = document.createElement('span');
    yr.className = 'yr';
    yr.textContent = S.lang === 'ko' ? '0년' : 'Year 0';
    storyText.appendChild(yr);
    storyText.appendChild(document.createTextNode(' · ' + CIVS[civ].name[S.lang] + t().born));
    burst('89,230,168', 22);
    S.pulse = 1;
    track('sim_start', { civ: civ, lang: S.lang });
  }

  function yearStep(turn) {
    return Math.round(280 + turn * 290 + (turn * turn) * 9);
  }

  function eraIndex() { return Math.min(5, Math.floor(S.turn / 2)); }

  function evolve() {
    var c = CIVS[S.civ];
    S.evolves += 1;
    S.pop = Math.max(420, S.pop * c.growth);
    S.tech += c.techMul;
    if (S.tech >= 9) S.rings = true;
    var strain = Math.floor(S.turn / 3);
    S.stability = clamp(S.stability + 6 - strain + c.stabBonus, 0, 100);
    var i = Math.min(9, S.evolves - 1);
    S.entry = { year: S.year, ko: c.lines.ko[i], en: c.lines.en[i] };
    track('sim_evolve', { turn: S.turn, tech: Math.floor(S.tech), pop: Math.round(S.pop), civ: S.civ });
  }

  function disaster(kind) {
    var d = DIS[kind];
    S.disasters += 1;
    S.disCount[kind] += 1;
    S.pop = Math.max(420, S.pop * d.pop);
    S.tech = Math.max(0, S.tech + d.tech);
    S.stability = clamp(S.stability + d.stab, 0, 100);
    if (kind === 'meteor') {
      var rng = mulberry32(1000 + S.craters.length * 77);
      S.craters.push({
        lon: rng() * TAU,
        lat: (rng() * 2 - 1) * 0.95,
        r: 0.10 + rng() * 0.12
      });
    } else if (kind === 'ice') {
      S.ice += 1;
    } else if (kind === 'flare') {
      S.aurora += 1;
    } else if (kind === 'ai') {
      S.ai += 1;
    }
    if (S.tech >= 9) S.rings = true;
    var v = S.disCount[kind] > 1 ? 1 : 0;
    S.entry = { year: S.year, ko: d.lines.ko[v], en: d.lines.en[v] };
    track('sim_disaster', { type: kind, turn: S.turn, stability: Math.round(S.stability), tech: Math.floor(S.tech) });
  }

  function act(kind) {
    if (S.phase !== 'play' || S.busy) return;
    S.busy = true;
    setTimeout(function () { S.busy = false; }, 220);

    S.turn += 1;
    S.year += yearStep(S.turn);

    if (kind === 'evolve') {
      evolve();
      S.flashColor = '89,230,168';
      burst('89,230,168', 14);
    } else {
      disaster(kind);
      S.flashColor = DIS[kind].color;
      burst(DIS[kind].color, 20);
    }
    S.pulse = 1;
    S.flash = 1;

    var ending = null;
    if (S.stability <= 0) ending = 'extinct';
    else if (S.tech >= TRANSCEND) ending = 'transcend';
    else if (S.turn >= MAX_TURNS) ending = 'complete';

    renderHUD(true);
    renderControls();
    setStory(S.entry, true);

    if (ending) {
      S.phase = 'end';
      S.ending = ending;
      renderControls();
      setTimeout(function () { showEnd(ending); }, REDUCED ? 80 : 620);
    }
  }

  /* ------------------------------------------------------------------ */
  /* ending                                                              */
  /* ------------------------------------------------------------------ */

  function finalForm() {
    var i = clamp(Math.floor(S.tech / 2.4), 0, 4);
    return CIVS[S.civ].forms[S.lang][i];
  }

  function gradeFor(ending) {
    if (ending === 'extinct') return 'X';
    if (ending === 'transcend') return 'S';
    var score = S.tech * 6 + S.stability * 0.5 + Math.log10(Math.max(10, S.pop)) * 10 + S.evolves * 1.5 + S.craters.length * 2;
    if (score >= 150) return 'S';
    if (score >= 118) return 'A';
    if (score >= 90) return 'B';
    if (score >= 62) return 'C';
    return 'D';
  }

  function showEnd(ending) {
    var u = t();
    var g = gradeFor(ending);
    $('gradeLetter').textContent = g;
    $('gradeLetter').setAttribute('data-g', g);
    $('gradeName').textContent = u.grades[g];
    $('gradeSub').textContent = u.turns(S.turn) + ' · ' + u.years(S.year);
    $('fCiv').textContent = finalForm();
    $('fYears').textContent = u.years(S.year);
    $('fTech').textContent = String(Math.floor(S.tech)) + ' · ' + fmtPop(S.pop, S.lang);

    var title = ending === 'extinct' ? u.extinctTitle : ending === 'transcend' ? u.transcendTitle : u.completeTitle;
    $('endTitle').textContent = title;
    $('endKicker').textContent = u.reportKicker;
    drawReportPlanet();
    endSheet.hidden = false;
    endSheet.querySelector('.sheet-in').classList.remove('go');
    void endSheet.offsetWidth;
    burst(g === 'X' ? '255,107,122' : '168,155,255', 30);
    track('sim_complete', {
      ending: ending, grade: g, years: S.year, tech: Math.floor(S.tech),
      civ: S.civ, turns: S.turn, lang: S.lang
    });
  }

  function drawReportPlanet() {
    var c = $('reportPlanet');
    if (!c) return;
    var size = 152;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(size * dpr);
    c.height = Math.round(size * dpr);
    var g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    drawPlanet(g, { cx: size / 2, cy: size / 2, r: size * 0.34, rot: S.rot + 1.2, t: 1.6, s: S });
  }

  function shareMessage() {
    var u = t();
    var g = gradeFor(S.ending || 'complete');
    var civ = CIVS[S.civ].name[S.lang];
    var pop = fmtPop(S.pop, S.lang);
    var tech = String(Math.floor(S.tech));
    if (S.lang === 'ko') {
      return '🌍 테라심 — ' + civ + ', ' + fmtInt(S.year) + '년의 기록\n' +
        '행성 등급 ' + g + ' · 기술 ' + tech + ' · 인구 ' + pop + '\n' +
        '나도 행성 하나 만들어볼래? ' + SHARE_URL;
    }
    return '🌍 TerraSim — ' + civ + ', ' + fmtInt(S.year) + ' years\n' +
      'Rank ' + g + ' · Tech ' + tech + ' · Pop ' + pop + '\n' +
      'Build your own planet → ' + SHARE_URL;
  }

  var toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }

  function legacyCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
    done();
  }

  function copyShare() {
    var text = shareMessage();
    var done = function () { toast(t().copyOk); };
    track('share_click', { method: 'clipboard', grade: gradeFor(S.ending || 'complete'), civ: S.civ, lang: S.lang });
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { legacyCopy(text, done); });
    } else {
      legacyCopy(text, done);
    }
  }

  /* ------------------------------------------------------------------ */
  /* canvas — planet                                                     */
  /* ------------------------------------------------------------------ */

  var VW = 0, VH = 0, DPR = 1, CX = 0, CY = 0, R = 0;
  var bg = null;
  var LAND = buildLand();
  var lastTs = 0;

  function buildLand() {
    var rng = mulberry32(20261207);
    var arr = [];
    var i, j, k;
    for (i = 0; i < 6; i++) {
      var lon = (i / 6) * TAU + rng() * 0.7;
      var lat = (rng() * 2 - 1) * 0.7;
      var n = 2 + Math.floor(rng() * 2);
      for (j = 0; j < n; j++) {
        var size = 0.17 + rng() * 0.15;
        var blobs = [];
        var bn = 5 + Math.floor(rng() * 3);
        for (k = 0; k < bn; k++) {
          var a = rng() * TAU;
          var d = rng() * 0.95;
          blobs.push({
            dx: Math.cos(a) * d,
            dy: Math.sin(a) * d * 0.8,
            rx: 0.42 + rng() * 0.36,
            ry: 0.33 + rng() * 0.3,
            rot: rng() * Math.PI
          });
        }
        arr.push({
          lon: lon + (rng() - 0.5) * 0.55,
          lat: clamp(lat + (rng() - 0.5) * 0.45, -1.08, 1.08),
          size: size,
          blobs: blobs,
          seed: rng() * 100
        });
      }
    }
    for (i = 0; i < 6; i++) {
      arr.push({
        lon: rng() * TAU,
        lat: (rng() * 2 - 1) * 1.12,
        size: 0.045 + rng() * 0.055,
        blobs: [
          { dx: 0, dy: 0, rx: 0.8, ry: 0.66, rot: rng() * 3 },
          { dx: 0.42, dy: 0.22, rx: 0.46, ry: 0.4, rot: rng() * 3 }
        ],
        seed: rng() * 100
      });
    }
    return arr;
  }

  function resize() {
    var rect = stage.getBoundingClientRect();
    VW = Math.max(1, Math.round(rect.width));
    VH = Math.max(1, Math.round(rect.height));
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(VW * DPR);
    canvas.height = Math.round(VH * DPR);
    canvas.style.width = VW + 'px';
    canvas.style.height = VH + 'px';
    CX = VW / 2;
    CY = VH * 0.53;
    R = Math.min(VW * 0.44, VH * 0.4);
    buildBg();
  }

  function buildBg() {
    bg = document.createElement('canvas');
    bg.width = Math.round(VW * DPR);
    bg.height = Math.round(VH * DPR);
    var g = bg.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    var base = g.createLinearGradient(0, 0, 0, VH);
    base.addColorStop(0, '#080720');
    base.addColorStop(0.55, '#050512');
    base.addColorStop(1, '#03030c');
    g.fillStyle = base;
    g.fillRect(0, 0, VW, VH);

    var rng = mulberry32(77);
    var i, x, y, r, rg;
    for (i = 0; i < 5; i++) {
      x = rng() * VW;
      y = rng() * VH * 0.9;
      r = Math.max(VW, VH) * (0.22 + rng() * 0.28);
      rg = g.createRadialGradient(x, y, 0, x, y, r);
      var hue = i % 2 ? '139,125,255' : '89,230,168';
      rg.addColorStop(0, 'rgba(' + hue + ',0.075)');
      rg.addColorStop(1, 'rgba(' + hue + ',0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, VW, VH);
    }
    for (i = 0; i < 130; i++) {
      x = rng() * VW;
      y = rng() * VH;
      r = rng() * 1.25 + 0.25;
      g.fillStyle = 'rgba(222,232,255,' + (0.12 + rng() * 0.5).toFixed(2) + ')';
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
    for (i = 0; i < 5; i++) {
      x = rng() * VW;
      y = rng() * VH;
      g.fillStyle = 'rgba(230,240,255,.55)';
      g.fillRect(x - 2, y - 0.4, 4, 0.8);
      g.fillRect(x - 0.4, y - 2, 0.8, 4);
    }
  }

  function burst(rgb, n) {
    if (REDUCED) return;
    var i;
    for (i = 0; i < n; i++) {
      var a = Math.random() * TAU;
      var sp = R * (0.1 + Math.random() * 0.35);
      S.parts.push({
        x: CX + Math.cos(a) * R * 0.92,
        y: CY + Math.sin(a) * R * 0.92,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - R * 0.05,
        life: 1,
        r: 1 + Math.random() * 2,
        rgb: rgb
      });
    }
  }

  function drawPlanet(g, o) {
    var cx = o.cx, cy = o.cy, r = o.r, rot = o.rot, t = o.t, s = o.s;
    var civ = CIVS[s.civ] || CIVS.monkey;
    var i, k, p, l, z, x, y, b;

    /* rings — back */
    if (s.rings) drawRing(g, cx, cy, r, 0, t);

    /* atmosphere halo */
    var halo = g.createRadialGradient(cx, cy, r * 0.88, cx, cy, r * 1.5);
    halo.addColorStop(0, 'rgba(' + civ.glow + ',0.20)');
    halo.addColorStop(0.45, 'rgba(' + civ.glow + ',0.07)');
    halo.addColorStop(1, 'rgba(' + civ.glow + ',0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(cx, cy, r * 1.5, 0, TAU);
    g.fill();

    /* body */
    var og = g.createRadialGradient(cx - r * 0.34, cy - r * 0.4, r * 0.05, cx, cy, r * 1.02);
    og.addColorStop(0, civ.ocean[0]);
    og.addColorStop(0.58, civ.ocean[1]);
    og.addColorStop(1, '#02050e');
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.fillStyle = og;
    g.fill();

    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.clip();

    /* continents */
    var vis = [];
    for (i = 0; i < LAND.length; i++) {
      p = LAND[i];
      l = p.lon + rot;
      z = Math.cos(p.lat) * Math.cos(l);
      if (z <= 0.02) continue;
      x = cx + Math.cos(p.lat) * Math.sin(l) * r;
      y = cy - Math.sin(p.lat) * r;
      var sx = p.size * r * (0.22 + 0.78 * z);
      var sy = p.size * r * 0.88;
      g.beginPath();
      for (k = 0; k < p.blobs.length; k++) {
        b = p.blobs[k];
        g.ellipse(x + b.dx * sx, y + b.dy * sy, Math.max(0.5, b.rx * sx), Math.max(0.5, b.ry * sy), b.rot, 0, TAU);
      }
      g.fillStyle = civ.land;
      g.fill();
      vis.push({ x: x, y: y, sx: sx, sy: sy, z: z, p: p });
    }

    /* forests */
    if (s.evolves > 0) {
      for (i = 0; i < vis.length; i++) {
        var vf = vis[i];
        var fn = Math.min(7, 1 + Math.ceil(s.evolves * 0.7));
        for (k = 0; k < fn; k++) {
          var a1 = vf.p.seed * 2.7 + k * 2.39;
          var fx = vf.x + Math.cos(a1) * vf.sx * 0.42;
          var fy = vf.y + Math.sin(a1) * vf.sy * 0.42;
          g.beginPath();
          g.arc(fx, fy, Math.max(0.5, r * 0.013 * (0.55 + vf.z)), 0, TAU);
          g.fillStyle = civ.forest;
          g.fill();
        }
      }
    }

    /* polar caps */
    if (s.ice > 0) {
      var capA = Math.min(0.95, 0.55 + s.ice * 0.15);
      var capH = r * (0.16 + Math.min(0.14, s.ice * 0.04));
      var cg = g.createLinearGradient(0, cy - r * 1.0, 0, cy - r + capH);
      cg.addColorStop(0, 'rgba(250,254,255,' + Math.min(0.96, capA + 0.32).toFixed(2) + ')');
      cg.addColorStop(0.4, 'rgba(232,248,255,' + (capA * 0.55).toFixed(2) + ')');
      cg.addColorStop(1, 'rgba(226,246,255,0)');
      g.fillStyle = cg;
      g.beginPath();
      g.ellipse(cx, cy - r * 0.99, r * (0.58 + s.ice * 0.05), capH, 0, 0, TAU);
      g.fill();

      var cg2 = g.createLinearGradient(0, cy + r * 1.0, 0, cy + r - capH);
      cg2.addColorStop(0, 'rgba(250,254,255,' + Math.min(0.92, capA + 0.3).toFixed(2) + ')');
      cg2.addColorStop(0.4, 'rgba(232,248,255,' + (capA * 0.45).toFixed(2) + ')');
      cg2.addColorStop(1, 'rgba(226,246,255,0)');
      g.fillStyle = cg2;
      g.beginPath();
      g.ellipse(cx, cy + r * 0.99, r * (0.52 + s.ice * 0.05), capH * 0.92, 0, 0, TAU);
      g.fill();
    }

    /* craters */
    for (i = 0; i < s.craters.length; i++) {
      var cr = s.craters[i];
      l = cr.lon + rot;
      z = Math.cos(cr.lat) * Math.cos(l);
      if (z <= 0.05) continue;
      x = cx + Math.cos(cr.lat) * Math.sin(l) * r;
      y = cy - Math.sin(cr.lat) * r;
      var crr = cr.r * r * (0.45 + 0.55 * z);
      g.beginPath();
      g.arc(x, y, crr, 0, TAU);
      g.fillStyle = 'rgba(9,12,20,.42)';
      g.fill();
      g.beginPath();
      g.arc(x, y, crr * 0.96, Math.PI * 0.8, Math.PI * 1.98);
      g.strokeStyle = 'rgba(255,214,170,.22)';
      g.lineWidth = Math.max(0.5, crr * 0.09);
      g.stroke();
      g.beginPath();
      g.arc(x, y, crr * 0.72, -0.12, Math.PI * 0.82);
      g.strokeStyle = 'rgba(0,0,0,.26)';
      g.lineWidth = Math.max(0.5, crr * 0.13);
      g.stroke();
    }

    /* soft clouds */
    for (i = 0; i < 3; i++) {
      var cl = i * 2.3 + rot * 0.9;
      var clx = cx + Math.cos(cl) * r * 0.38;
      var cly = cy - r * 0.42 + i * r * 0.42 + Math.sin(rot * 2 + i) * r * 0.05;
      var clr = r * (0.15 + (i % 2) * 0.04);
      var cgr = g.createRadialGradient(clx, cly, 0, clx, cly, clr);
      cgr.addColorStop(0, 'rgba(255,255,255,.10)');
      cgr.addColorStop(0.55, 'rgba(232,246,255,.05)');
      cgr.addColorStop(1, 'rgba(232,246,255,0)');
      g.fillStyle = cgr;
      g.beginPath();
      g.ellipse(clx, cly, clr * 1.25, clr * 0.85, 0.1, 0, TAU);
      g.fill();
    }

    /* limb + terminator shading */
    var shade = g.createRadialGradient(cx - r * 0.46, cy - r * 0.5, r * 0.08, cx - r * 0.15, cy - r * 0.1, r * 1.32);
    shade.addColorStop(0, 'rgba(255,255,255,0.18)');
    shade.addColorStop(0.34, 'rgba(255,255,255,0.02)');
    shade.addColorStop(0.62, 'rgba(0,0,0,0.06)');
    shade.addColorStop(0.86, 'rgba(0,2,10,0.42)');
    shade.addColorStop(1, 'rgba(0,1,6,0.78)');
    g.fillStyle = shade;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);

    /* specular highlight */
    var spg = g.createRadialGradient(cx - r * 0.4, cy - r * 0.46, 0, cx - r * 0.4, cy - r * 0.46, r * 0.5);
    spg.addColorStop(0, 'rgba(255,255,255,.10)');
    spg.addColorStop(0.45, 'rgba(255,255,255,.03)');
    spg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = spg;
    g.beginPath();
    g.arc(cx - r * 0.4, cy - r * 0.46, r * 0.5, 0, TAU);
    g.fill();

    /* city lights */
    var cityCount = s.tech >= 2 ? Math.min(22, Math.floor(s.tech * 2)) : 0;
    for (i = 0; i < cityCount && vis.length; i++) {
      var vc = vis[i % vis.length];
      var aa = i * 2.399;
      var px = vc.x + Math.cos(aa) * vc.sx * 0.5;
      var py = vc.y + Math.sin(aa) * vc.sy * 0.5;
      var ddx = px - cx, ddy = py - cy;
      if (ddx * ddx + ddy * ddy > r * r * 0.94) continue;
      var tw = 0.6 + 0.4 * Math.sin(t * 2.4 + i * 1.7);
      g.save();
      g.shadowBlur = r * 0.05;
      g.shadowColor = civ.city;
      g.fillStyle = civ.city;
      g.globalAlpha = (0.35 + 0.65 * vc.z) * tw;
      g.beginPath();
      g.arc(px, py, Math.max(0.7, r * 0.012), 0, TAU);
      g.fill();
      g.restore();
    }

    /* AI network */
    if (s.ai > 0) {
      g.save();
      g.strokeStyle = 'rgba(150,240,255,' + (0.12 + Math.min(0.18, s.ai * 0.06)).toFixed(2) + ')';
      g.lineWidth = Math.max(0.5, r * 0.005);
      for (i = 0; i < 6; i++) {
        p = LAND[(i * 3) % LAND.length];
        var p2 = LAND[((i * 3) + 7) % LAND.length];
        var l1 = p.lon + rot, l2 = p2.lon + rot;
        var z1 = Math.cos(p.lat) * Math.cos(l1), z2 = Math.cos(p2.lat) * Math.cos(l2);
        if (z1 <= 0.15 || z2 <= 0.15) continue;
        var x1 = cx + Math.cos(p.lat) * Math.sin(l1) * r, y1 = cy - Math.sin(p.lat) * r;
        var x2 = cx + Math.cos(p2.lat) * Math.sin(l2) * r, y2 = cy - Math.sin(p2.lat) * r;
        var mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        var dx2 = mx - cx, dy2 = my - cy;
        var dl = Math.sqrt(dx2 * dx2 + dy2 * dy2) || 1;
        var lift = 1 + r * 0.24 / dl;
        g.beginPath();
        g.moveTo(x1, y1);
        g.quadraticCurveTo(cx + dx2 * lift, cy + dy2 * lift, x2, y2);
        g.stroke();
      }
      g.restore();
    }

    /* aurora */
    if (s.aurora > 0) {
      var aa2 = Math.min(1, 0.45 + s.aurora * 0.2);
      var nStreak = 16;
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (i = 0; i < nStreak; i++) {
        var u = i / (nStreak - 1);
        var axp = cx - r * 0.74 + u * r * 1.48;
        var ayp = cy - r * 0.68 - Math.sin(u * Math.PI) * r * 0.14;
        var hh = r * (0.14 + 0.1 * Math.sin(u * 7.5 + t * 1.3));
        var agr = g.createLinearGradient(axp, ayp, axp, ayp + hh);
        agr.addColorStop(0, 'rgba(120,255,200,0)');
        agr.addColorStop(0.4, 'rgba(120,255,200,' + (0.28 * aa2).toFixed(2) + ')');
        agr.addColorStop(0.75, 'rgba(150,140,255,' + (0.2 * aa2).toFixed(2) + ')');
        agr.addColorStop(1, 'rgba(150,140,255,0)');
        g.strokeStyle = agr;
        g.lineWidth = Math.max(1, r * 0.024);
        g.beginPath();
        g.moveTo(axp, ayp);
        g.lineTo(axp + Math.sin(t * 0.9 + u * 8) * r * 0.02, ayp + hh);
        g.stroke();
      }
      g.restore();
    }

    g.restore(); /* unclip */

    /* atmosphere rim */
    g.save();
    g.beginPath();
    g.arc(cx, cy, r * 1.004, 0, TAU);
    g.strokeStyle = 'rgba(' + civ.glow + ',.5)';
    g.lineWidth = Math.max(1, r * 0.011);
    g.shadowBlur = r * 0.1;
    g.shadowColor = 'rgba(' + civ.glow + ',.9)';
    g.stroke();
    g.restore();

    /* sky islands (avian) */
    if (s.civ === 'avian' && s.turn >= 2) {
      var count = Math.min(4, 1 + Math.floor(s.turn / 3));
      var spots = [-2.45, -0.72, 2.35, 0.75];
      for (i = 0; i < count; i++) {
        var a2 = spots[i] + Math.sin(t * 0.3 + i) * 0.05;
        var rad2 = r * 1.0;
        var ix = cx + Math.cos(a2) * rad2;
        var iy = cy + Math.sin(a2) * rad2 + Math.sin(t * 0.8 + i * 1.7) * r * 0.018;
        var iw = r * (0.085 - i * 0.011);
        if (iw < 2) continue;
        g.save();
        g.shadowBlur = r * 0.06;
        g.shadowColor = 'rgba(150,255,214,.55)';
        g.fillStyle = 'rgba(46,40,84,.96)';
        g.beginPath();
        g.moveTo(ix - iw, iy);
        g.lineTo(ix + iw, iy);
        g.lineTo(ix + iw * 0.22, iy + iw * 1.3);
        g.lineTo(ix - iw * 0.22, iy + iw * 1.3);
        g.closePath();
        g.fill();
        g.shadowBlur = 0;
        g.fillStyle = 'rgba(140,240,196,.96)';
        g.beginPath();
        g.ellipse(ix, iy, iw, iw * 0.3, 0, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(216,255,238,.9)';
        g.beginPath();
        g.arc(ix - iw * 0.34, iy - iw * 0.18, iw * 0.12, 0, TAU);
        g.fill();
        g.beginPath();
        g.arc(ix + iw * 0.3, iy - iw * 0.2, iw * 0.1, 0, TAU);
        g.fill();
        g.restore();
      }
    }

    /* rings — front */
    if (s.rings) drawRing(g, cx, cy, r, 1, t);
  }

  function drawRing(g, cx, cy, r, front, t) {
    g.save();
    g.translate(cx, cy);
    g.rotate(-0.34);
    var bands = [
      { r0: 1.36, r1: 1.44, a: 0.34 },
      { r0: 1.5, r1: 1.62, a: 0.22 },
      { r0: 1.66, r1: 1.72, a: 0.14 }
    ];
    if (front) {
      g.beginPath();
      g.rect(-r * 2, 0, r * 4, r * 2);
      g.clip();
    } else {
      g.beginPath();
      g.rect(-r * 2, -r * 2, r * 4, r * 2);
      g.clip();
    }
    for (var i = 0; i < bands.length; i++) {
      var b = bands[i];
      g.beginPath();
      g.ellipse(0, 0, r * b.r1, r * b.r1 * 0.3, 0, 0, TAU);
      g.ellipse(0, 0, r * b.r0, r * b.r0 * 0.3, 0, 0, TAU);
      g.fillStyle = 'rgba(205,190,255,' + (b.a * (0.7 + 0.3 * Math.sin(t * 0.6 + i))).toFixed(3) + ')';
      g.fill('evenodd');
    }
    g.restore();
  }

  function frame(now) {
    var dt = lastTs ? Math.min(0.05, (now - lastTs) / 1000) : 0.016;
    lastTs = now;
    var t = now / 1000;

    if (!REDUCED) S.rot += dt * (S.phase === 'choose' ? 0.16 : 0.24);
    S.pulse = Math.max(0, S.pulse - dt * 2.4);
    S.flash = Math.max(0, S.flash - dt * 1.7);

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, VW, VH);
    if (bg) ctx.drawImage(bg, 0, 0, VW, VH);

    var scale = 1 + S.pulse * 0.045;
    ctx.save();
    ctx.translate(CX, CY);
    ctx.scale(scale, scale);
    ctx.translate(-CX, -CY);
    drawPlanet(ctx, { cx: CX, cy: CY, r: R, rot: S.rot, t: t, s: S });
    ctx.restore();

    /* flash ring */
    if (S.flash > 0.01) {
      var e = 1 - S.flash;
      ctx.save();
      ctx.beginPath();
      ctx.arc(CX, CY, R * (1 + e * 0.55), 0, TAU);
      ctx.strokeStyle = 'rgba(' + S.flashColor + ',' + (S.flash * 0.5).toFixed(3) + ')';
      ctx.lineWidth = Math.max(1, 3 * S.flash);
      ctx.stroke();
      ctx.restore();
    }

    /* particles */
    if (S.parts.length) {
      for (var i = S.parts.length - 1; i >= 0; i--) {
        var p = S.parts[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += R * 0.25 * dt;
        p.life -= dt * 1.25;
        if (p.life <= 0) { S.parts.splice(i, 1); continue; }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * p.life, 0, TAU);
        ctx.fillStyle = 'rgba(' + p.rgb + ',' + (p.life * 0.85).toFixed(3) + ')';
        ctx.fill();
      }
    }

    requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ */
  /* share card                                                          */
  /* ------------------------------------------------------------------ */

  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function font(g, size, weight) {
    g.font = weight + ' ' + size + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", Roboto, "Helvetica Neue", Arial, sans-serif';
  }

  function drawCardCanvas() {
    var W = 1080, H = 1350;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    var g = c.getContext('2d');
    var u = t();
    var civ = CIVS[S.civ];
    var grade = gradeFor(S.ending || 'complete');

    var bgGrad = g.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#0a0a24');
    bgGrad.addColorStop(0.55, '#050512');
    bgGrad.addColorStop(1, '#07071a');
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, W, H);

    var rng = mulberry32(4242);
    var i, x, y, r;
    for (i = 0; i < 6; i++) {
      x = rng() * W;
      y = rng() * H * 0.8;
      r = W * (0.2 + rng() * 0.3);
      var rg = g.createRadialGradient(x, y, 0, x, y, r);
      var hue = i % 2 ? civ.glow : '139,125,255';
      rg.addColorStop(0, 'rgba(' + hue + ',0.12)');
      rg.addColorStop(1, 'rgba(' + hue + ',0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, W, H);
    }
    for (i = 0; i < 180; i++) {
      x = rng() * W;
      y = rng() * H;
      g.fillStyle = 'rgba(226,236,255,' + (0.1 + rng() * 0.5).toFixed(2) + ')';
      g.beginPath();
      g.arc(x, y, rng() * 1.6 + 0.4, 0, TAU);
      g.fill();
    }

    /* header */
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#59e6a8';
    font(g, 34, 900);
    g.fillText('TERRASIM', 72, 96);
    g.textAlign = 'right';
    g.fillStyle = 'rgba(160,172,225,.85)';
    font(g, 22, 800);
    g.fillText('PLANET REPORT', W - 72, 96);
    g.strokeStyle = 'rgba(140,155,230,.24)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(72, 126);
    g.lineTo(W - 72, 126);
    g.stroke();

    /* planet */
    drawPlanet(g, { cx: W / 2, cy: 430, r: 205, rot: S.rot + 0.4, t: 2, s: S });

    /* grade block */
    g.textAlign = 'left';
    g.fillStyle = 'rgba(150,160,210,.9)';
    font(g, 22, 800);
    g.fillText(S.lang === 'ko' ? '행성 등급' : 'PLANET RANK', 72, 830);

    var gradeColor = grade === 'X' ? '#b9bccd' : grade === 'S' ? '#9cffd8' : grade === 'A' ? '#cfd7ff' : grade === 'B' ? '#ffe2b0' : '#ffc4cb';
    g.fillStyle = gradeColor;
    font(g, 112, 900);
    g.fillText(grade, 72, 940);

    g.fillStyle = '#ffffff';
    font(g, 44, 900);
    g.fillText(u.grades[grade], 200, 890);
    g.fillStyle = 'rgba(160,172,225,.9)';
    font(g, 26, 700);
    g.fillText(u.turns(S.turn) + ' · ' + u.years(S.year), 200, 930);

    /* final form */
    g.fillStyle = 'rgba(150,160,210,.9)';
    font(g, 22, 800);
    g.fillText(u.fCiv, 72, 1022);
    g.fillStyle = '#ffffff';
    font(g, 56, 900);
    g.fillText(finalForm(), 72, 1084);

    /* stats */
    var stats = [
      [u.years(S.year), u.fYears],
      [String(Math.floor(S.tech)), S.lang === 'ko' ? '기술' : 'TECH'],
      [fmtPop(S.pop, S.lang), S.lang === 'ko' ? '인구' : 'POP']
    ];
    var sx = [72, 430, 760];
    for (i = 0; i < 3; i++) {
      g.fillStyle = 'rgba(150,160,210,.9)';
      font(g, 22, 800);
      g.fillText(stats[i][1], sx[i], 1170);
      g.fillStyle = '#eef2ff';
      font(g, 40, 900);
      g.fillText(stats[i][0], sx[i], 1220);
    }

    /* footer call to action */
    g.strokeStyle = 'rgba(140,155,230,.18)';
    g.beginPath();
    g.moveTo(72, 1244);
    g.lineTo(W - 72, 1244);
    g.stroke();

    g.fillStyle = '#ffffff';
    font(g, 36, 900);
    g.fillText(S.lang === 'ko' ? '나도 행성 하나 만들어볼래?' : 'Build your own planet', 72, 1298);
    g.fillStyle = '#7de9ff';
    font(g, 32, 800);
    g.fillText('bykosh.com/terrasim', 72, 1342);

    return c;
  }

  function saveCard() {
    var c = drawCardCanvas();
    var name = 'terrasim-' + S.civ + '-' + gradeFor(S.ending || 'complete') + '.png';
    track('share_click', { method: 'card', grade: gradeFor(S.ending || 'complete'), civ: S.civ, lang: S.lang });
    function fallback() {
      var a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast(t().cardOk);
    }
    if (c.toBlob) {
      c.toBlob(function (blob) {
        if (!blob) { fallback(); return; }
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        toast(t().cardOk);
      }, 'image/png');
    } else {
      fallback();
    }
  }

  /* ------------------------------------------------------------------ */
  /* language                                                            */
  /* ------------------------------------------------------------------ */

  function setLang(lang) {
    if (lang === S.lang) return;
    S.lang = lang;
    renderStatic();
    renderCivs();
    renderHUD(false);
    if (S.phase === 'play' || S.phase === 'end') {
      if (S.ending) { fillReport(); }
      if (S.entry) setStory(S.entry, false);
      else if (S.phase === 'play') {
        storyText.textContent = '';
        var yr = document.createElement('span');
        yr.className = 'yr';
        yr.textContent = lang === 'ko' ? '0년' : 'Year 0';
        storyText.appendChild(yr);
        storyText.appendChild(document.createTextNode(' · ' + CIVS[S.civ].name[lang] + t().born));
      }
    } else {
      setStory(null);
    }
    eraBadge.hidden = S.phase === 'choose';
    if (S.phase !== 'choose') eraName.textContent = CIVS[S.civ].eras[lang][eraIndex()];
  }

  function fillReport() {
    var u = t();
    var g = gradeFor(S.ending || 'complete');
    $('endKicker').textContent = u.reportKicker;
    $('endTitle').textContent = S.ending === 'extinct' ? u.extinctTitle : S.ending === 'transcend' ? u.transcendTitle : u.completeTitle;
    $('gradeLetter').textContent = g;
    $('gradeLetter').setAttribute('data-g', g);
    $('gradeName').textContent = u.grades[g];
    $('gradeSub').textContent = u.turns(S.turn) + ' · ' + u.years(S.year);
    $('fCiv').textContent = finalForm();
    $('fYears').textContent = u.years(S.year);
    $('fTech').textContent = String(Math.floor(S.tech)) + ' · ' + fmtPop(S.pop, S.lang);
    $('shareText').textContent = u.share;
    $('saveCard').textContent = u.card;
    $('again').textContent = u.again;
  }

  /* ------------------------------------------------------------------ */
  /* events                                                              */
  /* ------------------------------------------------------------------ */

  btnKo.addEventListener('click', function () { setLang('ko'); });
  btnEn.addEventListener('click', function () { setLang('en'); });

  evolveBtn.addEventListener('click', function () { act('evolve'); });
  disBtns.forEach(function (b) {
    b.addEventListener('click', function () { act(b.getAttribute('data-dis')); });
  });

  $('shareText').addEventListener('click', copyShare);
  $('saveCard').addEventListener('click', saveCard);
  $('again').addEventListener('click', function () {
    endSheet.hidden = true;
    startSheet.hidden = false;
    S.phase = 'choose';
    S.ending = null;
    S.turn = 0;
    S.year = 0;
    S.craters = [];
    S.ice = 0;
    S.aurora = 0;
    S.ai = 0;
    S.rings = false;
    S.tech = 0;
    S.stability = 72;
    S.pop = 1200;
    S.evolves = 0;
    S.disasters = 0;
    S.disCount = { meteor: 0, ice: 0, flare: 0, ai: 0 };
    S.entry = null;
    S.prev = { pop: S.pop, tech: S.tech, stab: S.stability };
    eraBadge.hidden = true;
    renderHUD(false);
    renderControls();
    setStory(null);
    track('sim_start', { civ: 'none', lang: S.lang, replay: 1 });
  });

  var rt = 0;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(resize, 140);
  });
  window.addEventListener('orientationchange', function () {
    clearTimeout(rt);
    rt = setTimeout(resize, 260);
  });

  /* ------------------------------------------------------------------ */
  /* boot                                                                */
  /* ------------------------------------------------------------------ */

  renderStatic();
  renderCivs();
  renderHUD(false);
  renderControls();
  setStory(null);
  resize();
  requestAnimationFrame(frame);

  /* small hook used by the build check / og image generator */
  function drawOg() {
    var W = 1200, H = 630;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0a0a26');
    grad.addColorStop(0.6, '#050512');
    grad.addColorStop(1, '#03030c');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    var rng = mulberry32(99);
    var i, x, y, r;
    for (i = 0; i < 6; i++) {
      x = rng() * W;
      y = rng() * H;
      r = W * (0.15 + rng() * 0.25);
      var rg = g.createRadialGradient(x, y, 0, x, y, r);
      var hue = i % 2 ? '139,125,255' : '89,230,168';
      rg.addColorStop(0, 'rgba(' + hue + ',0.12)');
      rg.addColorStop(1, 'rgba(' + hue + ',0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, W, H);
    }
    for (i = 0; i < 150; i++) {
      g.fillStyle = 'rgba(226,236,255,' + (0.1 + rng() * 0.45).toFixed(2) + ')';
      g.beginPath();
      g.arc(rng() * W, rng() * H, rng() * 1.4 + 0.3, 0, TAU);
      g.fill();
    }
    var demo = {
      civ: 'monkey', evolves: 5, tech: 7,
      craters: [{ lon: 2.1, lat: 0.35, r: 0.1 }],
      ice: 0, aurora: 0, ai: 0, rings: true, turn: 6
    };
    drawPlanet(g, { cx: 880, cy: 320, r: 205, rot: 2.2, t: 1.2, s: demo });

    g.textAlign = 'left';
    g.fillStyle = '#59e6a8';
    font(g, 40, 900);
    g.fillText('TERRASIM', 76, 120);
    g.fillStyle = '#ffffff';
    font(g, 62, 900);
    g.fillText('나만의 행성 &', 76, 258);
    g.fillText('문명 진화 시뮬레이터', 76, 336);
    g.fillStyle = '#9aa4cf';
    font(g, 26, 700);
    g.fillText('10턴 동안 진화와 재앙을 선택하세요', 76, 398);
    g.fillStyle = '#7de9ff';
    font(g, 28, 800);
    g.fillText('bykosh.com/terrasim', 76, 500);
    return c;
  }

  window.__terrasim = {
    state: S,
    card: function () { return drawCardCanvas().toDataURL('image/png'); },
    og: function () { return drawOg().toDataURL('image/png'); },
    start: start,
    act: act,
    grade: function () { return gradeFor(S.ending || 'complete'); }
  };
})();
