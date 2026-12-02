/* 무인도 생존 시뮬레이터 — 게임 구조 데이터 (모든 문구는 lang/ko.js · lang/en.js)
   This file holds structure only: ids, icons, numbers, conditions, effects.
   Every human-readable string lives in lang/ so one engine serves both languages. */
window.IslandData = (function () {
  'use strict';

  const ISLANDS = [
    {
      key: 'jungle', icon: '🌴',
      mods: { wood: 1.25, fiber: 1.3, stone: 0.6, water: 0.95, food: 1.2, danger: 1.15 }
    },
    {
      key: 'volcanic', icon: '🌋',
      mods: { wood: 0.6, fiber: 0.7, stone: 1.5, water: 0.75, food: 0.75, danger: 1.0 }
    },
    {
      key: 'coral', icon: '🏝️',
      mods: { wood: 0.7, fiber: 0.8, stone: 1.1, water: 0.7, food: 1.35, danger: 0.9 }
    }
  ];

  const ITEMS = [
    { key: 'lighter', icon: '🔥' },
    { key: 'knife', icon: '🔪' },
    { key: 'firstaid', icon: '🧰' },
    { key: 'phone', icon: '📱' },
    { key: 'fishingline', icon: '🎣' },
    { key: 'bottle', icon: '🍶' },
    { key: 'flashlight', icon: '🔦' },
    { key: 'bag', icon: '🛍️' },
    { key: 'rope', icon: '🪢' },
    { key: 'lens', icon: '🔍' },
    { key: 'chocolate', icon: '🍫' },
    { key: 'tarp', icon: '🟦' }
  ];

  const RECIPES = [
    { id: 'fire', icon: '🔥', cost: { wood: 2, stone: 1 }, show: (s) => !s.fire },
    { id: 'shelter1', icon: '⛺', cost: { wood: 3, fiber: 3 }, show: (s) => s.shelter === 0 },
    { id: 'shelter2', icon: '🏚️', cost: { wood: 3, stone: 2, fiber: 2 }, show: (s) => s.shelter === 1 },
    { id: 'shelter3', icon: '🏡', cost: { wood: 4, stone: 3, fiber: 3 }, show: (s) => s.shelter === 2 },
    { id: 'purifier', icon: '⚗️', cost: { stone: 3, fiber: 2, wood: 1 }, show: (s) => !s.purifier, needFire: true },
    { id: 'spear', icon: '🔱', cost: { wood: 2, stone: 1, fiber: 1 }, show: (s) => !s.flags.spear },
    { id: 'raft1', icon: '🪵', cost: { wood: 4, fiber: 2 }, show: (s) => s.raft === 0 },
    { id: 'raft2', icon: '🪵', cost: { wood: 3, fiber: 3, stone: 1 }, show: (s) => s.raft === 1 },
    { id: 'raft3', icon: '⛵', cost: { fiber: 4, wood: 2 }, show: (s) => s.raft === 2 }
  ];

  /* ── 이벤트 구조 ──────────────────────────────────────────
     { id, icon, weight, once?, cond?(s), choices:[
        { id, cond?(s), outcomes:[ {p, eff|roll, textKey?} ] } ] }
     eff    : 객체 또는 함수(s) — 수치·상태 변화만 담당
     roll   : (s, h) => ({ key, params?, eff })  — 확률 분기와 결과 문구 키
     textKey: 'a'|'b' 또는 (s) => 'a'|'b'        — 조건별 문구 선택
     h      : { rand(a,b), chance(p), pick(arr), items, res(w,st,fi) }
  --------------------------------------------------------- */
  const EVENTS = [
    {
      id: 'squall', icon: '⛈️', weight: 3,
      choices: [
        {
          id: 'hide', outcomes: [
            { p: 0.65, eff: { mental: -3 } },
            { p: 0.35, eff: { hp: -13, mental: -4 } }
          ]
        },
        {
          id: 'catch', outcomes: [
            { p: 1, eff: (s) => ({ water: 16 + (s.items.indexOf('bottle') >= 0 ? 8 : 0) + (s.items.indexOf('bag') >= 0 ? 6 : 0), mental: -2 }) }
          ]
        },
        {
          id: 'cower', outcomes: [
            { p: 1, eff: { water: 6, hp: -3, mental: -6 } }
          ]
        }
      ]
    },
    {
      id: 'typhoon', icon: '🌪️', weight: 2, cond: (s) => s.day >= 3,
      choices: [
        {
          id: 'hold', outcomes: [
            {
              p: 1, textKey: (s) => (s.shelter >= 2 ? 'strong' : 'weak'),
              eff: (s) => (s.shelter >= 2 ? { mental: -4 } : { hp: -16, mental: -8, shelter: 0 })
            }
          ]
        },
        {
          id: 'sand', outcomes: [
            { p: 1, eff: { hp: -10, mental: -7, water: -5 } }
          ]
        },
        {
          id: 'tie', cond: (s) => s.raft > 0, outcomes: [
            { p: 0.75, eff: { mental: -5, hp: -4 } },
            { p: 0.25, eff: { raft: -1, hp: -8, mental: -10 } }
          ]
        }
      ]
    },
    {
      id: 'driftbox', icon: '📦', weight: 3, once: true,
      choices: [
        {
          id: 'open', outcomes: [
            {
              p: 1,
              roll: (s, h) => {
                if (h.chance(0.45)) {
                  const it = h.pick(h.items.filter((i) => s.items.indexOf(i.key) < 0));
                  if (it) return { key: 'item', params: { item: it.key }, eff: { item: it.key, mental: 4 } };
                  return { key: 'none', eff: { mental: -2 } };
                }
                return { key: 'res', eff: { res: h.res(3, 2, 3) } };
              }
            }
          ]
        },
        {
          id: 'smash', outcomes: [
            { p: 1, eff: { res: { wood: 4 }, mental: -1 } }
          ]
        },
        {
          id: 'watch', outcomes: [
            { p: 1, eff: { mental: -2 } }
          ]
        }
      ]
    },
    {
      id: 'boar', icon: '🐗', weight: 3, cond: (s) => s.island.key !== 'coral',
      choices: [
        {
          id: 'tree', outcomes: [
            { p: 0.7, eff: { mental: -4 } },
            { p: 0.3, eff: { hp: -18, mental: -6 } }
          ]
        },
        {
          id: 'fight', cond: (s) => s.flags.spear || s.items.indexOf('knife') >= 0, outcomes: [
            { p: 0.6, eff: { hunger: 20, mental: -3, kill: true } },
            { p: 0.4, eff: { hp: -20, mental: -8 } }
          ]
        },
        {
          id: 'shout', outcomes: [
            { p: 0.5, eff: { mental: 3 } },
            { p: 0.5, eff: { hp: -12, mental: -5 } }
          ]
        }
      ]
    },
    {
      id: 'crab', icon: '🦀', weight: 3,
      choices: [
        {
          id: 'hand', outcomes: [
            { p: 0.7, eff: { hunger: 14, hp: -4 } },
            { p: 0.3, eff: { hunger: 3, hp: -3 } }
          ]
        },
        {
          id: 'dig', outcomes: [
            { p: 1, eff: { hunger: 11, mental: -2 } }
          ]
        },
        {
          id: 'pass', outcomes: [
            { p: 1, eff: { mental: 5 } }
          ]
        }
      ]
    },
    {
      id: 'fever', icon: '🤒', weight: 2, cond: (s) => s.hp < 65 || s.water < 40,
      choices: [
        {
          id: 'firstaid', cond: (s) => s.items.indexOf('firstaid') >= 0, outcomes: [
            { p: 1, eff: { hp: 22, removeItem: 'firstaid', mental: 4 } }
          ]
        },
        {
          id: 'herb', outcomes: [
            { p: 0.6, eff: { hp: 10, mental: -2 } },
            { p: 0.4, eff: { hp: -12, water: -10 } }
          ]
        },
        {
          id: 'endure', outcomes: [
            { p: 1, eff: { water: -12, hp: -7, mental: -5 } }
          ]
        }
      ]
    },
    {
      id: 'radio', icon: '📻', weight: 2, once: true, cond: (s) => s.day >= 3,
      choices: [
        {
          id: 'fix', outcomes: [
            {
              p: 0.45,
              roll: (s, h) => {
                const bonus = s.items.indexOf('knife') >= 0 ? 0.15 : 0;
                if (h.chance(0.45 + bonus)) return { key: 'ok', eff: { radio: true, mental: 12 } };
                return { key: 'fail', eff: { hp: -4, mental: -8 } };
              }
            }
          ]
        },
        {
          id: 'parts', outcomes: [
            { p: 1, eff: { res: { wood: 1, stone: 2, fiber: 1 }, flags: { parts: true } } }
          ]
        },
        {
          id: 'leave', outcomes: [
            { p: 1, eff: { mental: 3 } }
          ]
        }
      ]
    },
    {
      id: 'meteor', icon: '🌠', weight: 2,
      choices: [
        {
          id: 'wish', outcomes: [
            { p: 1, eff: { mental: 16 } }
          ]
        },
        {
          id: 'stars', outcomes: [
            { p: 1, eff: { mental: 9, flags: { star: true } } }
          ]
        },
        {
          id: 'sleep', outcomes: [
            { p: 1, eff: { hp: 9 } }
          ]
        }
      ]
    },
    {
      id: 'poisonberry', icon: '🍇', weight: 3,
      choices: [
        {
          id: 'taste', outcomes: [
            { p: 0.5, eff: { hunger: 15, water: 5 } },
            { p: 0.5, eff: { hp: -17, water: -12, mental: -5 } }
          ]
        },
        {
          id: 'cut', outcomes: [
            { p: 0.7, eff: { mental: 2 } },
            { p: 0.3, eff: { hp: -6 } }
          ]
        },
        {
          id: 'pass', outcomes: [
            { p: 1, eff: { hunger: -2, mental: 1 } }
          ]
        }
      ]
    },
    {
      id: 'wreck', icon: '🚢', weight: 2, once: true,
      choices: [
        {
          id: 'search', outcomes: [
            {
              p: 1,
              roll: (s, h) => {
                const r = { wood: 3 + h.rand(0, 2), stone: h.rand(0, 2) };
                if (h.chance(0.2)) return { key: 'trap', eff: { res: r, hp: -11 } };
                return { key: 'good', eff: { res: r, mental: 4 } };
              }
            }
          ]
        },
        {
          id: 'pick', outcomes: [
            { p: 1, eff: { res: { wood: 2, fiber: 1 } } }
          ]
        },
        {
          id: 'watch', outcomes: [
            { p: 1, eff: { mental: -3 } }
          ]
        }
      ]
    },
    {
      id: 'shark', icon: '🦈', weight: 2,
      choices: [
        {
          id: 'retreat', outcomes: [
            { p: 1, eff: { water: -4, mental: -5 } }
          ]
        },
        {
          id: 'spear', cond: (s) => s.flags.spear, outcomes: [
            { p: 0.5, eff: { hunger: 16, mental: -4 } },
            { p: 0.5, eff: { hp: -10, mental: -8 } }
          ]
        },
        {
          id: 'other', outcomes: [
            { p: 1, eff: { water: -6, hp: -3 } }
          ]
        }
      ]
    },
    {
      id: 'snake', icon: '🐍', weight: 3, cond: (s) => s.island.key !== 'coral',
      choices: [
        {
          id: 'retreat', outcomes: [
            { p: 1, eff: { mental: -4 } }
          ]
        },
        {
          id: 'press', outcomes: [
            { p: 0.55, eff: { hunger: 14, mental: -3 } },
            { p: 0.45, eff: { hp: -16, mental: -8 } }
          ]
        },
        {
          id: 'stone', outcomes: [
            { p: 0.6, eff: { mental: 1 } },
            { p: 0.4, eff: { hp: -7 } }
          ]
        }
      ]
    },
    {
      id: 'sunburn', icon: '☀️', weight: 2, cond: (s) => s.island.key === 'coral',
      choices: [
        {
          id: 'shade', outcomes: [
            { p: 1, eff: { water: -6, hp: 5 } }
          ]
        },
        {
          id: 'sea', outcomes: [
            { p: 1, eff: { hp: -3, mental: 6 } }
          ]
        },
        {
          id: 'leaves', outcomes: [
            { p: 0.7, eff: { water: -4, mental: 4 } },
            { p: 0.3, eff: { hp: -7, mental: -3 } }
          ]
        }
      ]
    },
    {
      id: 'nightcold', icon: '🥶', weight: 3,
      choices: [
        {
          id: 'fire', cond: (s) => s.fire, outcomes: [
            { p: 1, eff: { mental: 7, res: { wood: -1 } } }
          ]
        },
        {
          id: 'curl', outcomes: [
            { p: 1, eff: { hp: -7, mental: -5 } }
          ]
        },
        {
          id: 'run', outcomes: [
            { p: 1, eff: { hp: -2, water: -5, mental: 4 } }
          ]
        }
      ]
    },
    {
      id: 'seagull', icon: '🥚', weight: 2,
      choices: [
        {
          id: 'eggs', outcomes: [
            { p: 0.7, eff: { hunger: 14 } },
            { p: 0.3, eff: { hp: -9, hunger: 4, mental: -3 } }
          ]
        },
        {
          id: 'one', outcomes: [
            { p: 1, eff: { hunger: 8, mental: 4 } }
          ]
        },
        {
          id: 'watch', outcomes: [
            { p: 1, eff: { mental: 6 } }
          ]
        }
      ]
    },
    {
      id: 'turtle', icon: '🐢', weight: 2,
      choices: [
        {
          id: 'flip', outcomes: [
            { p: 1, eff: { hunger: 24, mental: -6 } }
          ]
        },
        {
          id: 'ride', outcomes: [
            { p: 1, eff: { mental: 12 } }
          ]
        },
        {
          id: 'release', outcomes: [
            { p: 1, eff: { mental: 8 } }
          ]
        }
      ]
    },
    {
      id: 'cave', icon: '🕳️', weight: 2, once: true,
      choices: [
        {
          id: 'torch', cond: (s) => s.fire, outcomes: [
            { p: 0.6, eff: { res: { stone: 4 }, mental: 3, flags: { cave: true } } },
            { p: 0.4, eff: { hp: -14, mental: -9 } }
          ]
        },
        {
          id: 'reach', outcomes: [
            { p: 0.55, eff: { res: { stone: 2 }, mental: -2 } },
            { p: 0.45, eff: { hp: -6, mental: -8 } }
          ]
        },
        {
          id: 'entrance', outcomes: [
            { p: 1, eff: { res: { stone: 2 } } }
          ]
        }
      ]
    },
    {
      id: 'spring', icon: '💧', weight: 2, once: true,
      choices: [
        {
          id: 'drink', outcomes: [
            { p: 1, eff: { water: 38, mental: 6, flags: { spring: true } } }
          ]
        },
        {
          id: 'store', outcomes: [
            { p: 1, eff: { water: 20, flags: { spring: true, cache: true } } }
          ]
        },
        {
          id: 'mark', outcomes: [
            { p: 1, eff: { water: 12, mental: 6, flags: { spring: true } } }
          ]
        }
      ]
    },
    {
      id: 'stormship', icon: '🚢', weight: 2, cond: (s) => s.day >= 4,
      choices: [
        {
          id: 'smoke', cond: (s) => s.fire, outcomes: [
            {
              p: 1,
              roll: (s, h) => {
                const p = Math.min(0.6, 0.18 + s.signal * 0.08);
                if (h.chance(p)) return { key: 'seen', eff: { rescue: true } };
                return { key: 'missed', eff: { mental: -8, signal: 1 } };
              }
            }
          ]
        },
        {
          id: 'shout', outcomes: [
            { p: 0.12, eff: { rescue: true } },
            { p: 0.88, eff: { hp: -4, water: -6, mental: -7 } }
          ]
        },
        {
          id: 'watch', outcomes: [
            { p: 1, eff: { mental: -6 } }
          ]
        }
      ]
    },
    {
      id: 'hallucination', icon: '🌀', weight: 3, cond: (s) => s.mental < 40,
      choices: [
        {
          id: 'water', outcomes: [
            { p: 1, eff: { mental: 9, water: -6 } }
          ]
        },
        {
          id: 'follow', outcomes: [
            { p: 0.4, eff: { hp: -8, mental: 6 } },
            { p: 0.6, eff: { hp: -10, water: -10, mental: -10 } }
          ]
        },
        {
          id: 'breathe', outcomes: [
            { p: 1, eff: { mental: 7 } }
          ]
        }
      ]
    },
    {
      id: 'footinjury', icon: '🦶', weight: 2,
      choices: [
        {
          id: 'firstaid', cond: (s) => s.items.indexOf('firstaid') >= 0, outcomes: [
            { p: 1, eff: { hp: 14, removeItem: 'firstaid', mental: 3 } }
          ]
        },
        {
          id: 'splint', outcomes: [
            { p: 1, eff: { hp: -5, mental: -3 } }
          ]
        },
        {
          id: 'walk', outcomes: [
            { p: 1, eff: { hp: -12, water: -4 } }
          ]
        }
      ]
    },
    {
      id: 'coconut', icon: '🥥', weight: 3, cond: (s) => s.island.key !== 'volcanic',
      choices: [
        {
          id: 'climb', outcomes: [
            { p: 0.6, eff: { hunger: 13, water: 10, mental: 3 } },
            { p: 0.4, eff: { hp: -10, hunger: 8, water: 6 } }
          ]
        },
        {
          id: 'fallen', outcomes: [
            { p: 1, eff: { hunger: 7, water: 5 } }
          ]
        },
        {
          id: 'bowl', cond: (s) => s.items.indexOf('knife') >= 0, outcomes: [
            { p: 1, eff: { hunger: 8, water: 4, mental: 4 } }
          ]
        }
      ]
    },
    {
      id: 'rainpool', icon: '🌧️', weight: 3, cond: (s) => s.water < 70,
      choices: [
        {
          id: 'drink', outcomes: [
            { p: 0.65, eff: { water: 26 } },
            { p: 0.35, eff: { water: 6, hp: -9 } }
          ]
        },
        {
          id: 'filter', outcomes: [
            { p: 1, eff: { water: 20, mental: -2 } }
          ]
        },
        {
          id: 'store', cond: (s) => s.items.indexOf('bottle') >= 0 || s.items.indexOf('bag') >= 0, outcomes: [
            { p: 1, eff: { water: 12, flags: { cache: true } } }
          ]
        }
      ]
    },
    {
      id: 'bees', icon: '🐝', weight: 2,
      choices: [
        {
          id: 'smoke', cond: (s) => s.fire, outcomes: [
            { p: 1, eff: { hunger: 13, mental: 8 } }
          ]
        },
        {
          id: 'hands', outcomes: [
            { p: 0.5, eff: { hunger: 10, hp: -8 } },
            { p: 0.5, eff: { hp: -14, mental: -6 } }
          ]
        },
        {
          id: 'avoid', outcomes: [
            { p: 1, eff: { mental: 1 } }
          ]
        }
      ]
    },
    {
      id: 'wilddog', icon: '🐕', weight: 2, cond: (s) => s.island.key !== 'coral',
      choices: [
        {
          id: 'fire', cond: (s) => s.fire, outcomes: [
            { p: 1, eff: { mental: 3, res: { wood: -1 } } }
          ]
        },
        {
          id: 'run', outcomes: [
            { p: 1, eff: { hp: -9, water: -8, mental: -5 } }
          ]
        },
        {
          id: 'spear', cond: (s) => s.flags.spear, outcomes: [
            { p: 0.6, eff: { hunger: 16, mental: -2, kill: true } },
            { p: 0.4, eff: { hp: -17, mental: -7 } }
          ]
        }
      ]
    },
    {
      id: 'messagebottle', icon: '🍾', weight: 2, once: true,
      choices: [
        {
          id: 'read', outcomes: [
            { p: 1, eff: { mental: 8, flags: { note: true } } }
          ]
        },
        {
          id: 'keep', outcomes: [
            { p: 1, eff: { item: 'bottle', mental: 3 } }
          ]
        },
        {
          id: 'return', outcomes: [
            { p: 1, eff: { mental: 5 } }
          ]
        }
      ]
    },
    {
      id: 'plane', icon: '✈️', weight: 2, cond: (s) => s.day >= 3,
      choices: [
        {
          id: 'smoke', cond: (s) => s.fire, outcomes: [
            {
              p: 1,
              roll: (s, h) => {
                const p = Math.min(0.75, 0.12 + s.signal * 0.12);
                if (h.chance(p)) return { key: 'seen', eff: { rescue: true } };
                return { key: 'missed', eff: { mental: -7, signal: 1 } };
              }
            }
          ]
        },
        {
          id: 'wave', outcomes: [
            { p: 0.1, eff: { rescue: true } },
            { p: 0.9, eff: { water: -4, mental: -8 } }
          ]
        },
        {
          id: 'watch', outcomes: [
            { p: 1, eff: { mental: -4 } }
          ]
        }
      ]
    },
    {
      id: 'squid', icon: '🦑', weight: 2, cond: (s) => s.island.key !== 'volcanic',
      choices: [
        {
          id: 'all', outcomes: [
            { p: 1, eff: { hunger: 16, mental: 4 } }
          ]
        },
        {
          id: 'few', outcomes: [
            { p: 1, eff: { hunger: 9, mental: 7 } }
          ]
        }
      ]
    },
    {
      id: 'moss', icon: '🌿', weight: 2,
      choices: [
        {
          id: 'use', outcomes: [
            { p: 1, eff: { hp: 8, flags: { herb: true } } }
          ]
        },
        {
          id: 'eat', outcomes: [
            { p: 0.6, eff: { hp: 12, hunger: 3 } },
            { p: 0.4, eff: { hp: -8, mental: -5 } }
          ]
        },
        {
          id: 'pass', outcomes: [
            { p: 1, eff: {} }
          ]
        }
      ]
    },
    {
      id: 'landslide', icon: '🪨', weight: 2, cond: (s) => s.island.key !== 'coral',
      choices: [
        {
          id: 'dodge', outcomes: [
            { p: 0.7, eff: { hp: -7 } },
            { p: 0.3, eff: { hp: -16, mental: -6 } }
          ]
        },
        {
          id: 'rock', outcomes: [
            { p: 1, eff: { hp: -4, res: { stone: 3 } } }
          ]
        },
        {
          id: 'dig', outcomes: [
            { p: 0.6, eff: { res: { stone: 4 }, hp: -5 } },
            { p: 0.4, eff: { hp: -13, mental: -5 } }
          ]
        }
      ]
    },
    {
      id: 'echo', icon: '🔔', weight: 2, cond: (s) => s.flags.cave,
      choices: [
        {
          id: 'shout', outcomes: [
            { p: 1, eff: { mental: 11 } }
          ]
        },
        {
          id: 'sing', outcomes: [
            { p: 1, eff: { mental: 14, water: -4 } }
          ]
        },
        {
          id: 'touch', outcomes: [
            { p: 0.6, eff: { mental: 5, flags: { crystal: true } } },
            { p: 0.4, eff: { hp: -9 } }
          ]
        }
      ]
    },
    {
      id: 'whale', icon: '🐋', weight: 1,
      choices: [
        {
          id: 'save', outcomes: [
            { p: 0.5, eff: { mental: 15, water: -6 } },
            { p: 0.5, eff: { hunger: 18, mental: -10 } }
          ]
        },
        {
          id: 'meat', outcomes: [
            { p: 1, eff: { hunger: 28, mental: -12 } }
          ]
        },
        {
          id: 'watch', outcomes: [
            { p: 1, eff: { mental: 4 } }
          ]
        }
      ]
    },
    {
      id: 'vines', icon: '🪢', weight: 2,
      choices: [
        {
          id: 'knife', cond: (s) => s.items.indexOf('knife') >= 0, outcomes: [
            { p: 1, eff: { res: { fiber: 3 }, mental: -2 } }
          ]
        },
        {
          id: 'pull', outcomes: [
            { p: 0.6, eff: { hp: -6, res: { fiber: 2 } } },
            { p: 0.4, eff: { hp: -11, mental: -4 } }
          ]
        },
        {
          id: 'rest', outcomes: [
            { p: 1, eff: { mental: -4, water: -3 } }
          ]
        }
      ]
    },
    {
      id: 'sunstroke', icon: '🥵', weight: 2, cond: (s) => s.water < 45,
      choices: [
        {
          id: 'drink', outcomes: [
            { p: 1, eff: { water: -14, hp: 9, mental: 2 } }
          ]
        },
        {
          id: 'shade', outcomes: [
            { p: 0.7, eff: { hp: 6, water: -6 } },
            { p: 0.3, eff: { hp: -10, water: -14 } }
          ]
        },
        {
          id: 'walk', outcomes: [
            { p: 1, eff: { hp: -13, water: -8, mental: -4 } }
          ]
        }
      ]
    },
    {
      id: 'oldcamp', icon: '⛺', weight: 2, once: true, cond: (s) => s.day >= 5,
      choices: [
        {
          id: 'search', outcomes: [
            {
              p: 1,
              roll: (s, h) => {
                const it = h.pick(h.items.filter((i) => s.items.indexOf(i.key) < 0));
                const base = { res: { fiber: 2, wood: 1 }, mental: -4 };
                if (it) return { key: 'item', params: { item: it.key }, eff: Object.assign(base, { item: it.key }) };
                return { key: 'bones', eff: Object.assign(base, { mental: -6 }) };
              }
            }
          ]
        },
        {
          id: 'bury', outcomes: [
            { p: 1, eff: { mental: 12 } }
          ]
        },
        {
          id: 'avoid', outcomes: [
            { p: 1, eff: { mental: -5, water: -2 } }
          ]
        }
      ]
    },
    {
      id: 'rat', icon: '🐀', weight: 2, cond: (s) => s.day >= 4,
      choices: [
        {
          id: 'chase', outcomes: [
            { p: 0.7, eff: { hunger: -1, mental: 1 } },
            { p: 0.3, eff: { hunger: -10, mental: -4 } }
          ]
        },
        {
          id: 'trap', outcomes: [
            { p: 0.6, eff: { hunger: 7, mental: -2 } },
            { p: 0.4, eff: { hunger: -3 } }
          ]
        },
        {
          id: 'sleep', outcomes: [
            { p: 1, eff: { hunger: -5, hp: 3 } }
          ]
        }
      ]
    },
    {
      id: 'dolphin', icon: '🐬', weight: 2, cond: (s) => s.day >= 3,
      choices: [
        {
          id: 'swim', outcomes: [
            { p: 0.75, eff: { mental: 16, water: -4 } },
            { p: 0.25, eff: { hp: -5, water: 5, mental: 4 } }
          ]
        },
        {
          id: 'watch', outcomes: [
            { p: 1, eff: { mental: 12 } }
          ]
        },
        {
          id: 'fish', cond: (s) => s.items.indexOf('fishingline') >= 0, outcomes: [
            { p: 1, eff: { hunger: 18, mental: 6 } }
          ]
        }
      ]
    },
    {
      id: 'rainbarrel', icon: '🛢️', weight: 1, cond: (s) => s.flags.cache,
      choices: [
        {
          id: 'drink', outcomes: [
            { p: 1, eff: { water: 22, mental: 3 } }
          ]
        },
        {
          id: 'wash', outcomes: [
            { p: 1, eff: { water: 8, mental: 11 } }
          ]
        }
      ]
    }
  ];

  return { ISLANDS, ITEMS, RECIPES, EVENTS };
})();
