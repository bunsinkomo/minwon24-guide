/* 무인도 생존 시뮬레이터 — 게임 데이터 (섬·소지품·제작·이벤트) */
window.IslandData = (function () {
  'use strict';

  const ISLANDS = [
    {
      key: 'jungle', name: '열대 밀림섬', icon: '🌴',
      tag: '짙은 초록이 해안까지 덮인 섬',
      desc: '나무와 덩굴은 넘치지만, 그만큼 숨어 있는 이빨도 많다.',
      mods: { wood: 1.25, fiber: 1.3, stone: 0.6, water: 0.95, food: 1.2, danger: 1.15 }
    },
    {
      key: 'volcanic', name: '화산 바위섬', icon: '🌋',
      tag: '검은 바위와 재가 깔린 섬',
      desc: '물은 귀하고 돌은 흔하다. 밤이 되면 땅이 미지근하다.',
      mods: { wood: 0.6, fiber: 0.7, stone: 1.5, water: 0.75, food: 0.75, danger: 1.0 }
    },
    {
      key: 'coral', name: '산호초 모래섬', icon: '🏝️',
      tag: '눈부신 백사장과 얕은 산호초',
      desc: '그늘이 없어 볕이 가혹하지만, 바다는 먹을 것을 준다.',
      mods: { wood: 0.7, fiber: 0.8, stone: 1.1, water: 0.7, food: 1.35, danger: 0.9 }
    }
  ];

  const ITEMS = [
    { key: 'lighter', name: '방수 라이터', icon: '🔥', desc: '젖어도 불이 붙는다. 불씨 준비가 훨씬 수월하다.' },
    { key: 'knife', name: '맥가이버 칼', icon: '🔪', desc: '채집과 제작이 빨라진다. 자원을 조금 더 얻는다.' },
    { key: 'firstaid', name: '구급상자', icon: '🧰', desc: '큰 부상을 입으면 한 번 스스로를 치료한다.' },
    { key: 'phone', name: '젖은 스마트폰', icon: '📱', desc: '말리면 약한 전파라도 잡힐지 모른다.' },
    { key: 'fishingline', name: '낚싯줄', icon: '🎣', desc: '물가에서 식량을 더 안정적으로 얻는다.' },
    { key: 'bottle', name: '빈 생수병', icon: '🍶', desc: '물을 담아 오고, 빗물도 받는다.' },
    { key: 'flashlight', name: '손전등', icon: '🔦', desc: '밤이 조금 덜 무섭다.' },
    { key: 'bag', name: '비닐봉투', icon: '🛍️', desc: '빗물을 모으고 물을 옮긴다.' },
    { key: 'rope', name: '밧줄 한 뭉치', icon: '🪢', desc: '묶는 일이 쉬워진다. 뗏목 재료가 덜 든다.' },
    { key: 'lens', name: '돋보기', icon: '🔍', desc: '햇빛으로 불을 붙일 수 있다.' },
    { key: 'chocolate', name: '녹은 초콜릿', icon: '🍫', desc: '당이 오른다. 출발 직후 멘탈이 조금 높다.' },
    { key: 'tarp', name: '방수포', icon: '🟦', desc: '쉘터를 적은 재료로 짓고, 비를 모은다. 물을 구할 때도 조금 보탬이 된다.' }
  ];

  const RECIPES = [
    { id: 'fire', name: '불씨 피우기', icon: '🔥', res: '불씨', desc: '나무를 비벼 불을 만든다. 구조 신호와 요리의 기본.', cost: { wood: 2, stone: 1 }, show: (s) => !s.fire },
    { id: 'shelter1', name: '쉘터 짓기', icon: '⛺', res: '쉘터', desc: '밤의 냉기와 비바람을 막는다.', cost: { wood: 3, fiber: 3 }, show: (s) => s.shelter === 0 },
    { id: 'shelter2', name: '쉘터 보강', icon: '🏚️', res: '쉘터', desc: '지붕을 덧대 비를 막는다.', cost: { wood: 3, stone: 2, fiber: 2 }, show: (s) => s.shelter === 1 },
    { id: 'shelter3', name: '튼튼한 오두막', icon: '🏡', res: '쉘터', desc: '태풍도 버티는 집. 밤이 편안해진다.', cost: { wood: 4, stone: 3, fiber: 3 }, show: (s) => s.shelter === 2 },
    { id: 'purifier', name: '정수기 만들기', icon: '⚗️', res: '정수기', desc: '돌과 숯, 섬유로 물을 거른다. 물 구하기가 안전해진다.', cost: { stone: 3, fiber: 2, wood: 1 }, show: (s) => !s.purifier, needFire: true },
    { id: 'spear', name: '작살 만들기', icon: '🔱', res: '작살', desc: '사냥과 몸싸움에 쓸 수 있다.', cost: { wood: 2, stone: 1, fiber: 1 }, show: (s) => !s.flags.spear },
    { id: 'raft1', name: '뗏목 뼈대', icon: '🪵', res: '뗏목 1/3', desc: '통나무를 엮어 뼈대를 만든다.', cost: { wood: 4, fiber: 2 }, show: (s) => s.raft === 0 },
    { id: 'raft2', name: '뗏목 바닥', icon: '🪵', res: '뗏목 2/3', desc: '바닥을 깔아 물에 뜨게 한다.', cost: { wood: 3, fiber: 3, stone: 1 }, show: (s) => s.raft === 1 },
    { id: 'raft3', name: '뗏목 돛', icon: '⛵', res: '뗏목 3/3', desc: '돛을 달면 바다로 나갈 수 있다.', cost: { fiber: 4, wood: 2 }, show: (s) => s.raft === 2 }
  ];

  const FLAVORS = {
    explore: [
      '숲 가장자리를 따라 천천히 걸었다.',
      '바위 그늘을 뒤지자 쓸 만한 것들이 나왔다.',
      '발밑에서 마른 가지가 자꾸 부러졌다.',
      '해안선을 따라 걸으며 떨어진 것들을 주웠다.',
      '짙은 나무 사이로 길을 냈다.',
      '언덕에 올라 섬의 윤곽을 다시 확인했다.'
    ],
    water: [
      '녹슨 냄비 조각으로 물을 받아 왔다.',
      '잎에 맺힌 이슬을 하나씩 모았다.',
      '바위 틈에 고인 물을 조심스럽게 떠 왔다.',
      '해안 쪽 작은 웅덩이를 찾아 헤맸다.',
      '야자 껍질을 깎아 물그릇을 만들었다.'
    ],
    food: [
      '모래에 난 구멍을 파 내려갔다.',
      '나뭇가지로 수풀을 휘저었다.',
      '얕은 물에서 손으로 더듬었다.',
      '굴과 소라를 깨서 속을 꺼냈다.',
      '덫을 놓아 둔 곳을 확인하러 갔다.'
    ],
    rest: [
      '쉘터에 누워 숨을 골랐다.',
      '불가에 앉아 손을 녹였다.',
      '나뭇잎 그늘에서 눈을 붙였다.',
      '파도 소리만 세며 오래 앉아 있었다.'
    ],
    signal: [
      '젖은 나무를 불에 올려 연기를 높이 세웠다.',
      '해안의 바위에 커다란 표식을 그렸다.',
      '양팔을 크게 벌려 수평선을 향해 흔들었다.',
      '뗏목 조각에 천을 묶어 깃발을 세웠다.'
    ]
  };

  /* ── 이벤트 ───────────────────────────────────────────────
     { id, icon, title, weight, once, cond(s), text, choices:[{label, outcomes:[{p, text, eff}]}] }
     eff 는 객체 또는 함수(s, h). 동적 결과는 roll:(s,h)=>({text, eff}) 사용.
  --------------------------------------------------------- */
  const EVENTS = [
    {
      id: 'squall', icon: '⛈️', title: '스콜 폭우', weight: 3,
      text: '해 질 무렵 하늘이 검게 변하더니, 빗방울이 돌처럼 쏟아지기 시작했다.',
      choices: [
        {
          label: '큰 나무 아래로 몸을 피한다', outcomes: [
            { p: 0.65, text: '등줄기는 흠뻑 젖었지만 몸은 무사했다. 나무가 비를 반쯤 막아 줬다.', eff: { mental: -3 } },
            { p: 0.35, text: '벼락처럼 나뭇가지가 부러져 어깨를 때렸다. 통증이 오래 남았다.', eff: { hp: -13, mental: -4 } }
          ]
        },
        {
          label: '빗물을 최대한 받아 둔다', outcomes: [
            { p: 1, text: '잎을 깔고 물을 받았다. 흙내 나는 물이지만 버틸 만했다.', eff: (s) => ({ water: 16 + (s.items.includes('bottle') ? 8 : 0) + (s.items.includes('bag') ? 6 : 0), mental: -2 }) }
          ]
        },
        {
          label: '바위 틈에 웅크린다', outcomes: [
            { p: 1, text: '바위가 비를 막아 줬지만, 젖은 옷이 밤새 몸을 떨게 했다.', eff: { water: 6, hp: -3, mental: -6 } }
          ]
        }
      ]
    },
    {
      id: 'typhoon', icon: '🌪️', title: '태풍', weight: 2, cond: (s) => s.day >= 3,
      text: '멀리서부터 낮게 울리는 소리가 다가왔다. 바람이 나무를 통째로 흔들기 시작했다.',
      choices: [
        {
          label: '쉘터를 붙잡고 버틴다', outcomes: [
            { p: 1, text: (s) => s.shelter >= 2 ? '단단한 지붕이 버텨 냈다. 안쪽은 놀랄 만큼 조용했다.' : '얇은 가지 지붕이 뜯겨 나갔다. 몸으로 바람을 맞았다.', eff: (s) => s.shelter >= 2 ? { mental: -4 } : { hp: -16, mental: -8, shelter: 0 } }
          ]
        },
        {
          label: '모래를 파고 엎드린다', outcomes: [
            { p: 1, text: '모래와 함께 파도가 덮쳐 왔다. 입안이 짰고, 온몸이 얼얼했다.', eff: { hp: -10, mental: -7, water: -5 } }
          ]
        },
        {
          label: '뗏목 부품부터 단단히 묶는다', cond: (s) => s.raft > 0, outcomes: [
            { p: 0.75, text: '밧줄을 몇 겹 감아 매었다. 부품은 하나도 날아가지 않았다.', eff: { mental: -5, hp: -4 } },
            { p: 0.25, text: '파도가 뗏목 뼈대를 채 가 버렸다. 쫓아가다 넘어졌다.', eff: { raft: -1, hp: -8, mental: -10 } }
          ]
        }
      ]
    },
    {
      id: 'driftbox', icon: '📦', title: '표류 상자', weight: 3, once: true,
      text: '파도 위로 나무 상자가 떠밀려 왔다. 짐짝 표시가 희미하게 남아 있었다.',
      choices: [
        {
          label: '망치로 열어 본다', outcomes: [
            {
              p: 1, roll: (s, h) => {
                if (h.chance(0.45)) {
                  const it = h.pick(h.items.filter((i) => !s.items.includes(i.key)));
                  if (it) return { text: '안에서 ' + it.name + '이(가) 나왔다. 누군가의 짐이 내 짐이 되었다.', eff: { item: it.key, mental: 4 } };
                  return { text: '안에는 쓸 만한 물건이 없고 젖은 종이만 가득했다.', eff: { mental: -2 } };
                }
                const r = h.res(3, 2, 3);
                return { text: '상자를 부수자 쓸 만한 목재와 철심이 나왔다.', eff: { res: r } };
              }
            }
          ]
        },
        {
          label: '부숴서 재료만 챙긴다', outcomes: [
            { p: 1, text: '상자를 납작하게 부숴 나무로 썼다.', eff: { res: { wood: 4 }, mental: -1 } }
          ]
        },
        {
          label: '건드리지 않고 지켜본다', outcomes: [
            { p: 1, text: '상자는 다음 파도에 다시 바다로 돌아갔다. 왠지 아쉬웠다.', eff: { mental: -2 } }
          ]
        }
      ]
    },
    {
      id: 'boar', icon: '🐗', title: '야생 멧돼지', weight: 3, cond: (s) => s.island.key !== 'coral',
      text: '덤불이 우르르 흔들리더니, 어른 허리 높이의 멧돼지가 코를 벌름거리며 나왔다.',
      choices: [
        {
          label: '나무 위로 올라간다', outcomes: [
            { p: 0.7, text: '거칠게 몸을 끌어올렸다. 멧돼지는 발밑에서 한참을 서성였다.', eff: { mental: -4 } },
            { p: 0.3, text: '발이 미끄러져 떨어졌다. 멧돼지의 이빨이 종아리를 스쳤다.', eff: { hp: -18, mental: -6 } }
          ]
        },
        {
          label: '작살이나 칼로 맞선다', cond: (s) => s.flags.spear || s.items.includes('knife'), outcomes: [
            { p: 0.6, text: '숨을 죽이고 기다렸다가 옆구리를 찔렀다. 저녁거리가 생겼다.', eff: { hunger: 20, mental: -3, kill: true } },
            { p: 0.4, text: '멧돼지가 먼저 들이받았다. 겨우 풀숲으로 굴러 피했다.', eff: { hp: -20, mental: -8 } }
          ]
        },
        {
          label: '소리를 지르며 쫓는다', outcomes: [
            { p: 0.5, text: '크게 고함을 지르자 멧돼지가 몸을 돌려 달아났다.', eff: { mental: 3 } },
            { p: 0.5, text: '오히려 도발이 되었다. 쫓기다 넘어져 무릎을 찍었다.', eff: { hp: -12, mental: -5 } }
          ]
        }
      ]
    },
    {
      id: 'crab', icon: '🦀', title: '게 떼', weight: 3,
      text: '썰물이 빠진 모래톱에 게들이 수십 마리 기어 다니고 있었다.',
      choices: [
        {
          label: '손으로 잡아 본다', outcomes: [
            { p: 0.7, text: '집게에 손가락이 집혔지만, 게 세 마리를 움켜쥐었다.', eff: { hunger: 14, hp: -4 } },
            { p: 0.3, text: '게들이 모래를 파고 순식간에 사라졌다. 손가락만 얼얼하다.', eff: { hunger: 3, hp: -3 } }
          ]
        },
        {
          label: '모래를 파서 굴을 찾는다', outcomes: [
            { p: 1, text: '게 굴을 파 내려가 통통한 것들을 꺼냈다.', eff: { hunger: 11, mental: -2 } }
          ]
        },
        {
          label: '지나가게 둔다', outcomes: [
            { p: 1, text: '게들의 행렬을 한참 구경했다. 이상하게 마음이 놓였다.', eff: { mental: 5 } }
          ]
        }
      ]
    },
    {
      id: 'fever', icon: '🤒', title: '열병', weight: 2, cond: (s) => s.hp < 65 || s.water < 40,
      text: '밤새 이가 부딪혔다. 아침에 일어나 보니 몸이 화로처럼 뜨거웠다.',
      choices: [
        {
          label: '구급상자를 꺼낸다', cond: (s) => s.items.includes('firstaid'), outcomes: [
            { p: 1, text: '해열제를 삼키고 상처를 소독했다. 오후에는 땀이 나며 열이 내렸다.', eff: { hp: 22, removeItem: 'firstaid', mental: 4 } }
          ]
        },
        {
          label: '약초를 찾아 씹는다', outcomes: [
            { p: 0.6, text: '쓴 잎을 씹자 속이 진정되고 열이 조금 가셨다.', eff: { hp: 10, mental: -2 } },
            { p: 0.4, text: '잘못 고른 잎이었다. 속이 뒤집혀 한참을 토했다.', eff: { hp: -12, water: -10 } }
          ]
        },
        {
          label: '물을 마시고 하루를 버틴다', outcomes: [
            { p: 1, text: '물을 억지로 마시고 그늘에 누워 하루를 통째로 보냈다.', eff: { water: -12, hp: -7, mental: -5 } }
          ]
        }
      ]
    },
    {
      id: 'radio', icon: '📻', title: '고장 난 무전기', weight: 2, once: true, cond: (s) => s.day >= 3,
      text: '부서진 배의 잔해 사이에서 무전기를 꺼냈다. 안테나는 휘었고 손잡이는 금이 가 있었다.',
      choices: [
        {
          label: '밤새 뜯어 고쳐 본다', outcomes: [
            {
              p: 0.45, roll: (s, h) => {
                const bonus = s.items.includes('knife') ? 0.15 : 0;
                if (h.chance(0.45 + bonus)) return { text: '지지직— 잡음 사이로 사람의 목소리가 스쳤다. 안테나를 세우자 신호가 살아났다.', eff: { radio: true, mental: 12 } };
                return { text: '회로가 타 버렸다. 손에 검댕만 묻었다.', eff: { hp: -4, mental: -8 } };
              }
            }
          ]
        },
        {
          label: '부숴서 부품을 챙긴다', outcomes: [
            { p: 1, text: '안테나와 나사를 챙겼다. 언젠가 쓸 데가 있을 것이다.', eff: { res: { wood: 1, stone: 2, fiber: 1 }, flag: { parts: true } } }
          ]
        },
        {
          label: '덮어 두고 자리를 뜬다', outcomes: [
            { p: 1, text: '무전기를 흙으로 덮었다. 기대를 접으니 오히려 마음이 가벼웠다.', eff: { mental: 3 } }
          ]
        }
      ]
    },
    {
      id: 'meteor', icon: '🌠', title: '야간 유성우', weight: 2,
      text: '구름이 걷힌 밤, 별이 하나둘씩 길게 떨어지기 시작했다.',
      choices: [
        {
          label: '소원을 빈다', outcomes: [
            { p: 1, text: '떨어지는 별을 보며 소원을 빌었다. 이 섬에서 처음으로 웃었다.', eff: { mental: 16 } }
          ]
        },
        {
          label: '별자리로 방향을 잡는다', outcomes: [
            { p: 1, text: '북쪽 별을 찾아 섬의 방위를 그렸다. 내일의 길이 조금 덜 막막해졌다.', eff: { mental: 9, flag: { star: true } } }
          ]
        },
        {
          label: '일찍 잠을 청한다', outcomes: [
            { p: 1, text: '별은 내일도 뜬다. 몸을 눕히자 금세 잠이 들었다.', eff: { hp: 9 } }
          ]
        }
      ]
    },
    {
      id: 'poisonberry', icon: '🍇', title: '독성 열매', weight: 3,
      text: '붉게 익은 열매가 덤불을 가득 채우고 있었다. 냄새는 달콤했지만, 뭔가 이상했다.',
      choices: [
        {
          label: '하나만 먹어 본다', outcomes: [
            { p: 0.5, text: '달고 신맛이 났다. 배가 불렀고, 아무 일도 일어나지 않았다.', eff: { hunger: 15, water: 5 } },
            { p: 0.5, text: '혀가 얼얼해지더니 속이 뒤집혔다. 토하면서 정신이 아득해졌다.', eff: { hp: -17, water: -12, mental: -5 } }
          ]
        },
        {
          label: '칼로 갈라 냄새를 맡아 본다', outcomes: [
            { p: 0.7, text: '안쪽에서 쓴 냄새가 올라왔다. 위험한 열매였다. 손을 씻었다.', eff: { mental: 2 } },
            { p: 0.3, text: '즙이 손의 상처에 닿았다. 화끈거림이 한참 이어졌다.', eff: { hp: -6 } }
          ]
        },
        {
          label: '지나친다', outcomes: [
            { p: 1, text: '배고픔이 아쉬웠지만 발길을 돌렸다. 살아남으려면 참아야 한다.', eff: { hunger: -2, mental: 1 } }
          ]
        }
      ]
    },
    {
      id: 'wreck', icon: '🚢', title: '난파선 잔해', weight: 2, once: true,
      text: '바위에 걸린 배의 잔해가 조수에 삐걱거리고 있었다. 오래된 배인 듯 페인트가 다 벗겨졌다.',
      choices: [
        {
          label: '안쪽까지 뒤져 본다', outcomes: [
            {
              p: 1, roll: (s, h) => {
                const r = { wood: 3 + h.rand(0, 2), stone: h.rand(0, 2) };
                if (h.chance(0.2)) return { text: '삐걱이는 배 안에서 쓸 만한 재료를 꺼냈지만, 무너지는 들보에 어깨를 맞았다.', eff: { res: r, hp: -11 } };
                return { text: '선실에서 쓸 만한 목재와 철제 고리를 건져 냈다.', eff: { res: r, mental: 4 } };
              }
            }
          ]
        },
        {
          label: '밖에 떨어진 것만 줍는다', outcomes: [
            { p: 1, text: '무리하지 않고 바깥에 흩어진 조각들만 챙겼다.', eff: { res: { wood: 2, fiber: 1 } } }
          ]
        },
        {
          label: '멀리서 지켜본다', outcomes: [
            { p: 1, text: '배가 기우는 걸 보며, 이 섬에 오기 전의 누군가를 생각했다.', eff: { mental: -3 } }
          ]
        }
      ]
    },
    {
      id: 'shark', icon: '🦈', title: '상어의 등지느러미', weight: 2,
      text: '무릎까지 들어가 물을 뜨는데, 잔잔한 수면 위로 검은 지느러미가 미끄러졌다.',
      choices: [
        {
          label: '천천히 물러난다', outcomes: [
            { p: 1, text: '숨을 죽이고 발을 끌며 물러났다. 지느러미는 멀어졌다.', eff: { water: -4, mental: -5 } }
          ]
        },
        {
          label: '작살로 겁을 준다', cond: (s) => s.flags.spear, outcomes: [
            { p: 0.5, text: '작살을 물에 내리찍자 상어가 몸을 뒤집고 사라졌다. 손이 떨렸다.', eff: { hunger: 16, mental: -4 } },
            { p: 0.5, text: '상어가 작살을 물고 끌었다. 간신히 놓고 달아났다.', eff: { hp: -10, mental: -8 } }
          ]
        },
        {
          label: '다른 웅덩이를 찾는다', outcomes: [
            { p: 1, text: '돌아서서 섬 반대편까지 걸었다. 물을 찾지 못했다.', eff: { water: -6, hp: -3 } }
          ]
        }
      ]
    },
    {
      id: 'snake', icon: '🐍', title: '뱀', weight: 3, cond: (s) => s.island.key !== 'coral',
      text: '나뭇가지인 줄 뻗은 손을 잡았는데, 그것이 천천히 고개를 들었다.',
      choices: [
        {
          label: '조용히 물러난다', outcomes: [
            { p: 1, text: '숨을 멈추고 한 걸음씩 뒤로 물렀다. 뱀은 풀숲으로 사라졌다.', eff: { mental: -4 } }
          ]
        },
        {
          label: '머리를 눌러 잡는다', outcomes: [
            { p: 0.55, text: '긴 막대기로 머리를 눌렀다. 저녁 고기가 생겼다.', eff: { hunger: 14, mental: -3 } },
            { p: 0.45, text: '송곳니가 손등을 스쳤다. 팔이 붓고 열이 올랐다.', eff: { hp: -16, mental: -8 } }
          ]
        },
        {
          label: '돌을 던져 쫓는다', outcomes: [
            { p: 0.6, text: '돌이 근처에 떨어지자 뱀이 몸을 말고 사라졌다.', eff: { mental: 1 } },
            { p: 0.4, text: '뱀이 놀라 몸을 세웠다. 뒤로 물러나다 돌에 걸려 넘어졌다.', eff: { hp: -7 } }
          ]
        }
      ]
    },
    {
      id: 'sunburn', icon: '☀️', title: '타는 볕', weight: 2, cond: (s) => s.island.key === 'coral',
      text: '그늘이 없는 백사장에서 오래 걸었다. 어깨가 익은 고기처럼 뜨거웠다.',
      choices: [
        {
          label: '바위 그늘을 찾아 눕는다', outcomes: [
            { p: 1, text: '바위 그림자에 몸을 숨겼다. 열이 조금씩 빠져나갔다.', eff: { water: -6, hp: 5 } }
          ]
        },
        {
          label: '바닷물에 몸을 담근다', outcomes: [
            { p: 1, text: '얕은 물에 앉아 열을 식혔다. 소금기가 상처에 스며들어 찔끔했다.', eff: { hp: -3, mental: 6 } }
          ]
        },
        {
          label: '잎으로 몸을 덮는다', outcomes: [
            { p: 0.7, text: '넓은 잎을 엮어 어깨를 덮었다. 볕이 조금은 견딜 만해졌다.', eff: { water: -4, mental: 4 } },
            { p: 0.3, text: '잎에 숨어 있던 벌레가 팔을 물었다. 부어올랐다.', eff: { hp: -7, mental: -3 } }
          ]
        }
      ]
    },
    {
      id: 'nightcold', icon: '🥶', title: '밤의 냉기', weight: 3,
      text: '해가 지자마자 공기가 얼음장으로 바뀌었다. 이가 저절로 부딪혔다.',
      choices: [
        {
          label: '불가를 더 크게 피운다', cond: (s) => s.fire, outcomes: [
            { p: 1, text: '마른 가지를 넣자 불이 살아났다. 손끝이 다시 감각을 되찾았다.', eff: { mental: 7, res: { wood: -1 } } }
          ]
        },
        {
          label: '몸을 웅크리고 버틴다', outcomes: [
            { p: 1, text: '무릎을 끌어안고 잎을 덮었다. 잠은 얕게, 오래 이어지지 않았다.', eff: { hp: -7, mental: -5 } }
          ]
        },
        {
          label: '해안을 뛰어 몸을 데운다', outcomes: [
            { p: 1, text: '모래 위를 뛰었다. 두 다리가 저려 왔지만 몸은 따뜻해졌다.', eff: { hp: -2, water: -5, mental: 4 } }
          ]
        }
      ]
    },
    {
      id: 'seagull', icon: '🥚', title: '갈매기 둥지', weight: 2,
      text: '절벽 틈에 마른 풀로 만든 둥지가 있고, 그 안에 알이 두 개 놓여 있었다.',
      choices: [
        {
          label: '알을 가져간다', outcomes: [
            { p: 0.7, text: '알을 품에 넣고 내려왔다. 날것이지만 든든했다.', eff: { hunger: 14 } },
            { p: 0.3, text: '어미 갈매기 떼가 머리를 쪼았다. 알은 결국 깨졌다.', eff: { hp: -9, hunger: 4, mental: -3 } }
          ]
        },
        {
          label: '하나만 두고 하나를 가져간다', outcomes: [
            { p: 1, text: '알 하나만 챙겼다. 어미가 돌아와도 둥지는 남아 있을 것이다.', eff: { hunger: 8, mental: 4 } }
          ]
        },
        {
          label: '멀리서 지켜본다', outcomes: [
            { p: 1, text: '어미가 돌아와 알을 품는 걸 봤다. 이상하게 코끝이 시큰했다.', eff: { mental: 6 } }
          ]
        }
      ]
    },
    {
      id: 'turtle', icon: '🐢', title: '거북이', weight: 2,
      text: '모래를 긁는 소리에 돌아보니, 큰 거북이 앞발로 구덩이를 파고 있었다.',
      choices: [
        {
          label: '뒤집어 잡는다', outcomes: [
            { p: 1, text: '거북을 뒤집었다. 고기와 등껍질을 얻었지만 손이 떨렸다.', eff: { hunger: 24, mental: -6, res: { stone: 0 } } }
          ]
        },
        {
          label: '등에 잠시 앉아 본다', outcomes: [
            { p: 1, text: '등껍질에 손을 얹고 파도 소리를 들었다. 오래 앉아 있었다.', eff: { mental: 12 } }
          ]
        },
        {
          label: '놓아준다', outcomes: [
            { p: 1, text: '구덩이를 파도록 내버려 두었다. 거북은 알을 낳고 바다로 돌아갔다.', eff: { mental: 8 } }
          ]
        }
      ]
    },
    {
      id: 'cave', icon: '🕳️', title: '동굴 입구', weight: 2, once: true,
      text: '덩굴에 가려진 바위 틈에서 찬 바람이 새어 나왔다. 안쪽은 깊어 보였다.',
      choices: [
        {
          label: '횃불을 들고 들어간다', cond: (s) => s.fire, outcomes: [
            { p: 0.6, text: '안쪽 벽에 붙은 돌이 단단했다. 쓸 만한 돌을 잔뜩 챙겼다.', eff: { res: { stone: 4 }, mental: 3, flag: { cave: true } } },
            { p: 0.4, text: '발밑이 무너져 굴러떨어졌다. 어둠 속에서 한참을 헤맸다.', eff: { hp: -14, mental: -9 } }
          ]
        },
        {
          label: '어둠 속으로 손을 뻗어 본다', outcomes: [
            { p: 0.55, text: '손끝에 차가운 돌이 잡혔다. 몇 개를 꺼내 왔다.', eff: { res: { stone: 2 }, mental: -2 } },
            { p: 0.45, text: '무언가가 손등을 스치고 달아났다. 심장이 내려앉았다.', eff: { hp: -6, mental: -8 } }
          ]
        },
        {
          label: '입구만 확인하고 나온다', outcomes: [
            { p: 1, text: '입구 근처의 돌만 챙겼다. 안으로는 들어가지 않았다.', eff: { res: { stone: 2 } } }
          ]
        }
      ]
    },
    {
      id: 'spring', icon: '💧', title: '숨은 샘', weight: 2, once: true,
      text: '바위 아래에서 맑은 물이 졸졸 흐르고 있었다. 오염될 데가 없는 작은 샘이다.',
      choices: [
        {
          label: '배가 터질 때까지 마신다', outcomes: [
            { p: 1, text: '차갑고 단물이었다. 오랜만에 목이 시원해졌다.', eff: { water: 38, mental: 6, flag: { spring: true } } }
          ]
        },
        {
          label: '병과 봉투에 담아 둔다', outcomes: [
            { p: 1, text: '물을 담아 그늘에 묻어 두었다. 나중에 큰 힘이 될 것이다.', eff: { water: 20, flag: { spring: true, cache: true } } }
          ]
        },
        {
          label: '샘 옆에 표시를 남긴다', outcomes: [
            { p: 1, text: '돌로 표시를 쌓아 두었다. 다시 찾아올 수 있을 것이다.', eff: { water: 12, mental: 6, flag: { spring: true } } }
          ]
        }
      ]
    },
    {
      id: 'stormship', icon: '🚢', title: '폭풍 뒤의 배', weight: 2, cond: (s) => s.day >= 4,
      text: '비 갠 수평선 위로 배의 실루엣이 떠올랐다. 멀고, 아주 느리게 움직였다.',
      choices: [
        {
          label: '불을 크게 피워 연기를 세운다', cond: (s) => s.fire, outcomes: [
            {
              p: 1, roll: (s, h) => {
                const p = Math.min(0.6, 0.18 + s.signal * 0.08);
                if (h.chance(p)) return { text: '연기가 하늘로 길게 뻗었다. 배가 방향을 돌리기 시작했다.', eff: { rescue: true } };
                return { text: '연기는 올랐지만 배는 그대로 지나갔다. 바람이 방향을 가져갔다.', eff: { mental: -8, signal: 1 } };
              }
            }
          ]
        },
        {
          label: '해안을 뛰며 소리친다', outcomes: [
            { p: 0.12, text: '목이 찢어지게 소리쳤다. 배에서 무언가 깜빡이는 듯했다.', eff: { rescue: true } },
            { p: 0.88, text: '소리는 파도에 묻혔다. 배는 멀어졌다.', eff: { hp: -4, water: -6, mental: -7 } }
          ]
        },
        {
          label: '숨죽여 지켜본다', outcomes: [
            { p: 1, text: '배는 아주 느리게 수평선을 넘어갔다. 한참을 바라보았다.', eff: { mental: -6 } }
          ]
        }
      ]
    },
    {
      id: 'hallucination', icon: '🌀', title: '환각', weight: 3, cond: (s) => s.mental < 40,
      text: '누군가 나를 부르는 것 같았다. 돌아보니 모래 위에 사람 그림자가 서 있었다. 눈을 비비자 사라졌다.',
      choices: [
        {
          label: '얼굴에 물을 끼얹는다', outcomes: [
            { p: 1, text: '찬물에 정신이 번쩍 들었다. 모래 위에는 아무것도 없었다.', eff: { mental: 9, water: -6 } }
          ]
        },
        {
          label: '그림자를 따라간다', outcomes: [
            { p: 0.4, text: '그림자를 따라가다 바위에 부딪혔다. 하지만 이상하게 마음이 편안했다.', eff: { hp: -8, mental: 6 } },
            { p: 0.6, text: '숲을 한참 헤매다 제자리로 돌아왔다. 해가 이미 기울어 있었다.', eff: { hp: -10, water: -10, mental: -10 } }
          ]
        },
        {
          label: '눈을 감고 숨을 센다', outcomes: [
            { p: 1, text: '넷을 세며 숨을 들이쉬고, 여섯을 세며 내쉬었다. 목소리가 잦아들었다.', eff: { mental: 7 } }
          ]
        }
      ]
    },
    {
      id: 'footinjury', icon: '🦶', title: '발목 부상', weight: 2,
      text: '돌부리에 걸려 발목이 꺾였다. 붓기 시작한 발목으로는 제대로 걸을 수가 없었다.',
      choices: [
        {
          label: '구급상자로 감는다', cond: (s) => s.items.includes('firstaid'), outcomes: [
            { p: 1, text: '붕대를 감고 발을 높여 쉬었다. 오후에는 조금 나아졌다.', eff: { hp: 14, removeItem: 'firstaid', mental: 3 } }
          ]
        },
        {
          label: '나뭇가지로 부목을 댄다', outcomes: [
            { p: 1, text: '가지와 덩굴로 발목을 고정했다. 아프지만 걸을 수는 있었다.', eff: { hp: -5, mental: -3 } }
          ]
        },
        {
          label: '그냥 걷는다', outcomes: [
            { p: 1, text: '아픈 발을 끌며 하루를 보냈다. 저녁에는 발목이 두 배로 부었다.', eff: { hp: -12, water: -4 } }
          ]
        }
      ]
    },
    {
      id: 'coconut', icon: '🥥', title: '야자 열매', weight: 3, cond: (s) => s.island.key !== 'volcanic',
      text: '키 큰 야자나무에 열매가 주렁주렁 매달려 있었다. 아래에는 떨어진 것도 몇 개 보였다.',
      choices: [
        {
          label: '나무에 올라가 딴다', outcomes: [
            { p: 0.6, text: '나무를 타고 올라가 열매를 떨어뜨렸다. 과육도 물도 든든했다.', eff: { hunger: 13, water: 10, mental: 3 } },
            { p: 0.4, text: '껍질이 미끄러워 떨어졌다. 등이 아팠지만 열매는 챙겼다.', eff: { hp: -10, hunger: 8, water: 6 } }
          ]
        },
        {
          label: '떨어진 것만 줍는다', outcomes: [
            { p: 1, text: '모래에 굴러다니는 열매를 주워 깨 먹었다.', eff: { hunger: 7, water: 5 } }
          ]
        },
        {
          label: '껍질로 그릇을 만든다', cond: (s) => s.items.includes('knife'), outcomes: [
            { p: 1, text: '단단한 껍질을 잘라 물그릇과 숟가락을 만들었다. 속은 먹었다.', eff: { hunger: 8, water: 4, mental: 4 } }
          ]
        }
      ]
    },
    {
      id: 'rainpool', icon: '🌧️', title: '빗물 웅덩이', weight: 3, cond: (s) => s.water < 70,
      text: '바위 움푹한 곳에 비 온 뒤 고인 물이 남아 있었다. 겉면에 나뭇잎이 떠 있었다.',
      choices: [
        {
          label: '그냥 마신다', outcomes: [
            { p: 0.65, text: '생각보다 깨끗했다. 목이 시원해졌다.', eff: { water: 26 } },
            { p: 0.35, text: '몇 시간 뒤 배가 뒤틀렸다. 물을 다 토해 냈다.', eff: { water: 6, hp: -9 } }
          ]
        },
        {
          label: '천으로 걸러 마신다', outcomes: [
            { p: 1, text: '옷자락으로 물을 걸러 마셨다. 흙내가 났지만 속은 편했다.', eff: { water: 20, mental: -2 } }
          ]
        },
        {
          label: '그릇에 옮겨 담아 둔다', cond: (s) => s.items.includes('bottle') || s.items.includes('bag'), outcomes: [
            { p: 1, text: '병에 물을 담아 그늘에 두었다. 나중을 위한 저축이다.', eff: { water: 12, flag: { cache: true } } }
          ]
        }
      ]
    },
    {
      id: 'bees', icon: '🐝', title: '벌집', weight: 2,
      text: '썩은 나무 구멍에서 벌들이 드나들었다. 안쪽에서 단 냄새가 났다.',
      choices: [
        {
          label: '연기로 쫓아낸다', cond: (s) => s.fire, outcomes: [
            { p: 1, text: '젖은 잎을 태워 연기를 보냈다. 벌들이 흩어지자 꿀이 가득한 벌집이 드러났다.', eff: { hunger: 13, mental: 8 } }
          ]
        },
        {
          label: '손으로 뜯는다', outcomes: [
            { p: 0.5, text: '벌집을 뜯어 냈다. 몇 군데 쏘였지만 꿀은 달았다.', eff: { hunger: 10, hp: -8 } },
            { p: 0.5, text: '벌떼가 얼굴로 몰려왔다. 눈이 부어 잘 보이지 않았다.', eff: { hp: -14, mental: -6 } }
          ]
        },
        {
          label: '멀리 피한다', outcomes: [
            { p: 1, text: '벌집을 두고 돌아섰다. 쏘이지 않은 것만으로 이득이다.', eff: { mental: 1 } }
          ]
        }
      ]
    },
    {
      id: 'wilddog', icon: '🐕', title: '들개', weight: 2, cond: (s) => s.island.key !== 'coral',
      text: '마른 풀 사이에서 뼈만 남은 들개 두 마리가 나를 보고 있었다. 이빨을 드러내고 있었다.',
      choices: [
        {
          label: '불을 보여준다', cond: (s) => s.fire, outcomes: [
            { p: 1, text: '횃불을 흔들자 들개들이 뒤로 물러나 어둠 속으로 사라졌다.', eff: { mental: 3, res: { wood: -1 } } }
          ]
        },
        {
          label: '소리치며 달아난다', outcomes: [
            { p: 1, text: '숨이 터질 때까지 달렸다. 발목을 물렸지만 목숨은 건졌다.', eff: { hp: -9, water: -8, mental: -5 } }
          ]
        },
        {
          label: '작살로 맞선다', cond: (s) => s.flags.spear, outcomes: [
            { p: 0.6, text: '작살을 겨누자 들개들이 흩어졌다. 한 마리를 잡아 저녁을 만들었다.', eff: { hunger: 16, mental: -2, kill: true } },
            { p: 0.4, text: '두 마리가 동시에 달려들었다. 팔을 물린 채 겨우 빠져나왔다.', eff: { hp: -17, mental: -7 } }
          ]
        }
      ]
    },
    {
      id: 'messagebottle', icon: '🍾', title: '유리병 편지', weight: 2, once: true,
      text: '파도가 밀어온 유리병 안에 종이가 말려 있었다. 손때가 오래된 종이였다.',
      choices: [
        {
          label: '조심히 펼쳐 읽는다', outcomes: [
            { p: 1, text: '"사흘째 물이 없다. 북쪽으로 걸으면 민물이 나온다." 읽는 동안 목이 말라 왔다.', eff: { mental: 8, flag: { note: true } } }
          ]
        },
        {
          label: '병을 챙겨 둔다', outcomes: [
            { p: 1, text: '병을 씻어 물통으로 썼다. 편지는 다시 접어 넣었다.', eff: { item: 'bottle', mental: 3 } }
          ]
        },
        {
          label: '바다로 돌려보낸다', outcomes: [
            { p: 1, text: '병을 다시 파도에 던졌다. 누군가에게 닿기를 바랐다.', eff: { mental: 5 } }
          ]
        }
      ]
    },
    {
      id: 'plane', icon: '✈️', title: '지나가는 비행기', weight: 2, cond: (s) => s.day >= 3,
      text: '엔진 소리가 하늘을 갈랐다. 작은 비행기가 섬 쪽으로 낮게 날고 있었다.',
      choices: [
        {
          label: '불에 젖은 잎을 올려 연기를 낸다', cond: (s) => s.fire, outcomes: [
            {
              p: 1, roll: (s, h) => {
                const p = Math.min(0.75, 0.12 + s.signal * 0.12);
                if (h.chance(p)) return { text: '짙은 연기가 하늘을 갈랐다. 비행기가 날개를 흔들며 선회했다.', eff: { rescue: true } };
                return { text: '연기가 바람에 낮게 깔렸다. 비행기는 그대로 지나갔다.', eff: { mental: -7, signal: 1 } };
              }
            }
          ]
        },
        {
          label: '옷을 벗어 크게 흔든다', outcomes: [
            { p: 0.1, text: '천 조각이 바람에 크게 펄럭였다. 비행기가 방향을 틀었다.', eff: { rescue: true } },
            { p: 0.9, text: '팔이 저릴 때까지 흔들었지만, 비행기는 점이 되어 사라졌다.', eff: { water: -4, mental: -8 } }
          ]
        },
        {
          label: '지켜본다', outcomes: [
            { p: 1, text: '하늘을 오래 바라보았다. 소리가 사라진 뒤에도 한참을 서 있었다.', eff: { mental: -4 } }
          ]
        }
      ]
    },
    {
      id: 'squid', icon: '🦑', title: '해변의 오징어', weight: 2, cond: (s) => s.island.key !== 'volcanic',
      text: '밤 조수가 빠지며 해변에 오징어가 여럿 남았다. 은빛 몸이 달빛을 받고 있었다.',
      choices: [
        {
          label: '다 챙긴다', outcomes: [
            { p: 1, text: '오징어를 주워 불에 구워 먹었다. 한참 만에 배가 불렀다.', eff: { hunger: 16, mental: 4 } }
          ]
        },
        {
          label: '몇 마리만 챙기고 나머지는 바다로', outcomes: [
            { p: 1, text: '세 마리만 남기고 나머지를 밀어 넣었다. 바다가 다시 조용해졌다.', eff: { hunger: 9, mental: 7 } }
          ]
        }
      ]
    },
    {
      id: 'moss', icon: '🌿', title: '약초 이끼', weight: 2,
      text: '북쪽 바위에만 유난히 짙은 이끼가 붙어 있었다. 냄새가 약재 같았다.',
      choices: [
        {
          label: '챙겨 두고 상처에 쓴다', outcomes: [
            { p: 1, text: '이끼를 으깨 상처에 붙였다. 화한 느낌 뒤로 통증이 가라앉았다.', eff: { hp: 8, flag: { herb: true } } }
          ]
        },
        {
          label: '먹어 본다', outcomes: [
            { p: 0.6, text: '쌉싸름했지만 속이 편해졌다. 몸이 조금 가벼워졌다.', eff: { hp: 12, hunger: 3 } },
            { p: 0.4, text: '속이 쓰리고 어지러웠다. 눕자마자 잠이 들었다.', eff: { hp: -8, mental: -5 } }
          ]
        },
        {
          label: '그냥 지나친다', outcomes: [
            { p: 1, text: '이끼를 한 번 만져 보고 자리를 떴다.', eff: {} }
          ]
        }
      ]
    },
    {
      id: 'landslide', icon: '🪨', title: '돌더미가 무너진다', weight: 2, cond: (s) => s.island.key !== 'coral',
      text: '발밑에서 낮은 진동이 느껴지더니, 위쪽 경사면의 돌들이 우르르 흘러내리기 시작했다.',
      choices: [
        {
          label: '옆으로 비켜 달린다', outcomes: [
            { p: 0.7, text: '돌이 등 뒤로 쏟아졌다. 무릎을 긁혔지만 몸은 무사했다.', eff: { hp: -7 } },
            { p: 0.3, text: '돌에 발을 걸려 넘어졌다. 어깨가 찧어 숨이 멎었다.', eff: { hp: -16, mental: -6 } }
          ]
        },
        {
          label: '큰 바위 뒤에 숨는다', outcomes: [
            { p: 1, text: '바위 그늘에 몸을 붙였다. 흙먼지가 지나간 뒤 쓸 만한 돌이 남았다.', eff: { hp: -4, res: { stone: 3 } } }
          ]
        },
        {
          label: '무너진 흙더미를 파 본다', outcomes: [
            { p: 0.6, text: '흙 속에서 단단한 돌덩이를 꺼냈다.', eff: { res: { stone: 4 }, hp: -5 } },
            { p: 0.4, text: '두 번째 흙더미가 발목을 덮쳤다. 겨우 빼냈다.', eff: { hp: -13, mental: -5 } }
          ]
        }
      ]
    },
    {
      id: 'echo', icon: '🔔', title: '동굴의 메아리', weight: 2, cond: (s) => s.flags.cave,
      text: '동굴 안쪽은 깊었고, 발소리가 몇 번씩 돌아왔다. 아무도 없는데 대답하는 것 같았다.',
      choices: [
        {
          label: '크게 소리쳐 본다', outcomes: [
            { p: 1, text: '"살아 있어!" 메아리가 여러 번 돌아왔다. 웃음이 났다.', eff: { mental: 11 } }
          ]
        },
        {
          label: '노래를 부른다', outcomes: [
            { p: 1, text: '한참 만에 노래를 흥얼거렸다. 목이 잠겼지만 마음은 풀렸다.', eff: { mental: 14, water: -4 } }
          ]
        },
        {
          label: '조용히 벽을 더듬는다', outcomes: [
            { p: 0.6, text: '벽에서 반짝이는 결정을 찾았다. 쓸모는 모르겠지만 예뻤다.', eff: { mental: 5, flag: { crystal: true } } },
            { p: 0.4, text: '벽이 무너져 내려 손등이 찢어졌다.', eff: { hp: -9 } }
          ]
        }
      ]
    },
    {
      id: 'whale', icon: '🐋', title: '좌초한 고래', weight: 1,
      text: '해안에 작은 고래가 탈진해 누워 있었다. 숨소리가 거칠고 느렸다.',
      choices: [
        {
          label: '물을 끼얹어 살려 본다', outcomes: [
            { p: 0.5, text: '한참 뒤 파도가 밀려오자 고래가 몸을 비틀어 바다로 돌아갔다.', eff: { mental: 15, water: -6 } },
            { p: 0.5, text: '고래는 결국 눈을 감았다. 그 곁에 오래 서 있었다.', eff: { hunger: 18, mental: -10 } }
          ]
        },
        {
          label: '고기를 얻는다', outcomes: [
            { p: 1, text: '칼로 살을 발라냈다. 배는 불렀지만 손이 한참 떨렸다.', eff: { hunger: 28, mental: -12 } }
          ]
        },
        {
          label: '멀리서 지켜본다', outcomes: [
            { p: 1, text: '고래의 숨소리를 들으며 밤을 보냈다. 아침에는 그 자리에 없었다.', eff: { mental: 4 } }
          ]
        }
      ]
    },
    {
      id: 'vines', icon: '🪢', title: '덩굴의 함정', weight: 2,
      text: '발목에 덩굴이 감기더니 무릎이 땅에 박혔다. 누군가 놓아 둔 덫 같은 모양이었다.',
      choices: [
        {
          label: '칼로 끊는다', cond: (s) => s.items.includes('knife'), outcomes: [
            { p: 1, text: '덩굴을 끊어 발을 뺐다. 끊긴 덩굴은 튼튼해서 쓸 만했다.', eff: { res: { fiber: 3 }, mental: -2 } }
          ]
        },
        {
          label: '몸으로 뜯어낸다', outcomes: [
            { p: 0.6, text: '온 힘을 다해 덩굴을 뜯었다. 손바닥이 벗겨졌지만 자유로워졌다.', eff: { hp: -6, res: { fiber: 2 } } },
            { p: 0.4, text: '덩굴이 더 조였다. 겨우 빠져나왔지만 발목이 부었다.', eff: { hp: -11, mental: -4 } }
          ]
        },
        {
          label: '그 자리에서 쉰다', outcomes: [
            { p: 1, text: '묶인 채로 잠시 앉아 숨을 골랐다. 결국 천천히 풀 수 있었다.', eff: { mental: -4, water: -3 } }
          ]
        }
      ]
    },
    {
      id: 'sunstroke', icon: '🥵', title: '열사병', weight: 2, cond: (s) => s.water < 45,
      text: '정오의 볕 아래에서 시야가 하얗게 바랬다. 발이 땅에 붙지 않았다.',
      choices: [
        {
          label: '물을 전부 마신다', outcomes: [
            { p: 1, text: '남은 물을 다 들이켰다. 조금 뒤 시야가 돌아왔다.', eff: { water: -14, hp: 9, mental: 2 } }
          ]
        },
        {
          label: '바위 그늘에 눕는다', outcomes: [
            { p: 0.7, text: '그늘에서 오래 누워 있었다. 저녁 바람에 몸이 깨어났다.', eff: { hp: 6, water: -6 } },
            { p: 0.3, text: '정신을 잃었다가 해 질 무렵에 깨어났다. 입술이 다 튿어졌다.', eff: { hp: -10, water: -14 } }
          ]
        },
        {
          label: '계속 걷는다', outcomes: [
            { p: 1, text: '악을 쓰고 걸었지만 몇 걸음 만에 무릎이 꺾였다.', eff: { hp: -13, water: -8, mental: -4 } }
          ]
        }
      ]
    },
    {
      id: 'oldcamp', icon: '⛺', title: '옛 조난자의 흔적', weight: 2, once: true, cond: (s) => s.day >= 5,
      text: '풀에 덮인 자리에 돌을 둥글게 쌓은 흔적이 있었다. 오래전 누군가의 캠프였다.',
      choices: [
        {
          label: '차분히 살펴본다', outcomes: [
            {
              p: 1, roll: (s, h) => {
                const it = h.pick(h.items.filter((i) => !s.items.includes(i.key)));
                const base = { res: { fiber: 2, wood: 1 }, mental: -4 };
                if (it) return { text: '돌무더기 아래에서 ' + it.name + '이(가) 나왔다. 주인은 끝내 구조되지 못한 것 같다.', eff: Object.assign(base, { item: it.key }) };
                return { text: '돌무더기 아래엔 썩은 천 조각과 뼈만 남아 있었다.', eff: Object.assign(base, { mental: -6 }) };
              }
            }
          ]
        },
        {
          label: '돌을 더 쌓아 묻어 준다', outcomes: [
            { p: 1, text: '돌을 하나씩 얹었다. 누군가의 마지막 자리가 조금 단정해졌다.', eff: { mental: 12 } }
          ]
        },
        {
          label: '자리를 피한다', outcomes: [
            { p: 1, text: '그 자리에 등을 돌렸다. 오래 그 생각이 머리에 남았다.', eff: { mental: -5, water: -2 } }
          ]
        }
      ]
    },
    {
      id: 'rat', icon: '🐀', title: '식량을 노리는 쥐', weight: 2, cond: (s) => s.day >= 4,
      text: '잠결에 바스락거리는 소리가 났다. 쌓아 둔 먹을 것 위로 쥐가 올라가 있었다.',
      choices: [
        {
          label: '쫓아낸다', outcomes: [
            { p: 0.7, text: '돌을 던져 쫓았다. 식량은 무사했다.', eff: { hunger: -1, mental: 1 } },
            { p: 0.3, text: '쥐가 더 빨랐다. 먹을 것의 절반을 잃었다.', eff: { hunger: -10, mental: -4 } }
          ]
        },
        {
          label: '덫을 놓는다', outcomes: [
            { p: 0.6, text: '아침에 덫에 걸린 쥐를 꺼냈다. 구워 먹을 만했다.', eff: { hunger: 7, mental: -2 } },
            { p: 0.4, text: '덫은 비어 있었다. 쥐는 더 영리했다.', eff: { hunger: -3 } }
          ]
        },
        {
          label: '그냥 잔다', outcomes: [
            { p: 1, text: '눈을 감았다. 아침에 보니 식량이 조금 줄어 있었다.', eff: { hunger: -5, hp: 3 } }
          ]
        }
      ]
    },
    {
      id: 'dolphin', icon: '🐬', title: '돌고래 떼', weight: 2, cond: (s) => s.day >= 3,
      text: '해안 가까이에서 돌고래들이 물 위로 튀어 올랐다. 척박한 섬에서 처음 보는 활기였다.',
      choices: [
        {
          label: '물속으로 들어가 함께 헤엄친다', outcomes: [
            { p: 0.75, text: '돌고래들이 내 주위를 맴돌았다. 오랜만에 웃음이 터졌다.', eff: { mental: 16, water: -4 } },
            { p: 0.25, text: '발이 미끄러져 물을 먹었다. 기침하며 기어 나왔다.', eff: { hp: -5, water: 5, mental: 4 } }
          ]
        },
        {
          label: '해안에 앉아 지켜본다', outcomes: [
            { p: 1, text: '돌고래 떼가 멀어질 때까지 모래 위에 앉아 있었다.', eff: { mental: 12 } }
          ]
        },
        {
          label: '돌고래를 따라 물고기를 잡는다', cond: (s) => s.items.includes('fishingline'), outcomes: [
            { p: 1, text: '돌고래가 몰아준 물고기를 낚싯줄로 건졌다.', eff: { hunger: 18, mental: 6 } }
          ]
        }
      ]
    },
    {
      id: 'rainbarrel', icon: '🛢️', title: '빗물이 고인 통', weight: 1, cond: (s) => s.flags.cache,
      text: '묻어 둔 그릇을 열어 보니 빗물이 넘치게 고여 있었다.',
      choices: [
        {
          label: '천천히 마신다', outcomes: [
            { p: 1, text: '그늘에 둔 물은 아직 차가웠다. 소중히 나눠 마셨다.', eff: { water: 22, mental: 3 } }
          ]
        },
        {
          label: '몸을 씻는다', outcomes: [
            { p: 1, text: '물로 얼굴과 팔을 씻었다. 거울은 없지만 기분이 나아졌다.', eff: { water: 8, mental: 11 } }
          ]
        }
      ]
    }
  ];

  return { ISLANDS, ITEMS, RECIPES, EVENTS, FLAVORS };
})();
