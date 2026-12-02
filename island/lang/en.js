/* Island Survival Simulator — English copy (en)
   Same shape as lang/ko.js. Change the engine once, both languages follow. */
window.IslandLangs = window.IslandLangs || {};
window.IslandLangs.en = {
  code: 'en',
  locale: 'en',
  url: 'https://bunsinkomo.github.io/minwon24-guide/island/en/',

  ui: {
    badgeProto: 'PROTOTYPE · SEED CHALLENGE',
    badgeFree: 'FREE · NO INSTALL',
    logo1: 'Island',
    logo2: 'Survival Simulator',
    lead1: 'You open your eyes. Sand, surf, and a bird you have never heard before.',
    lead2: 'One day, one action. What do you spend it on?',
    scIslandK: 'Island',
    scIslandV: 'Jungle · Volcanic · Coral Cay (random)',
    scItemsK: 'Inventory',
    scItemsV: 'You start with 2 items that washed ashore',
    scRunK: 'A run',
    scRunV: '5–10 min · 4 endings',
    start: 'Start drifting',
    startSeed: 'Start seed challenge',
    how: 'How to play',

    dailyTitle: "Today's Challenge",
    dailySub: 'Same island for everyone. Who lasts longest today?',
    dailyPlay: 'Play',
    dailyCodeLabel: "Today's seed",
    seedTitle: 'Seed Challenge',
    seedDesc: 'Got a seed code from a friend? Enter it and face the same island, the same items and the same event order.',
    seedPlaceholder: 'e.g. TIDE-4K2',
    seedPlay: 'Start this seed',
    seedInvalid: 'Seeds are 1–16 letters, numbers or hyphens. (e.g. TIDE-4K2)',
    seedActive: 'Seed received: {seed}',
    seedLink: 'Copy seed link',
    seedBadge: 'SEED {seed}',
    freeStart: 'Drift to a random island',

    continueLabel: '↩ Continue',
    continueNote: 'Starting fresh overwrites your saved run.',
    historyEmpty: 'No runs yet. Start your first drift.',
    historyTitle: 'Recent runs',
    best: 'Best {n} days',
    dayN: '{n}d',
    dexTitle: 'Ending collection',
    dexDone: 'Every ending found. The island remembers all of them.',
    guideSummary: 'Survival guide & the 4 endings',
    privacy: 'Privacy',
    footerNote: 'Free text game · no install · progress stays in this browser.',
    langKo: '한국어',
    langEn: 'EN',

    quit: 'Back to start',
    quitClose: 'Close',
    skipHint: 'Tap to skip',
    day: 'DAY',
    eventLine: '“{title}” · {label}',
    craftTitle: '🔨 Craft',
    craftSub: 'Building something costs you the rest of the day.',
    howTitle: '🧭 How to play',
    howSteps: [
      '<b>One action per day.</b> Explore the woods for material, find water and food, and build fire, shelter, a filter and a raft.',
      '<b>Health · Water · Hunger · Morale</b> — if any one hits zero, the run is over. Water and hunger drop every night, and below 25 they start eating your health.',
      '<b>A signal</b> needs fire. The more signal you build, the better the odds a ship appears at dawn.',
      '<b>The raft</b> takes three parts. With health and water at 45 or more, the crossing succeeds 80% of the time. Otherwise 40%.',
      '<b>Staying</b> is available from day 18, with a Lv.2 shelter and morale of 35 or more.',
      '<b>Continuing:</b> progress saves itself at the end of every day. Pick it up from the start screen.',
      '<b>Seed challenge:</b> add ?seed=CODE to the address to start on the same island as anyone else. Copy the seed link from the ending screen.',
      '<b>Inventory:</b> tap an item chip to see what it does.',
      'Every day ends with something. Choices run 2–3 deep, and outcomes are dice, not promises.'
    ],
    errUnexpected: 'Something went wrong. Reload and try again.',
    confirmNew: 'You have a saved run. Starting fresh will discard it.',
    craftEmpty: 'Nothing can be built right now.',
    craftMake: 'Build',
    craftLack: 'Not enough',
    needFire: 'Needs fire',
    needMental: 'Needs 35+ morale',
    costChip: '{name} {have}/{need}',

    cardHint: 'Press and hold the card to save it as a photo — that works inside KakaoTalk, Instagram and TikTok too.',
    btnPng: '🖼️ Save card image',
    btnCopy: '📋 Copy result text',
    btnShare: 'Share',
    btnAgain: 'Try another island',
    btnRetrySeed: '🔄 Retry this seed',
    btnSeedLink: '🔗 Copy seed link',
    endNote: 'Saved as a 1080×1350 PNG — ready for Instagram or Stories.',
    cellDays: 'Days survived',
    cellIsland: 'Island',
    cellEnding: 'Ending',
    cellRank: 'Rank',
    cellSeed: 'Seed',
    daysUnit: '{n} days',
    cardAlt: 'Island survival result card — survived {n} days',
    rankOf: 'Rank {rank}'
  },

  stats: { hp: 'Health', water: 'Water', hunger: 'Hunger', mental: 'Morale' },
  res: { wood: 'Wood', stone: 'Stone', fiber: 'Fiber' },

  items: {
    lighter: { name: 'Waterproof Lighter', desc: 'Lights even when soaked. Fire becomes a lot less fuss.' },
    knife: { name: 'Pocket Knife', desc: 'Faster gathering and crafting, and a little extra from every haul.' },
    firstaid: { name: 'First-Aid Kit', desc: 'Patches you up once when things go badly.' },
    phone: { name: 'Waterlogged Phone', desc: 'Dry it out and it might catch a faint signal.' },
    fishingline: { name: 'Fishing Line', desc: 'Steadier food from the shallows.' },
    bottle: { name: 'Empty Bottle', desc: 'Carries water, catches rain.' },
    flashlight: { name: 'Flashlight', desc: 'Nights feel a little less endless.' },
    bag: { name: 'Plastic Bag', desc: 'Collects rain, hauls water.' },
    rope: { name: 'Coil of Rope', desc: 'Knots get easier. The raft needs less material.' },
    lens: { name: 'Magnifying Glass', desc: 'Sunlight will do the lighting.' },
    chocolate: { name: 'Melted Chocolate', desc: 'A sugar rush. You start with a little more morale.' },
    tarp: { name: 'Tarp', desc: 'A shelter with less material, and rain caught for free. Helps when drawing water, too.' }
  },

  islands: {
    jungle: {
      name: 'Jungle Island',
      tag: 'green all the way down to the waterline',
      desc: 'Timber and vine in abundance — and a lot of teeth hidden in it.'
    },
    volcanic: {
      name: 'Volcanic Isle',
      tag: 'black rock and a carpet of ash',
      desc: 'Water is scarce and stone is everywhere. The ground stays warm after dark.'
    },
    coral: {
      name: 'Coral Cay',
      tag: 'white sand and a shallow reef',
      desc: 'No shade and a brutal sun, but the sea keeps offering food.'
    }
  },

  recipes: {
    fire: { name: 'Light a Fire', res: 'Fire', desc: 'Rub wood until it takes. The basis of signals and cooking.' },
    shelter1: { name: 'Build a Shelter', res: 'Shelter', desc: 'Keeps out the night chill and the rain.' },
    shelter2: { name: 'Reinforce Shelter', res: 'Shelter', desc: 'Add a roof and stay dry.' },
    shelter3: { name: 'Sturdy Hut', res: 'Shelter', desc: 'A house that shrugs off typhoons. Nights get kind.' },
    purifier: { name: 'Build a Water Filter', res: 'Filter', desc: 'Stone, charcoal and fiber. Drawing water stops being a gamble.' },
    spear: { name: 'Make a Spear', res: 'Spear', desc: 'For hunting, and for arguments you cannot walk away from.' },
    raft1: { name: 'Raft Frame', res: 'Raft 1/3', desc: 'Lash logs into a frame.' },
    raft2: { name: 'Raft Deck', res: 'Raft 2/3', desc: 'Lay a deck so it floats.' },
    raft3: { name: 'Raft Sail', res: 'Raft 3/3', desc: 'Raise a sail and the sea is open.' }
  },

  actions: {
    explore: { name: 'Explore', desc: 'Gather material, food and clues' },
    water: { name: 'Find Water', desc: 'Top up your water' },
    food: { name: 'Hunt & Forage', desc: 'Fill your stomach' },
    craft: { name: 'Craft', desc: 'Tools, shelter, raft' },
    rest: { name: 'Rest', desc: 'Recover health and morale' },
    signal: { name: 'Signal', desc: 'Light a fire and call for rescue' },
    raft: { name: 'Set Sail', desc: 'Take the raft out' },
    settle: { name: 'Stay', desc: 'Become the owner of this island' }
  },

  endings: {
    rescue: '🚢 Ship Sighted',
    raft: '🛶 Raft Escape',
    king: '👑 King of the Island',
    death: '💀 Dead'
  },
  endingNames: {
    rescue: 'Ship Sighted',
    raft: 'Raft Escape',
    king: 'King of the Island',
    death: 'Dead'
  },
  causes: { thirst: 'dehydration', starvation: 'starvation', exhaustion: 'exhaustion', despair: 'despair' },

  titles: {
    masterSignal: 'Master of Signals',
    radioReviver: 'The One Who Revived the Radio',
    rescued: 'The Rescued Castaway',
    raftsman: 'Raft Voyager',
    king: 'King of the Island',
    stubborn: 'The Stubborn Survivor',
    survivor: 'The One Who Endured',
    unlucky: 'The Unlucky Castaway'
  },

  achievements: {
    days10: '10 days survived',
    days20: '20 days survived',
    hut: 'Hut completed',
    shelter: 'Shelter Lv.{n}',
    purifier: 'Water filter built',
    signal: 'Signal 5/5',
    radio: 'Radio repaired',
    raft: 'Raft {n}/3',
    hunt: 'Successful hunt',
    spring: 'Hidden spring found',
    cave: 'Cave explored'
  },

  notes: {
    fire: 'Fire lit',
    shelterUp: 'Shelter Lv.{n}',
    shelterDown: 'Shelter collapsed',
    purifier: 'Water filter built',
    radio: 'Radio repaired',
    raft: 'Raft {n}/3',
    signal: 'Signal {n}/5',
    itemGain: 'Found: {item}',
    itemUsed: '{item} used',
    firstAid: 'You dug out the first-aid kit and patched yourself up. Health +28',
    night: 'Night passes. Water -{water} · Hunger -{hunger} · Morale -{mental}',
    nightThirst: 'Your throat is sandpaper. Health -9',
    nightHunger: 'Your stomach knots itself. Health -7',
    nightMind: 'You do not sleep. Health -5',
    nightDespair: 'You hoped the day would not end. Health -5'
  },

  badges: {
    fire: '🔥 Fire',
    shelter: '⛺ Shelter Lv.{n}',
    purifier: '⚗️ Filter',
    raft: '🪵 Raft {n}/3',
    signal: '📡 Signal {n}/5',
    radio: '📻 Radio'
  },

  logIntro: {
    resume1: 'Picking up a saved run. DAY {day}, {icon} {island}.',
    resume2: '{tag}. {desc}',
    resume3: 'In your pockets: {items}. Still breathing.',
    new1: 'You open your eyes. Sand between your teeth. Surf, and a bird you have never heard before.',
    new2: '{icon} {island} — {tag}. {desc}',
    new3: 'You check your pockets. {items}. That is the whole inventory.',
    new4: 'Will a ship come? Or do you build one yourself? First, stay alive.',
    empty: 'nothing at all'
  },

  flavors: {
    explore: [
      'You walked the edge of the treeline, slowly.',
      'Under a rock overhang you found things worth carrying.',
      'Dry branches kept snapping under your feet.',
      'You followed the shoreline and picked up whatever had washed in.',
      'You cut a path between the close-grown trees.',
      'From the ridge you checked the shape of the island again.'
    ],
    water: [
      'You caught water in a piece of rusted pot.',
      'You collected dew from the leaves, drop by drop.',
      'You scooped water out of a rock hollow, carefully.',
      'You walked the shore looking for a small pool.',
      'You carved a cup out of coconut shell.'
    ],
    food: [
      'You dug down into a hole in the sand.',
      'You beat the undergrowth with a stick.',
      'You felt around in the shallows with your hands.',
      'You cracked oysters and conches open.',
      'You went back to check the traps.'
    ],
    rest: [
      'You lay in the shelter and let your breath slow down.',
      'You sat by the fire and thawed your hands.',
      'You slept in the shade of a broad leaf.',
      'You counted the waves for a long time.'
    ],
    signal: [
      'You put wet wood on the fire and sent the smoke up high.',
      'You drew a huge mark on the coastal rocks.',
      'You stood on the shore and waved both arms at the horizon.',
      'You tied cloth to a raft plank and raised a flag.'
    ]
  },

  lines: {
    exploreGain: 'Wood +{wood} · Stone +{stone} · Fiber +{fiber}',
    exploreFood: 'You found something to eat. Hunger +{n}',
    exploreHurt: 'You fell in the woods. Health -{n}',
    waterPurified: 'Filtered and drunk. Water +{n}',
    waterBad: 'The water had turned. The cramps would not stop. Water +{n}, Health -8',
    waterOk: 'You filled up. Water +{n}',
    foodGain: 'You brought back food. Hunger +{n}',
    foodHurt: 'You got hurt gathering. Health -{n}',
    rest: 'You lay down. Health +{hp}, Morale +{mental}',
    signalNoFire: 'Without fire, there is no smoke.',
    signalNoWood: 'There is no wood left to burn.',
    signalRadio: 'Radio and smoke together. Signal {n}/5',
    signalSmoke: 'The smoke went straight up. Signal {n}/5',
    signalMax: 'You are already sending everything you can. You watched the sky instead.',
    raftGo: 'You pushed the raft into the water. The waves broke around your feet.',
    raftWin: 'The sail caught the wind. The island slid away behind you.',
    raftFail: 'A wave broke the raft apart. You swam back. Health -24, Raft 2/3',
    settleGo: 'You looked at the horizon for a long time, then turned around and walked home.',
    craftStart: 'You gathered the material and started on the {name}.',
    craftFireOk: 'The fire caught. The night is a little less frightening now.',
    craftFireFail: 'You rubbed until your hands ached. No fire, just worn-out wood.',
    craftShelter1: 'Shelter raised. Lv.1',
    craftShelter2: 'Roof added. Shelter Lv.2',
    craftShelter3: 'A solid hut, finished. Shelter Lv.3',
    craftPurifier: 'Stone and charcoal, layer on layer. The water is safe now.',
    craftSpear: 'Spear made. Hunting just got easier.',
    craftRaft: 'Raft {n}/3 complete',
    craftRaftDone: 'The raft is finished. The sea is open.',
    craftLack: 'Not enough material: {list}',
    craftUnknown: 'No such thing to build.',
    craftNow: 'You cannot build that right now.',
    fireFirst: 'You need fire first.',
    pickRecipe: 'Pick something to build.',
    unknownAction: 'Unknown action.',
    raftIncomplete: 'The raft is not finished yet.',
    settleNotReady: 'You are not ready to stay on this island.',
    settleMind: 'Your head cannot carry that decision yet. Recover a little more.',
    dawnRescue: 'At dawn, a ship on the horizon turned toward the island.',
    maxDayKing: 'Somewhere along the way every path here became familiar. You decided to stay.'
  },

  summary: {
    rescue: '{island}, day {day}: the horizon finally answered.',
    raft: '{island}, day {day}: the raft held and the island fell behind.',
    king: "{island}, day {day}: you stopped waiting and became the island's owner.",
    death: '{island}, day {day}. In the end, {phrase}.',
    deathCause: {
      thirst: 'the water ran out first',
      starvation: 'hunger won',
      exhaustion: 'the body quit before the will did',
      despair: 'the silence got there first'
    }
  },

  epitaphs: {
    rescue: [
      'One line of smoke called one ship. You were still standing when it came.',
      'The sea found you first. That smoke is still up there somewhere.',
      'Five days of silence, and then the horizon answered.'
    ],
    raft: [
      'The sea was vast, but the raft was something you had built yourself.',
      'The island shrank behind you, and for the first time you could see ahead.',
      'One hammered nail at a time, and the ocean became crossable.'
    ],
    king: [
      'No rescue came. So you became the island instead.',
      'You stopped waiting and stayed. The island nodded, quietly.',
      'Home was never a place to return to. It was something you built.'
    ],
    thirst: [
      'You followed the sound of water and never got a drink.',
      'The sea was full. Your mouth was not.',
      'Dry tongue, salt air, and the waves right up to the end.'
    ],
    starvation: [
      'Boredom ended before the hunger did.',
      'You went looking for food and forgot about eating.',
      'The island gave you nothing to eat. Not even teeth.'
    ],
    exhaustion: [
      'Your body handed in its notice first.',
      'You wanted one more step. Your legs did not agree.',
      'You said you needed a rest far too late.'
    ],
    despair: [
      'The island said nothing at all, and the silence won.',
      'Your mind drifted off first. Your body stayed on the sand.',
      'Someone was calling your name. You turned around. Nobody there.'
    ]
  },

  card: {
    top: 'ISLAND SURVIVAL SIMULATOR',
    sub: 'One choice a day. That is the whole game.',
    daysUnit: 'DAYS SURVIVED',
    rank: 'RANK',
    items: 'DRIFTED ASHORE WITH',
    seed: 'SEED',
    footer: 'ISLAND SURVIVAL SIMULATOR · 3 islands · 38 events · 4 endings',
    url: 'bunsinkomo.github.io/minwon24-guide/island/en/',
    challenge: 'SAME SEED'
  },

  share: {
    header: '🏝️ Island Survival Simulator',
    line: '{icon} {island} · survived {day} days',
    rank: 'Rank: {rank}',
    ending: 'Ending: {ending}',
    epitaph: 'Epitaph: {epitaph}',
    seed: 'Seed: {seed}',
    challenge: 'Play the same island: {url}',
    items: 'Drifted ashore with: {items}',
    records: 'Records: {records}',
    play: 'Play: {url}'
  },

  toast: {
    cardSaved: 'Card image saved',
    copied: 'Result copied',
    copyFail: 'Could not copy. Press and hold to select the text.',
    linkCopied: 'Seed link copied',
    linkFail: 'Could not copy the link. Copy it from the address bar.',
    item: '{icon} {name} — {desc}',
    res: '{icon} {name} — crafting material'
  },

  guide: {
    summary: 'Survival guide & the 4 endings',
    intro: 'Island Survival Simulator is a text survival game where you get one action per day. Three islands, twelve items that wash ashore, nine things to build, thirty-eight events and four endings make every run a different one.',
    sections: [
      {
        h: 'One action a day',
        p: 'Explore, find water, hunt and forage, craft, rest, or signal. Pick one and the day is spent. A random event arrives 62% of the time afterwards, and even inside an event the choices split on a dice roll. The same option is not always the same result.'
      },
      {
        h: 'Four numbers',
        p: 'Health, water, hunger and morale all start at 100. Water and hunger fall every night; below 25 they start taking health with them. If any of the four reaches zero, the run ends. Low morale also brings hallucinations, fever and other visitors more often.'
      },
      {
        h: 'Every island plays differently',
        p: 'The jungle overflows with wood and fiber but has more things with teeth. The volcanic island is rich in stone and poor in water. The coral cay has no shade, so water drains fast, but food is easy. The island you land on decides your first strategy.'
      },
      {
        h: 'The order of building',
        p: 'Fire first. Fire is what lets you signal, build a filter, and persuade a beehive or a pack of dogs to reconsider. Then shelter: even Lv.1 cuts the nightly losses, and Lv.3 shrugs off a typhoon. A filter removes the risk of bad water entirely.'
      },
      {
        h: 'Signals and the raft',
        p: 'A signal costs fire and one wood, and stacks up to 5. From 2 signals onward there is a chance a ship appears at dawn every night, and repairing the radio raises those odds a lot. The raft needs frame, deck and sail. With health and water at 45 or more the crossing works 80% of the time, otherwise 40%.'
      }
    ],
    endingsTitle: 'The 4 endings',
    endings: [
      { icon: '🚢', name: 'Ship Sighted', cond: 'Build signals or repair the radio and meet a ship at dawn.' },
      { icon: '🛶', name: 'Raft Escape', cond: 'Finish all three raft parts and make the crossing.' },
      { icon: '👑', name: 'King of the Island', cond: "From day 18, with shelter Lv.2+ and morale 35+, choose 'Stay'." },
      { icon: '💀', name: 'Dead', cond: 'Dehydration, starvation, exhaustion or despair.' }
    ],
    rankTitle: 'Rank S–F',
    rankBody: 'Your rank weighs days survived, how you left the island, and what you built. A rescue around day 20 lands near A; passing day 40 or becoming king reaches S. S does not come often.',
    seedTitle: 'Seed challenge',
    seedBody: 'A seed code decides the island, your items and the order events arrive. Add ?seed=CODE to the address, or type it on the start screen, and you and a friend play the exact same run. The daily challenge uses a date-based seed, so everyone starts on the same island. Copy the seed link from the ending screen and send it on.',
    storageTitle: 'Saves and records',
    storageBody: 'Progress saves to this browser\x27s localStorage at the end of every day. Continue from the start screen; reaching an ending clears the save. Recent runs and the ending collection stay in the same browser too. Nothing is sent to a server.'
  },

  events: {
    squall: {
      title: 'Squall',
      text: 'The sky went black at dusk, and then the rain came down like gravel.',
      choices: {
        hide: { label: 'Take cover under a big tree', outcomes: [
          'Soaked to the bone, but in one piece. The tree took half the rain for you.',
          'A branch snapped like a gunshot and caught your shoulder. The ache stayed for hours.'
        ] },
        catch: { label: 'Catch as much rainwater as you can', outcomes: [
          'You spread leaves and let the water run in. It tasted of soil, but it would do.'
        ] },
        cower: { label: 'Curl up in a rock crevice', outcomes: [
          'The rock blocked the rain. The wet clothes made sure you shivered until dawn.'
        ] }
      }
    },
    typhoon: {
      title: 'Typhoon',
      text: 'A low roar rolled in from far away. Then the wind started shaking whole trees by the trunk.',
      choices: {
        hold: { label: 'Grab the shelter and hold on', outcomes: {
          strong: 'The solid roof held. Inside, it was almost eerily quiet.',
          weak: 'The thin branch roof tore away. You took the wind with your body.'
        } },
        sand: { label: 'Dig into the sand and lie flat', outcomes: [
          'The sea came over the dunes with the sand. Your mouth was salt and grit, your skin stinging all over.'
        ] },
        tie: { label: 'Lash down the raft parts first', outcomes: [
          'You wound the rope several times around. Not one piece flew off.',
          'A wave took the raft frame. You chased it and fell.'
        ] }
      }
    },
    driftbox: {
      title: 'Drift Crate',
      text: 'A wooden crate bobbed in on the surf. A shipping mark was barely visible on the side.',
      choices: {
        open: { label: 'Pry it open', outcomes: {
          item: 'Inside: {item}. Someone\'s luggage just became yours.',
          none: 'Nothing useful — just wet paper, packed tight.',
          res: 'You broke it apart and came away with decent timber and iron strapping.'
        } },
        smash: { label: 'Smash it for materials', outcomes: [
          'You flattened the crate and used it as wood.'
        ] },
        watch: { label: 'Leave it alone and watch', outcomes: [
          'The next wave took it back out to sea. You felt oddly robbed.'
        ] }
      }
    },
    boar: {
      title: 'Wild Boar',
      text: 'The undergrowth burst open and a boar the height of your waist stepped out, nostrils working.',
      choices: {
        tree: { label: 'Climb a tree', outcomes: [
          'You hauled yourself up, gracelessly. The boar paced beneath you for a long time.',
          'Your foot slipped. You landed hard, and a tusk raked your calf.'
        ] },
        fight: { label: 'Face it with spear or knife', outcomes: [
          'You held your breath, waited, and put the blade in its flank. Dinner, at last.',
          'The boar charged first. You rolled into the brush and barely got away.'
        ] },
        shout: { label: 'Shout and chase it off', outcomes: [
          'You yelled. The boar turned and ran.',
          'That was a challenge, not a deterrent. It chased you into a fall and your knee took the landing.'
        ] }
      }
    },
    crab: {
      title: 'Crabs',
      text: 'Dozens of crabs were crawling across the sandbar at low tide.',
      choices: {
        hand: { label: 'Grab them by hand', outcomes: [
          'A claw caught your finger, but you came up with three crabs.',
          'They dug into the sand and vanished. Your fingers just stung.'
        ] },
        dig: { label: 'Dig for their burrows', outcomes: [
          'You dug down a burrow and pulled out the fat ones.'
        ] },
        pass: { label: 'Let them pass', outcomes: [
          'You watched the procession for a while. Somehow it calmed you.'
        ] }
      }
    },
    fever: {
      title: 'Fever',
      text: 'Your teeth chattered all night. In the morning your body was hot as a stove.',
      choices: {
        firstaid: { label: 'Take out the first-aid kit', outcomes: [
          'You swallowed something for the fever and cleaned your cuts. By afternoon the sweat broke and the heat went with it.'
        ] },
        herb: { label: 'Find herbs and chew them', outcomes: [
          'The bitter leaf settled your stomach and eased the fever a little.',
          'Wrong leaf. Your stomach turned inside out and you were sick for an hour.'
        ] },
        endure: { label: 'Drink water and ride it out', outcomes: [
          'You forced down water and lay in the shade for an entire day.'
        ] }
      }
    },
    radio: {
      title: 'Broken Radio',
      text: 'You pulled a radio out of the wreckage of a boat. The antenna was bent, the casing cracked.',
      choices: {
        fix: { label: 'Take it apart and work all night', outcomes: {
          ok: 'Click— a human voice flickered through the static. You straightened the antenna and the signal came alive.',
          fail: 'The circuit board burned out. You were left with soot on your hands.'
        } },
        parts: { label: 'Strip it for parts', outcomes: [
          'You kept the antenna and the screws. Someday they will matter.'
        ] },
        leave: { label: 'Cover it and walk away', outcomes: [
          'You buried the radio in the dirt. Giving up on it made you lighter, somehow.'
        ] }
      }
    },
    meteor: {
      title: 'Meteor Shower',
      text: 'The clouds cleared and the stars began dropping one by one, slow and bright.',
      choices: {
        wish: { label: 'Make a wish', outcomes: [
          'You watched a star fall and made a wish. It was the first time you laughed on this island.'
        ] },
        stars: { label: 'Navigate by the constellations', outcomes: [
          'You found the north star and drew the island\'s bearings. Tomorrow felt a little less blind.'
        ] },
        sleep: { label: 'Turn in early', outcomes: [
          'The stars will be there tomorrow. You lay down and were gone in seconds.'
        ] }
      }
    },
    poisonberry: {
      title: 'Poison Berries',
      text: 'A bush was heavy with red berries. They smelled sweet. Something about them was not right.',
      choices: {
        taste: { label: 'Eat one', outcomes: [
          'Sweet and sharp. Your stomach was full and nothing happened.',
          'Your tongue went numb, then your stomach turned. You were sick and dizzy for hours.'
        ] },
        cut: { label: 'Cut one open and smell it', outcomes: [
          'A bitter smell rose from the inside. Poison, then. You washed your hands.',
          'Juice ran into a cut on your hand. It burned for a long time.'
        ] },
        pass: { label: 'Walk past', outcomes: [
          'Hunger complained, but you turned away. Survival means saying no.'
        ] }
      }
    },
    wreck: {
      title: 'Shipwreck',
      text: 'A wreck was caught on the rocks, creaking with the tide. The paint had peeled off long ago.',
      choices: {
        search: { label: 'Search the inside', outcomes: {
          trap: 'You pulled out usable material, then a falling beam caught your shoulder.',
          good: 'You salvaged good timber and an iron ring from the cabin.'
        } },
        pick: { label: 'Take only what has fallen outside', outcomes: [
          'You kept to the outside and picked up the scattered pieces. No heroics.'
        ] },
        watch: { label: 'Watch from a distance', outcomes: [
          'You watched the ship list and thought about whoever was here before you.'
        ] }
      }
    },
    shark: {
      title: 'A Fin in the Water',
      text: 'You waded knee-deep to fill a container. A black fin slid across the flat water.',
      choices: {
        retreat: { label: 'Back out slowly', outcomes: [
          'You held your breath and dragged your feet backwards. The fin moved away.'
        ] },
        spear: { label: 'Warn it off with the spear', outcomes: [
          'You stabbed the water. The shark rolled and vanished. Your hands would not stop shaking.',
          'The shark took the spear and pulled. You let go and ran.'
        ] },
        other: { label: 'Look for another pool', outcomes: [
          'You walked to the far side of the island. No water there either.'
        ] }
      }
    },
    snake: {
      title: 'Snake',
      text: 'You reached for what you took to be a branch. It raised its head, slowly.',
      choices: {
        retreat: { label: 'Step back quietly', outcomes: [
          'You stopped breathing and took one step back at a time. The snake went into the grass.'
        ] },
        press: { label: 'Pin its head', outcomes: [
          'You pinned it with a long stick. Dinner, for once.',
          'A fang caught the back of your hand. Your arm swelled and you burned with fever.'
        ] },
        stone: { label: 'Throw stones to drive it off', outcomes: [
          'A stone landed close and the snake coiled away.',
          'Startled, it reared. You backed up, tripped on a rock and went down.'
        ] }
      }
    },
    sunburn: {
      title: 'The Burning Sun',
      text: 'You walked too long on sand with no shade. Your shoulders felt like meat off the grill.',
      choices: {
        shade: { label: 'Find rock shade and lie down', outcomes: [
          'You hid in the shadow of a boulder and let the heat drain out of you.'
        ] },
        sea: { label: 'Get in the seawater', outcomes: [
          'You sat in the shallows and cooled off. Salt found every cut and made you hiss.'
        ] },
        leaves: { label: 'Cover yourself with leaves', outcomes: [
          'You wove broad leaves over your shoulders. The sun became survivable.',
          'Something living in the leaves bit your arm. It swelled up.'
        ] }
      }
    },
    nightcold: {
      title: 'Night Cold',
      text: 'The air turned to ice the moment the sun went down. Your teeth chattered without asking.',
      choices: {
        fire: { label: 'Build the fire up', outcomes: [
          'You fed it dry branches and the fire came back. Feeling returned to your fingertips.'
        ] },
        curl: { label: 'Curl up and endure', outcomes: [
          'Knees to your chest, leaves over your head. The sleep was shallow and short.'
        ] },
        run: { label: 'Run the beach to warm up', outcomes: [
          'You ran on the sand until your legs buzzed. Cold, but warmer than before.'
        ] }
      }
    },
    seagull: {
      title: 'Gull Nest',
      text: 'A nest of dry grass sat in a cliff cleft, two eggs inside.',
      choices: {
        eggs: { label: 'Take the eggs', outcomes: [
          'You carried them down against your chest. Raw, but solid.',
          'The flock went for your head. The eggs broke anyway.'
        ] },
        one: { label: 'Leave one, take one', outcomes: [
          'You took a single egg. The nest would still be there when the mother returned.'
        ] },
        watch: { label: 'Watch from a distance', outcomes: [
          'The mother came back and settled over the eggs. Your eyes stung for no reason.'
        ] }
      }
    },
    turtle: {
      title: 'Turtle',
      text: 'You turned at the sound of sand being scraped. A big turtle was digging with its front flippers.',
      choices: {
        flip: { label: 'Flip it over', outcomes: [
          'You got meat and shell, and your hands would not stop shaking.'
        ] },
        ride: { label: 'Sit on its back for a while', outcomes: [
          'You rested a hand on the shell and listened to the surf. You stayed a long time.'
        ] },
        release: { label: 'Let it go', outcomes: [
          'You let it finish digging. It laid its eggs and went back to the sea.'
        ] }
      }
    },
    cave: {
      title: 'Cave Mouth',
      text: 'Cold air came out of a rock cleft hidden by vines. It looked deep.',
      choices: {
        torch: { label: 'Go in with a torch', outcomes: [
          'The rock on the inner wall was solid. You carried out as much as you could.',
          'The floor gave way and you fell. You wandered in the dark for a long time.'
        ] },
        reach: { label: 'Reach into the dark', outcomes: [
          'Your fingers found cold stone. You pulled out a few pieces.',
          'Something brushed your hand and ran. Your heart dropped.'
        ] },
        entrance: { label: 'Check the entrance only', outcomes: [
          'You took the stones near the mouth and did not go further.'
        ] }
      }
    },
    spring: {
      title: 'Hidden Spring',
      text: 'Clear water was running out from under a rock. A small spring, with nothing upstream to foul it.',
      choices: {
        drink: { label: 'Drink until you burst', outcomes: [
          'Cold and sweet. Your throat had not felt like this in days.'
        ] },
        store: { label: 'Fill a bottle and a bag', outcomes: [
          'You buried the water in the shade. It would matter later.'
        ] },
        mark: { label: 'Mark the spot', outcomes: [
          'You stacked stones as a marker. You would find this place again.'
        ] }
      }
    },
    stormship: {
      title: 'Ship After the Storm',
      text: 'The silhouette of a ship rose on the horizon after the rain. Far off, and moving very slowly.',
      choices: {
        smoke: { label: 'Build the fire up and raise smoke', outcomes: {
          seen: 'The smoke went up in a long column. The ship began to turn.',
          missed: 'Smoke rose, but the ship kept its course. The wind took the rest.'
        } },
        shout: { label: 'Run the shore shouting', outcomes: [
          'You screamed until your throat tore. Something on the ship seemed to flash.',
          'The waves swallowed the sound. The ship moved away.'
        ] },
        watch: { label: 'Watch, holding your breath', outcomes: [
          'It crossed the horizon very slowly. You watched for a long time.'
        ] }
      }
    },
    hallucination: {
      title: 'Hallucination',
      text: 'Someone seemed to call your name. You turned and a human shadow stood on the sand. You rubbed your eyes and it was gone.',
      choices: {
        water: { label: 'Throw water in your face', outcomes: [
          'The cold snapped you back. There was nothing on the sand.'
        ] },
        follow: { label: 'Follow the shadow', outcomes: [
          'You followed it into a rock, but strangely you felt calm.',
          'You wandered the trees and came back where you started. The sun was already low.'
        ] },
        breathe: { label: 'Close your eyes and count breaths', outcomes: [
          'In for four, out for six. The voice faded.'
        ] }
      }
    },
    footinjury: {
      title: 'Twisted Ankle',
      text: 'A rock caught your foot and your ankle folded. The swelling made walking a negotiation.',
      choices: {
        firstaid: { label: 'Wrap it with the first-aid kit', outcomes: [
          'You bandaged it and kept it raised. By afternoon it was a little better.'
        ] },
        splint: { label: 'Splint it with branches', outcomes: [
          'You bound it with a branch and vine. It hurt, but it held your weight.'
        ] },
        walk: { label: 'Just walk it off', outcomes: [
          'You dragged the foot through the day. By evening the ankle was twice the size.'
        ] }
      }
    },
    coconut: {
      title: 'Coconuts',
      text: 'A tall palm was loaded with coconuts. A few had already fallen to the sand.',
      choices: {
        climb: { label: 'Climb up and cut them down', outcomes: [
          'You climbed and dropped them. Meat and water, both.',
          'The husk slipped and you fell. Your back hurt, but you kept the coconuts.'
        ] },
        fallen: { label: 'Take only the fallen ones', outcomes: [
          'You picked up the ones rolling in the sand and cracked them open.'
        ] },
        bowl: { label: 'Make bowls from the shells', outcomes: [
          'You cut the hard shell into a cup and a spoon, then ate the inside.'
        ] }
      }
    },
    rainpool: {
      title: 'Rain Puddle',
      text: 'Rainwater sat in a hollow of rock, a few leaves floating on top.',
      choices: {
        drink: { label: 'Drink it as is', outcomes: [
          'Cleaner than expected. Your throat thanked you.',
          'Hours later your stomach twisted and you threw it all back up.'
        ] },
        filter: { label: 'Filter it through cloth', outcomes: [
          'You strained it through your shirt. It tasted of soil, but it stayed down.'
        ] },
        store: { label: 'Decant it into a container', outcomes: [
          'You filled a bottle and left it in the shade. A savings account.'
        ] }
      }
    },
    bees: {
      title: 'Beehive',
      text: 'Bees were going in and out of a hole in a rotten tree. Something sweet was inside.',
      choices: {
        smoke: { label: 'Smoke them out', outcomes: [
          'You burned wet leaves and sent the smoke in. The bees scattered, revealing a hive full of honey.'
        ] },
        hands: { label: 'Tear it open by hand', outcomes: [
          'You pulled the hive apart. A few stings, but the honey was worth it.',
          'The swarm came at your face. Your eyes swelled shut.'
        ] },
        avoid: { label: 'Keep well away', outcomes: [
          'You left the hive alone. Not being stung counts as a win.'
        ] }
      }
    },
    wilddog: {
      title: 'Wild Dogs',
      text: 'Two half-starved dogs watched you from the dry grass, teeth showing.',
      choices: {
        fire: { label: 'Show them the fire', outcomes: [
          'You waved the torch and they backed into the dark and were gone.'
        ] },
        run: { label: 'Shout and run', outcomes: [
          'You ran until your lungs burned. Your ankle got bitten, but you kept your life.'
        ] },
        spear: { label: 'Meet them with the spear', outcomes: [
          'You levelled it and they scattered. You killed one and made dinner.',
          'Both came at once. You got away with a bitten arm.'
        ] }
      }
    },
    messagebottle: {
      title: 'Message in a Bottle',
      text: 'A bottle washed in with paper rolled tight inside. The paper was old and handled.',
      choices: {
        read: { label: 'Unroll it carefully', outcomes: [
          '"Three days without water. Walk north and you will find fresh water." Your throat went dry reading it.'
        ] },
        keep: { label: 'Keep the bottle', outcomes: [
          'You washed the bottle and used it for water. The note went back inside, folded.'
        ] },
        return: { label: 'Send it back out', outcomes: [
          'You threw it back into the surf and hoped it reached someone.'
        ] }
      }
    },
    plane: {
      title: 'A Plane',
      text: 'An engine tore the sky open. A small plane was flying low toward the island.',
      choices: {
        smoke: { label: 'Throw wet leaves on the fire', outcomes: {
          seen: 'Thick smoke cut across the sky. The plane waggled its wings and turned.',
          missed: 'The smoke lay low in the wind. The plane went straight on.'
        } },
        wave: { label: 'Strip off and wave', outcomes: [
          'The cloth snapped in the wind. The plane changed course.',
          'You waved until your arms went numb. The plane became a dot and disappeared.'
        ] },
        watch: { label: 'Watch', outcomes: [
          'You watched the sky for a long time, and stood there after the sound was gone.'
        ] }
      }
    },
    squid: {
      title: 'Squid on the Beach',
      text: 'The night tide went out and left squid scattered on the sand, silver in the moonlight.',
      choices: {
        all: { label: 'Take them all', outcomes: [
          'You gathered them and grilled them over the fire. You had not been this full in a while.'
        ] },
        few: { label: 'Take a few, return the rest', outcomes: [
          'You kept three and pushed the rest back in. The sea went quiet again.'
        ] }
      }
    },
    moss: {
      title: 'Medicinal Moss',
      text: 'Only the north rocks carried moss this dark. It smelled like a pharmacy.',
      choices: {
        use: { label: 'Keep it for wounds', outcomes: [
          'You crushed the moss onto a cut. It stung, then the pain sank away.'
        ] },
        eat: { label: 'Try eating it', outcomes: [
          'Bitter, but your stomach settled. Your body felt a little lighter.',
          'Your stomach burned and the world tilted. You were asleep as soon as you lay down.'
        ] },
        pass: { label: 'Walk on', outcomes: [
          'You touched it once and moved on.'
        ] }
      }
    },
    landslide: {
      title: 'Rockfall',
      text: 'A low vibration ran under your feet, then stones began pouring down the slope above.',
      choices: {
        dodge: { label: 'Run sideways', outcomes: [
          'The stones went past behind you. Your knee got scraped, but you were whole.',
          'A stone caught your foot and you went down. The landing knocked the air out of you.'
        ] },
        rock: { label: 'Hide behind a big boulder', outcomes: [
          'You pressed against the rock. When the dust cleared, there was usable stone everywhere.'
        ] },
        dig: { label: 'Dig into the pile', outcomes: [
          'You pulled a solid block out of the dirt.',
          'A second slide buried your ankle. You got it out, barely.'
        ] }
      }
    },
    echo: {
      title: 'Cave Echo',
      text: 'The cave went deep, and your footsteps came back several times. Something answered, though nobody was there.',
      choices: {
        shout: { label: 'Shout as loud as you can', outcomes: [
          '"I\'m alive!" The echo came back again and again. You laughed.'
        ] },
        sing: { label: 'Sing', outcomes: [
          'You hummed for the first time in days. Your voice cracked, but something in your chest loosened.'
        ] },
        touch: { label: 'Feel along the wall in silence', outcomes: [
          'You found a glittering crystal in the rock. Useless, probably. Beautiful anyway.',
          'The wall came down and split the back of your hand.'
        ] }
      }
    },
    whale: {
      title: 'Stranded Whale',
      text: 'A small whale lay exhausted on the shore, breathing rough and slow.',
      choices: {
        save: { label: 'Throw water over it', outcomes: [
          'The tide came in and it twisted itself back out to sea.',
          'In the end it closed its eyes. You stood beside it for a long time.'
        ] },
        meat: { label: 'Take the meat', outcomes: [
          'You cut away the flesh. You were full, and your hands shook for an hour.'
        ] },
        watch: { label: 'Watch from a distance', outcomes: [
          'You sat with the sound of its breathing through the night. By morning it was gone.'
        ] }
      }
    },
    vines: {
      title: 'Vine Snare',
      text: 'A vine wrapped your ankle and brought your knee into the ground. It looked like a trap someone had set.',
      choices: {
        knife: { label: 'Cut it with the knife', outcomes: [
          'You cut yourself free. The vine was strong and worth keeping.'
        ] },
        pull: { label: 'Tear it off with your hands', outcomes: [
          'You pulled with everything. Your palms came off raw, but you were free.',
          'It tightened instead. You got out, and your ankle swelled.'
        ] },
        rest: { label: 'Sit and rest right there', outcomes: [
          'You sat bound for a while and got your breath. In the end it came loose.'
        ] }
      }
    },
    sunstroke: {
      title: 'Heatstroke',
      text: 'At noon the world went white at the edges. Your feet would not stay under you.',
      choices: {
        drink: { label: 'Drink all the water', outcomes: [
          'You drained what was left. After a while the world came back.'
        ] },
        shade: { label: 'Lie down in rock shade', outcomes: [
          'You lay there a long time. The evening wind woke your body up.',
          'You passed out and woke at sunset with your lips split.'
        ] },
        walk: { label: 'Keep walking', outcomes: [
          'You forced yourself on. Three steps later your knees folded.'
        ] }
      }
    },
    oldcamp: {
      title: 'Old Castaway Camp',
      text: 'Under the grass, stones had been stacked in a circle. Somebody camped here a long time ago.',
      choices: {
        search: { label: 'Look through it carefully', outcomes: {
          item: 'Under the stones: {item}. Whoever it was, they never got rescued.',
          bones: 'Under the stones were a rotted cloth and bones. Nothing else.'
        } },
        bury: { label: 'Stack more stones and cover it', outcomes: [
          'You added stone after stone. Somebody\'s last place looked a little more settled.'
        ] },
        avoid: { label: 'Walk away', outcomes: [
          'You turned your back on it. The thought stayed with you all day.'
        ] }
      }
    },
    rat: {
      title: 'A Rat After Your Food',
      text: 'Something rustled in your sleep. A rat was up on top of your food store.',
      choices: {
        chase: { label: 'Chase it off', outcomes: [
          'You threw a stone and it ran. The food was fine.',
          'The rat was faster. Half your food was gone.'
        ] },
        trap: { label: 'Set a trap', outcomes: [
          'In the morning there was a rat in the trap. It roasted well enough.',
          'The trap was empty. The rat was smarter.'
        ] },
        sleep: { label: 'Just go back to sleep', outcomes: [
          'You closed your eyes. In the morning the food was a little lighter.'
        ] }
      }
    },
    dolphin: {
      title: 'Pod of Dolphins',
      text: 'Dolphins were leaping just off the shore. The first sign of life this barren island had shown.',
      choices: {
        swim: { label: 'Swim out with them', outcomes: [
          'They circled you. You laughed out loud for the first time in days.',
          'Your foot slipped and you swallowed seawater. You crawled out coughing.'
        ] },
        watch: { label: 'Sit on the shore and watch', outcomes: [
          'You sat on the sand until the pod moved on.'
        ] },
        fish: { label: 'Follow them and fish', outcomes: [
          'You caught the fish the dolphins drove into the shallows.'
        ] }
      }
    },
    rainbarrel: {
      title: 'Rain Barrel',
      text: 'You opened the container you had buried. Rainwater had filled it to the brim.',
      choices: {
        drink: { label: 'Drink slowly', outcomes: [
          'The water in the shade was still cold. You rationed it like treasure.'
        ] },
        wash: { label: 'Wash yourself', outcomes: [
          'You washed your face and arms. No mirror, but it helped.'
        ] }
      }
    }
  }
};
