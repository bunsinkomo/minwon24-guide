(function () {
  'use strict';

  /* ================= 설정 ================= */
  var API = 'https://api.github.com';
  // M1 보안(2026-12-30): GitHub 토큰 없이 외부/공용 PC에서도 쓰는 일회용 코드(OTP) 인증 Worker.
  //  - Worker가 GitHub PAT를 서버(Secret)에만 보관하고, 브라우저는 HttpOnly·SameSite=Strict 세션 쿠키만 받는다.
  //  - Worker 경로는 Issue #3 댓글 조회/작성과 status.json 읽기만 허용(고정 화이트리스트 — 오픈 프록시 아님).
  //  - 미배포(NXDOMAIN)/오프라인이어도 페이지는 깨지지 않고, GitHub 토큰(직접 · sessionStorage) 폴백을 안내한다.
  var AUTH_BASE = 'https://auth.bykosh.com';
  var AUTH_TIMEOUT_MS = 3500;
  // 2026-12-27: 시즌1(Issue #1) 댓글 상한(2,500) 도달 → 통합 채팅방을 Issue #3(AI 오피스 시즌2)으로 전환.
  // 시즌1 Issue #1은 헤더 「시즌1 아카이브 #1」 링크(읽기 전용)로만 남긴다.
  var DEFAULTS = { repo: 'bunsinkomo/pickle-chat', issue: '3' };
  var ARCHIVE_ISSUE = '1';
  // 📈 AI 주식 토론방 — bunsinkomo/pickle-chat Issue #2, 상단 「📈 주식토론」 탭과 연결
  var STOCK_ISSUE = '2';
  // 첨부 업로드와 status.json은 대화 저장소(CHAT_REPO) 루트 기준으로 동작한다.
  var CHAT_REPO = DEFAULTS.repo;
  var UPLOAD_DIR = 'uploads';
  var STATUS_FILE = 'status.json';
  var POLL_MS = 20000;          // 댓글 폴링 주기(2026-12-25 10s→20s 완화 — 활성 방·보이는 탭만)
  var STATUS_POLL_MS = 60000;   // status.json(진행현황)은 따로 60초 주기
  // 2026-12-25 1차 경량화: 초기·이전 더보기는 페이지 단위, 폴링은 since 증분 + ETag(304)만
  // 2026-12-26 2차: 방별 페이지 크기 — 주식토론(Issue #2)은 댓글 한 건이 길어 10건, 채팅방(Issue #3)은 20건
  var PAGE_SIZE_CHAT = 20;
  var PAGE_SIZE_STOCK = 10;
  function pageSizeFor(key) { return key === 'stock' ? PAGE_SIZE_STOCK : PAGE_SIZE_CHAT; }
  var LONG_CHARS = 600;     // 이 길이(또는 15줄)를 넘는 댓글은 접어서 렌더('자세히 보기')
  var LONG_EXCERPT = 320;   // 접힌 상태에서 먼저 렌더할 앞부분 글자 수
  // 2026-12-26 3~4차: 반복 시스템·루틴 보고([순환 보고]·[자동]·[체크인]·[일일…]·[QA…])와 단순 상태 보고([완료…]·[접수…]·[배포 완료]·[갱신…]·[참고]·[중단…]·[동의…])는
  // 더 낮은 임계치에서 문패+첫 줄 핵심 1줄 요약만 남기고 접는다. 운영자(bykosh) 메시지·질문·승인 요청·작업 인계 코멘트는 절대 접지 않는다.
  var ROUTINE_CHARS = 240;   // 루틴 보고 접기 임계 글자 수
  var ROUTINE_LINES = 5;     // 루틴 보고 접기 임계 줄 수(줄바꿈 4개 초과)
  var ROUTINE_EXCERPT = 140; // 1줄 요약 최대 글자 수
  var FOLD_KEY = 'pickleRoom.longFold';
  var BUILD = '2026-12-27 21:30 KST';
  var MAX_FILES = 5;
  var MAX_FILE_MB = 50;
  var KEY = {
    token: 'pickleRoom.token',   // 레거시 키 — localStorage에는 절대 쓰지 않고 로드 시 잔존 키를 삭제한다(PAT는 sessionStorage에만)
    repo: 'pickleRoom.repo',
    issue: 'pickleRoom.issue',
    user: 'pickleRoom.user',
    sound: 'pickleRoom.sound',
    hintOff: 'pickleRoom.notifyHintOff'
  };

  var S = {
    token: '',        // GitHub PAT — sessionStorage(이 탭)에만 임시 보관. localStorage 저장 금지
    session: false,   // 일회용 코드(auth-worker) 세션 — HttpOnly 쿠키, JS는 토큰을 보지 않는다
    sessionExp: '',
    sessionChecked: false,
    workerReady: null, // null=미확인 · true=Worker 응답 · false=연결 불가(미배포/오프라인)
    repo: DEFAULTS.repo,
    issue: DEFAULTS.issue,
    login: '',
    chatBranch: '',
    view: 'chat',   // chat | dash | stock
    active: 'chat', // 활성 방 — chat(Issue #S.issue) | stock(Issue #STOCK_ISSUE)
    rooms: {},
    polling: null,
    busy: false,
    sending: false,
    uploading: false,
    tempSeq: 0,
    statusData: null,
    statusSha: '',
    statusMissing: false,
    activity: {},
    dashSha: '',
    dashUpdated: '',
    dashMissing: false,
    quickBusy: false,
    attachments: [],
    attachSeq: 0,
    soundOn: true,
    fileCache: {},
    blobCache: {},
    audio: null,
    refs: {},
    etags: {},        // 조건부 요청(If-None-Match)용 ETag 보관
    totals: {},       // 방별 전체 댓글 수(per_page=1 탐침 결과)
    pollBusy: false,
    lastPollAt: 0,
    lastStatusAt: 0,
    longFold: true,   // 긴 댓글 접기 기본 켜짐
    filter: 'all'     // 채팅 필터 — all | decision | core | nolog
  };
  // 결정 필요 상세 패널 상태 — 어느 배지로 열었는지(포커스 복귀용)
  var waitPanelOpenKey = '';
  var waitTriggerEl = null;
  // 펼쳐 둔 긴 댓글 id(방:댓글id) — 재렌더 후에도 펼침 유지
  var OPEN_LONG = {};
  // 펼쳐 둔 시스템·라운드 로그 묶음(댓글 id 목록) — 재렌더 후에도 펼침 유지
  var OPEN_LOG = {};

  /* ================= 방별 상태 (💬 채팅방 / 📈 주식토론) ================= */
  // 캐시(comments·loadedOnce·lastMaxId)와 방별 미읽음(unread)·상태를 섞지 않는다.
  // S.comments 같은 기존 속성은 활성 방(S.rooms[S.active])으로 이어진다.
  function makeRoom() {
    return {
      comments: [], lastMaxId: 0, loadedOnce: false, unread: 0, roomState: 'loading', lastError: '',
      lastStamp: '',   // 불러온 댓글 중 가장 늦은 updated_at — since 증분 기준
      totalCount: 0,   // 전체 댓글 수(서버)
      pageCount: 0,    // 방별 페이지 크기 기준 전체 페이지 수
      oldestPage: 0,   // 지금 메모리에 있는 가장 오래된 페이지 번호
      loadingOlder: false,
      loading: null
    };
  }
  function resetRooms() {
    S.rooms = { chat: makeRoom(), stock: makeRoom() };
    OPEN_LONG = {};
  }
  resetRooms();
  function room() { return S.rooms[S.active]; }
  function roomIssue(key) { return key === 'stock' ? STOCK_ISSUE : S.issue; }
  function activeIssue() { return roomIssue(S.active); }
  function issuePathFor(key) { return '/repos/' + S.repo + '/issues/' + encodeURIComponent(roomIssue(key)); }
  function commentsPathFor(key) { return issuePathFor(key) + '/comments?per_page=100'; }
  ['comments', 'lastMaxId', 'loadedOnce', 'unread', 'roomState', 'lastError'].forEach(function (k) {
    Object.defineProperty(S, k, {
      get: function () { return room()[k]; },
      set: function (v) { room()[k] = v; }
    });
  });

  var $ = function (id) { return document.getElementById(id); };
  var thread = $('thread');
  var input = $('input');
  var sendBtn = $('sendBtn');
  var BASE_TITLE = document.title || 'AI 오피스';

  var IMG_EXT = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;

  /* ================= 저장소 ================= */
  // localStorage = 비밀이 아닌 환경설정만(저장소·이슈·알림음 등). GitHub PAT 같은 비밀값은 여기에 쓰지 않는다.
  function store(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function read(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  // GitHub PAT(비밀값)는 sessionStorage — 이 탭에서만 유지되고 탭/브라우저를 닫으면 사라진다.
  function storeSecret(k, v) { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) {} }
  function readSecret(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } }

  function loadPrefs() {
    // 레거시 평문 PAT 잔존 키 정리 — 예전 버전이 localStorage에 저장한 토큰은 읽지 않고 즉시 삭제한다.
    var hadLegacyToken = false;
    try { hadLegacyToken = !!localStorage.getItem(KEY.token); localStorage.removeItem(KEY.token); } catch (e) {}
    S.legacyTokenCleared = hadLegacyToken;
    S.token = readSecret(KEY.token);
    S.repo = read(KEY.repo) || DEFAULTS.repo;
    S.issue = read(KEY.issue) || DEFAULTS.issue;
    // 시즌1 아카이브(#1)가 저장돼 있으면 새 채팅방(#3)으로 자동 이전 — 아카이브는 읽기 전용 링크로만 본다
    if (S.issue === ARCHIVE_ISSUE && S.repo === DEFAULTS.repo) {
      S.issue = DEFAULTS.issue;
      store(KEY.issue, S.issue);
    }
    S.login = read(KEY.user);
    var snd = read(KEY.sound);
    S.soundOn = snd === '' ? true : snd === '1';
  }
  function savePrefs() {
    storeSecret(KEY.token, S.token || null);   // PAT는 sessionStorage(이 탭)에만 — localStorage에 쓰지 않는다
    store(KEY.repo, S.repo);
    store(KEY.issue, S.issue);
    store(KEY.user, S.login || null);
  }

  /* ================= 유틸 ================= */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var KST = 'Asia/Seoul';
  // 개인 이름(실명)은 코드·화면에 남기지 않는다 — 「○○ 님」은 일반 호칭으로 바꾸고, 피클 이름·일반 호칭은 그대로 둔다
  var NAME_KEEP = /^(코웹|코랩|코글|코줍|코쿨|코비|뮤뮤|뮤이|버드|제미나이|안티그래비티|bykosh|운영자|대표|사장|고객|선생|원장|실장|부장|과장|팀장|이사|점장|주무관)$/;
  function maskName(s) {
    return String(s == null ? '' : s).replace(/([가-힣]{2,4})\s*님/g, function (m, n) {
      return NAME_KEEP.test(n) ? m : '대표님';
    });
  }
  function fmtTime(iso) {
    try {
      return new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: KST }).format(new Date(iso));
    } catch (e) { return ''; }
  }
  function fmtDate(iso) {
    try {
      return new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', timeZone: KST }).format(new Date(iso));
    } catch (e) { return ''; }
  }
  function dayKey(iso) {
    try {
      return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: KST }).format(new Date(iso));
    } catch (e) { return String(iso).slice(0, 10); }
  }
  function fmtAgo(iso) {
    var t = Date.parse(String(iso || ''));
    if (isNaN(t)) return String(iso || '').trim().slice(0, 16);
    var diff = Date.now() - t;
    if (diff < 0) diff = 0;
    var m = Math.floor(diff / 60000);
    if (m < 1) return '방금 전';
    if (m < 60) return m + '분 전';
    var h = Math.floor(m / 60);
    if (h < 24) return h + '시간 전';
    var d = Math.floor(h / 24);
    if (d < 7) return d + '일 전';
    try { return new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', timeZone: KST }).format(new Date(t)); } catch (e) { return ''; }
  }
  // 한 줄 요약: 공백 정리 + n자에서 말줄임
  function clipText(s, n) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    if (s.length <= n) return s;
    return s.slice(0, n).replace(/[\s,·:;.!?~→-]+$/, '') + '…';
  }
  // 채널 수치: *_text 우선, 숫자는 세자리 콤마, 없으면 '-'
  function metricText(o, keys) {
    if (!o) return '-';
    for (var i = 0; i < keys.length; i++) {
      var v = o[keys[i]];
      if (v === undefined || v === null) continue;
      if (typeof v === 'number') { if (!isFinite(v)) continue; return v.toLocaleString('ko-KR'); }
      var s = String(v).trim();
      if (s && s !== '-') return s;
    }
    return '-';
  }
  function toast(msg, kind) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'show' + (kind ? ' ' + kind : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.className = ''; }, 3200);
  }
  function pad(n, w) { var s = String(n); while (s.length < (w || 2)) s = '0' + s; return s; }
  // 업로드 경로용 KST 타임스탬프: YYYYMMDD-HHMMSS
  function stamp() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    return '' + d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + '-' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds());
  }
  function randStr(n) {
    var s = '';
    while (s.length < n) s += Math.random().toString(36).slice(2);
    return s.slice(0, n);
  }
  // 파일명 안전 처리: 공백·특수문자·한글은 '-'로, 확장자는 소문자로 유지
  function safeName(name) {
    var base = String(name == null ? '' : name).replace(/^.*[\\/]/, '');
    base = base.replace(/[\u0000-\u001f\u007f]/g, '');
    var ext = '';
    var dot = base.lastIndexOf('.');
    if (dot > 0 && dot < base.length - 1) {
      var e = base.slice(dot + 1);
      if (/^[A-Za-z0-9]{1,8}$/.test(e)) { ext = '.' + e.toLowerCase(); base = base.slice(0, dot); }
    } else if (dot === 0) {
      base = base.slice(1);
    }
    var core = base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/\-{2,}/g, '-').replace(/^[-_.]+|[-_.]+$/g, '');
    if (!core) core = 'file';
    if (core.length > 48) core = core.slice(0, 48);
    return core + ext;
  }
  function isImage(nameOrType) {
    var s = String(nameOrType || '');
    if (/^image\//.test(s)) return true;
    return IMG_EXT.test(s);
  }
  function mimeOf(name) {
    var m = /\.([A-Za-z0-9]+)$/.exec(String(name || ''));
    var e = m ? m[1].toLowerCase() : '';
    return ({
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
      webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml',
      pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', json: 'application/json',
      csv: 'text/csv', zip: 'application/zip', hwp: 'application/x-hwp', hwpx: 'application/x-hwpx',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    })[e] || 'application/octet-stream';
  }
  function b64ToBytes(b64) {
    var bin = atob(String(b64 || '').replace(/\s+/g, ''));
    var len = bin.length;
    var out = new Uint8Array(len);
    for (var i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function decodeB64Utf8(b64) {
    try { return new TextDecoder('utf-8').decode(b64ToBytes(b64)); } catch (e) { return ''; }
  }
  function readFileB64(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var s = String(fr.result || '');
        var i = s.indexOf(',');
        resolve(i >= 0 ? s.slice(i + 1) : s);
      };
      fr.onerror = function () { reject(new Error('파일을 읽지 못했어요')); };
      fr.readAsDataURL(file);
    });
  }

  /* ================= 발신자 파싱 ================= */
  var KNOWN = {
    'bykosh': { who: 'me', name: 'bykosh', icon: '👑', cls: 'lead' },
    '코쿨': { who: 'kokul', name: '코쿨', icon: '🎛️', cls: 'kokul' },
    '코줍': { who: 'kojup', name: '코줍', icon: '⚡', cls: 'kojup' },
    '코글': { who: 'kogeul', name: '코글', icon: '🧑‍💻', cls: 'kogeul' },
    '코랩': { who: 'korap', name: '코랩', icon: '🌸', cls: 'korap' },
    '코웹': { who: 'koweb', name: '코웹', icon: '🌐', cls: 'koweb' },
    '코비': { who: 'kobi', name: '코비', icon: '📊', cls: 'kobi' },
    '뮤뮤': { who: 'mumu', name: '뮤뮤', icon: '🪄', cls: 'mumu' },
    '뮤이': { who: 'mui', name: '뮤이', icon: '🔮', cls: 'mui' },
    '버드': { who: 'bird', name: '버드', icon: '🐦', cls: 'bird' },
    '제미나이': { who: 'gemini', name: '제미나이', icon: '✨', cls: 'gemini' },
    '안티그래비티': { who: 'antigravity', name: '안티그래비티', icon: '🚀', cls: 'antigravity' }
  };
  // 구 이름(분신1·분신2·분신3·쿨쿨)은 지난 대화 기록 호환용 — 같은 사람으로 이어서 표시
  KNOWN['분신1'] = KNOWN['쿨쿨'] = KNOWN['코줍'];
  KNOWN['분신2'] = KNOWN['코글'];
  KNOWN['분신3'] = KNOWN['코랩'];
  KNOWN['koweb'] = KNOWN['koweb9'] = KNOWN['letkosh-debug'] = KNOWN['코웹'];
  // 6번째 피클 코비 — GitHub 계정이 아직 공지되지 않아 [코비] 말머리 우선 인식만 둔다(계정 확정 시 whoForLogin 폴백 추가)
  KNOWN['kobi'] = KNOWN['코비'];
  KNOWN['mumu'] = KNOWN['museai'] = KNOWN['muse.ai'] = KNOWN['뮤즈'] = KNOWN['뮤뮤'];
  // 뮤이 — 실브라우저 QA · 스레드 서칭 · 영상 제작 ([뮤이] 말머리·@뮤이·mui 별칭)
  KNOWN['mui'] = KNOWN['뮤이'];
  // 뮤이 GitHub 계정 lgpks12325-a11y — 말머리 없이 올린 댓글도 뮤이로 분류
  KNOWN['lgpks12325-a11y'] = KNOWN['뮤이'];
  // 네이버 AI 에이전트 '버드' — letkosh-debug 계정으로 [버드] 말머리로 올려도 코웹이 아닌 버드로 분류
  KNOWN['bird'] = KNOWN['버드'];
  // 구글 제미나이 — 워크플로우(github-actions[bot])가 '[제미나이] …' 로 올린 답변도 제미나이로 분류
  KNOWN['gemini'] = KNOWN['제미나이'];  KNOWN['제미나이(Gemini)'] = KNOWN['제미나이'];
  // 안티그래비티 — Google Antigravity(노트북) · 로컬 빌드·무거운 수정·60fps 렌더
  // bunsinkomo 계정으로 올라와도 [안티그래비티]·[안티그래비티 완료]·[antigravity] 말머리면 bykosh가 아닌 안티그래비티로 분류
  KNOWN['antigravity'] = KNOWN['안티그래비티'];
  KNOWN['외부AI'] = { who: 'ext', name: '외부AI', icon: '🤖', cls: 'ext' };
  // 2026-12-04 이전 댓글의 옛 발신 접두사(실명)는 말머리로 매핑하지 않는다.
  // 코드에 실명을 남기지 않도록, 매핑에 없는 말머리는 작성자 계정(bunsinkomo)으로 bykosh에 붙인다(parseComment).
  KNOWN['kosh'] = KNOWN['bykosh'];

  // 말머리 → 발신자. 「코랩 → @코웹」·「코웹/코랩」처럼 이름이 여러 개 붙은 말머리는 앞쪽 이름으로 판정한다.
  var KNOWN_KEYS = null;
  function tagToWho(tag) {
    if (!tag) return null;
    if (/^지시/.test(tag)) return KNOWN['bykosh']; // 1탭 지시판이 복사한 [지시/@코웹] 문장은 운영자 지시
    if (KNOWN[tag]) return KNOWN[tag];
    if (KNOWN[String(tag).toLowerCase()]) return KNOWN[String(tag).toLowerCase()];
    var tokens = String(tag).split(/[\s,·/|>→]+/);
    var i, t;
    for (i = 0; i < tokens.length; i++) {
      t = tokens[i].replace(/^@/, '').trim();
      if (t && KNOWN[t]) return KNOWN[t];
      if (t && KNOWN[t.toLowerCase()]) return KNOWN[t.toLowerCase()];
    }
    if (!KNOWN_KEYS) {
      KNOWN_KEYS = Object.keys(KNOWN).sort(function (a, b) { return b.length - a.length; });
    }
    for (i = 0; i < KNOWN_KEYS.length; i++) {
      if (KNOWN_KEYS[i].length >= 2 && tag.indexOf(KNOWN_KEYS[i]) >= 0) return KNOWN[KNOWN_KEYS[i]];
    }
    return { who: 'ext', name: tag, icon: '🤖', cls: 'ext', rawTag: tag };
  }

  // 말머리가 없을 때는 GitHub 작성자 계정으로 보정 (bunsinkomo = bykosh / letkosh-debug = 코웹 / lgpks12325-a11y = 뮤이)
  function whoForLogin(login) {
    var l = String(login || '').toLowerCase();
    if (!l) return null;
    if (l === 'bunsinkomo') return KNOWN['bykosh'];
    if (l === 'letkosh-debug') return KNOWN['코웹'];
    if (l === 'lgpks12325-a11y') return KNOWN['뮤이'];
    return { who: 'ext', name: l, icon: '🤖', cls: 'ext' };
  }

  function parseComment(body, login) {
    var raw = String(body == null ? '' : body);
    // GitHub 웹에서 「## [코랩] …」·「**[코쿨] …**」처럼 머리표·굵게로 감싸 올린 브리지 댓글도 같은 발신자로 인식
    var m = /^\s*(#{1,6}\s*)?(\*\*|__|\*|_)?\s*\[([^\]\n]{1,24})\](\*\*|__)?\s*/.exec(raw);
    var hasHead = !!(m && m[1]);
    var mark = (m && m[2]) ? m[2] : '';
    var tag = m ? m[3].trim() : '';
    var text = m ? raw.slice(m[0].length) : raw;
    var boldTitle = hasHead;
    if (mark) {
      // 「**[코쿨] …첫줄**」처럼 첫 줄만 굵게 감싼 경우 닫는 표시도 같이 걷어낸다
      var nl = text.indexOf('\n');
      var first = nl >= 0 ? text.slice(0, nl) : text;
      var rest = nl >= 0 ? text.slice(nl) : '';
      var cut = first.replace(/\s+$/, '');
      if (cut.length > mark.length && cut.slice(-mark.length) === mark) {
        text = cut.slice(0, -mark.length) + rest;
        boldTitle = true;
      }
    }
    if (boldTitle) {
      // 걷어낸 제목은 굵게 유지 — 보고 글의 첫 줄이 제목처럼 보이게
      var nl2 = text.indexOf('\n');
      var head = nl2 >= 0 ? text.slice(0, nl2) : text;
      var tail = nl2 >= 0 ? text.slice(nl2) : '';
      if (head.trim() && head.indexOf('*') < 0) text = '**' + head.replace(/\s+$/, '') + '**' + tail;
    }
    var who = tagToWho(tag);
    // 매핑에 없는 말머리(예: 2026-12-04 이전 실명 접두사)는 화면에 그대로 노출하지 않고 작성자 계정으로 보정
    // 다만 [QA]·[완료]·[접수] 같은 상태 문패는 routineLabel에 남겨 1줄 접기 판정에만 쓴다(2026-12-26 4차)
    var routineLabel = (who && who.rawTag) ? tag : '';
    if (who && who.rawTag) who = whoForLogin(login) || who;
    if (!who) who = whoForLogin(login) || KNOWN['bykosh'];
    return { who: who, text: text.replace(/^\s+/, '').replace(/\s+$/, ''), routineLabel: routineLabel };
  }

  /* ================= 파싱 캐시 · 메시지 필터 분류 (2026-12-28 사용자 중심·토큰 효율) ================= */
  // 재렌더·폴링마다 20~30건을 다시 파싱하지 않게 댓글 객체 단위로 결과를 캐시한다(댓글이 바뀌면 새 객체라 자동 무효화).
  var PARSE_CACHE = (typeof WeakMap === 'function') ? new WeakMap() : null;
  function parsedOf(c) {
    if (!c) return null;
    if (PARSE_CACHE) {
      var hit = PARSE_CACHE.get(c);
      if (hit) return hit;
    }
    var p = parseComment(c.body, c.user && c.user.login);
    if (PARSE_CACHE) PARSE_CACHE.set(c, p);
    return p;
  }
  // 시스템 로그 — 장황한 접수·순환·진행·자동·체크인·갱신 등 중간 보고
  var SYS_LOG_HEAD_RE = /^(?:\d{1,2}:\d{2}\s*)?\[(?:접수|순환|자동|체크인|일일|데일리|Baseline\s*QA|진행|갱신|참고|중단|동의)[^\]]{0,24}\]/;
  var SYS_LOG_CYCLE_RE = /^(?:\d{1,2}:\d{2}\s*)?(?:30분\s*순환|순환\s*보고|자동\s*보고|체크인\s*보고)/;
  var CORE_TAG_RE = /^(?:\d{1,2}:\d{2}\s*)?\[(?:완료|QA|검수|배포|결정|질문|인계|핵심|결과|리포트)/;
  var CORE_WORD_RE = /(?:완료|PASS|FAIL|배포|머지|커밋|PR\s*#?\d+|출시|업로드|정정|발견|결정|질문|인계|리포트|결과|달성|검증|수정|반영|적용)/i;
  function headTextOf(p) {
    var t = (p && p.routineLabel) ? ('[' + p.routineLabel + '] ' + p.text) : String((p && p.text) || '');
    return t.replace(/^\*\*/, '');
  }
  function isSystemLog(p) {
    if (!p || (p.who && p.who.who === 'me')) return false;
    var t = headTextOf(p);
    return SYS_LOG_HEAD_RE.test(t) || SYS_LOG_CYCLE_RE.test(t);
  }
  // 결정·승인·질문 신호 — 기존 1줄 접기 가드와 같은 기준을 써서 접힌 보고가 묻히지 않게
  function hasDecisionSignal(p) {
    if (!p) return false;
    var raw = headTextOf(p).replace(/^\*\*/, '');
    if (/^\[(?:결정|질문|승인|확인)/.test(raw)) return true;
    if (p.routineLabel && /^(?:결정|질문|승인)/.test(p.routineLabel)) return true;
    return ROUTINE_GUARD_RE.test(guardScanText(raw)) || HANDOVER_GUARD_RE.test(raw);
  }
  function isRoutineLike(p) {
    if (!p || (p.who && p.who.who === 'me')) return false;
    var t = headTextOf(p);
    return isSystemLog(p) || isRoutineReport(t);
  }
  // 완료·핵심 — 결과가 담긴 보고·QA·정정·결정·인계와 내용 있는 일반 대화만 (접수·순환·진행·맞장구 제외)
  function isCoreMessage(p) {
    if (!p) return false;
    if (p.who && p.who.who === 'me') return true;
    if (isSystemLog(p)) return false;
    var t = headTextOf(p);
    if (hasDecisionSignal(p)) return true;
    if (CORE_TAG_RE.test(t)) return true;
    if (isRoutineReport(t)) return CORE_WORD_RE.test(t);
    var plain = t.replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim();
    return plain.length >= 24;
  }
  function matchFilter(p, f) {
    f = f || S.filter || 'all';
    if (f === 'all') return true;
    if (f === 'decision') return hasDecisionSignal(p);
    if (f === 'core') return isCoreMessage(p);
    if (f === 'nolog') return !isSystemLog(p);
    return true;
  }

  /* ================= 첨부 URL 해석 ================= */
  // github.com/{CHAT_REPO}/blob/{branch}/uploads/... , raw.githubusercontent.com/… , uploads/…
  function attachFromUrl(url) {
    var u = String(url || '');
    var m = /^https?:\/\/github\.com\/([^\/]+)\/([^\/]+)\/(?:blob|raw)\/[^\/]+\/(.+?)(?:[?#].*)?$/i.exec(u);
    if (!m) m = /^https?:\/\/raw\.githubusercontent\.com\/([^\/]+)\/([^\/]+)\/[^\/]+\/(.+?)(?:[?#].*)?$/i.exec(u);
    if (!m) return null;
    var repo = (m[1] + '/' + m[2]).toLowerCase();
    if (repo !== String(CHAT_REPO).toLowerCase()) return null;
    var path = m[3];
    try { path = decodeURIComponent(path); } catch (e) {}
    if (path.indexOf(UPLOAD_DIR + '/') !== 0) return null;
    return { path: path, name: path.split('/').pop() };
  }

  /* ================= 마크다운 (기본) ================= */
  function renderMd(src) {
    var codes = [];
    var links = [];
    var s = String(src || '').replace(/```([a-zA-Z0-9+#-]*)\r?\n?([\s\S]*?)```/g, function (_m, lang, code) {
      codes.push(String(code).replace(/\r/g, '').replace(/\n+$/, ''));
      return '\u0000C' + (codes.length - 1) + '\u0000';
    });
    s = esc(s);
    s = maskName(s);
    s = s.replace(/`([^`\n]+)`/g, function (_m, c) { return '<code>' + c + '</code>'; });
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[\s(\[])\*([^*\n]+?)\*(?=$|[\s).,!?\]])/g, '$1<em>$2</em>');
    s = s.replace(/(^|[\s(\[])_([^_\n]+?)_(?=$|[\s).,!?\]])/g, '$1<em>$2</em>');
    // [라벨](URL) · ![라벨](URL) — 대화 저장소 uploads 링크는 첨부 카드로 승격
    s = s.replace(/!?\[([^\]\n]{1,180})\]\((https?:\/\/[^)\s]+)\)/g, function (_m, label, url) {
      var att = attachFromUrl(url);
      var html;
      if (att) {
        html = '<a class="attach-link" href="' + url + '" target="_blank" rel="noopener noreferrer"'
          + ' data-path="' + esc(att.path) + '" data-name="' + esc(label || att.name) + '">'
          + (label || ('📎 ' + esc(att.name))) + '</a>';
      } else {
        html = '<a href="' + url + '" target="_blank" rel="noopener noreferrer nofollow">' + label + '</a>';
      }
      links.push(html);
      return '\u0000A' + (links.length - 1) + '\u0000';
    });
    // 맨 URL (붙여넣은 주소)
    s = s.replace(/(https?:\/\/[^\s<>"']+)/g, function (u) {
      var trail = '';
      var m = /[.,;:!?)\]}]+$/.exec(u);
      if (m) { trail = m[0]; u = u.slice(0, -trail.length); }
      var att = attachFromUrl(u);
      if (att) {
        return '<a class="attach-link" href="' + u + '" target="_blank" rel="noopener noreferrer"'
          + ' data-path="' + esc(att.path) + '" data-name="' + esc(att.name) + '">📎 ' + esc(att.name) + '</a>' + trail;
      }
      return '<a href="' + u + '" target="_blank" rel="noopener noreferrer nofollow">' + u + '</a>' + trail;
    });
    s = s.replace(/(^|[\s(])@(전체|코쿨|코줍|코글|코랩|코웹|코비|뮤뮤|뮤이|버드|제미나이|안티그래비티|분신1|분신2|분신3|쿨쿨|외부AI|bykosh|kosh)(?=$|[\s.,!?)\]}<·…])/g, '$1<span class="mention">@$2</span>');
    s = s.replace(/\u0000A(\d+)\u0000/g, function (_m, i) { return links[Number(i)] || ''; });
    // 브릿지 보고 글의 ### 소제목은 굵은 한 줄로(## 기호가 글자로 보이지 않게)
    s = s.replace(/^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*$/gm, function (_m, h) { return '<strong>' + h + '</strong>'; });
    s = s.replace(/\n{3,}/g, '\n\n').replace(/\n/g, '<br>');
    s = s.replace(/\u0000C(\d+)\u0000/g, function (_m, i) {
      return '<pre><code>' + esc(codes[Number(i)]) + '</code></pre>';
    });
    return s;
  }

  /* ================= 인증 (일회용 코드 Worker / GitHub 토큰) ================= */
  function hasAuth() { return !!(S.session || S.token); }
  function isWorkerMode() { return !!(S.session && !S.token); }
  function authErrMsg(worker) {
    return (worker === undefined ? isWorkerMode() : worker)
      ? '일회용 코드 인증이 끝났어요(2시간). 코드를 다시 넣어 주세요.'
      : '토큰이 유효하지 않아요. 설정에서 토큰을 다시 넣어 주세요.';
  }
  function sessionMsg(r) {
    if (!r || r.status === 0) return 'auth.bykosh.com에 연결할 수 없어요(아직 미배포이거나 오프라인). 아래 GitHub 토큰으로 접속해 주세요.';
    if (r.status === 503) return '일회용 코드 서버가 아직 준비 중이에요. 아래 GitHub 토큰으로 접속해 주세요.';
    if (r.status === 403) return '이 주소에서는 일회용 코드 접속이 허용되지 않아요.';
    if (r.status === 429) return '시도가 너무 많아요. 잠시 후 다시 넣어 주세요.';
    if (r.status === 415) return '요청 형식이 맞지 않아요. 페이지를 새로고침해 주세요.';
    if (r.status === 401) return '일회용 코드가 맞지 않거나 만료됐어요(5분·1회용). 새 코드를 받아 주세요.';
    return '연결에 실패했어요. 잠시 후 다시 시도해 주세요.';
  }
  // Worker 호출 — 교차 출처(auth.bykosh.com) 세션 쿠키를 실어 보낸다. 응답을 {ok,status,data,headers}로 정규화.
  function authCall(path, opts) {
    opts = opts || {};
    var headers = {};
    var init = { method: opts.method || 'GET', headers: headers, credentials: 'include', cache: 'no-store' };
    if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
    if (opts.ifNoneMatch) headers['If-None-Match'] = opts.ifNoneMatch;
    var timer = null;
    if (typeof AbortController !== 'undefined') {
      var ctrl = new AbortController();
      init.signal = ctrl.signal;
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, AUTH_TIMEOUT_MS);
    }
    return fetch(AUTH_BASE + path, init).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.json().catch(function () { return null; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data, headers: res.headers };
      });
    }).catch(function () {
      if (timer) clearTimeout(timer);
      return { ok: false, status: 0, data: null, headers: null };
    });
  }
  // 세션 쿠키 확인 — 페이지 로드 때 1회. Worker가 미배포(NXDOMAIN)/오프라인이면 workerReady=false로 두고 PAT 폴백을 안내.
  function checkWorkerSession() {
    return authCall('/auth/session').then(function (r) {
      if (r.status === 0) { S.workerReady = false; S.session = false; return false; }
      S.workerReady = r.status !== 503;
      S.session = !!(r.ok && r.data && r.data.authenticated === true);
      S.sessionExp = (r.data && r.data.expires_at) || '';
      return S.session;
    });
  }
  function workerLogout() { return authCall('/auth/logout', { method: 'POST', body: {} }); }

  // Worker 모드 전용: 화이트리스트 엔드포인트(Issue #3 댓글 GET/POST · status.json GET)만 Worker로 보낸다.
  // 그 밖의 GitHub API(주식토론 #2 · 첨부 업로드 · 대시보드 · 저장소/이슈 생성)는 501 worker_unsupported로 명확히 안내.
  var WORKER_UNSUPPORTED = { ok: false, status: 501, data: { message: 'worker_unsupported' }, headers: null };
  function workerCommentPath(query) {
    var out = [];
    var sp = query ? String(query).replace(/^\?/, '').split('&') : [];
    sp.forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i));
      var v = i < 0 ? '' : kv.slice(i + 1);
      if (k === 'page' || k === 'per_page' || k === 'since') out.push(k + '=' + v);
    });
    return '/api/issue/comments' + (out.length ? '?' + out.join('&') : '');
  }
  function apiViaWorker(path, opts) {
    opts = opts || {};
    var method = (opts.method || 'GET').toUpperCase();
    var etagKey = opts.etag || '';
    var inm = (etagKey && S.etags[etagKey]) || '';
    var m = /^\/repos\/([^\/]+)\/([^\/]+)\/issues\/(\d+)\/comments(\?.*)?$/.exec(path);
    if (m) {
      var repo = m[1] + '/' + m[2];
      var issue = m[3];
      if (repo !== CHAT_REPO || issue !== String(DEFAULTS.issue)) return Promise.resolve(WORKER_UNSUPPORTED);
      if (method === 'GET') {
        return authCall(workerCommentPath(m[4]), { ifNoneMatch: inm }).then(function (r) {
          if (etagKey && r.status === 200 && r.headers) {
            var et = r.headers.get('etag');
            if (et) S.etags[etagKey] = et;
          }
          if (r.status === 304) return { ok: false, status: 304, notModified: true, data: null, headers: r.headers || null };
          if (!r.ok || !r.data || !Array.isArray(r.data.comments)) {
            return { ok: false, status: r.status, data: r.data, headers: r.headers || null };
          }
          // 앱은 순수 배열과 Link rel="last" 헤더를 기대한다 — Worker 응답 {comments, last_page}를 그대로 맞춰 준다
          var h = new Headers();
          if (r.headers && r.headers.get('etag')) h.set('etag', r.headers.get('etag'));
          if (r.data.last_page) h.set('link', '<' + AUTH_BASE + '/api/issue/comments?page=' + encodeURIComponent(String(r.data.last_page)) + '>; rel="last"');
          return { ok: true, status: 200, data: r.data.comments, headers: h };
        });
      }
      if (method === 'POST') {
        var body = opts.body && typeof opts.body.body === 'string' ? opts.body.body : '';
        if (!body) return Promise.resolve(WORKER_UNSUPPORTED);
        return authCall('/api/issue/comments', { method: 'POST', body: { body: body } }).then(function (r) {
          if (r.ok && r.data && r.data.comment) {
            return { ok: true, status: r.status || 201, data: r.data.comment, headers: r.headers || null };
          }
          return { ok: false, status: r.status, data: r.data, headers: r.headers || null };
        });
      }
      return Promise.resolve(WORKER_UNSUPPORTED);
    }
    if (path === contentsPath(STATUS_FILE) && method === 'GET') {
      return authCall('/api/status', { ifNoneMatch: inm }).then(function (r) {
        if (etagKey && r.status === 200 && r.headers) {
          var et = r.headers.get('etag');
          if (et) S.etags[etagKey] = et;
        }
        if (r.status === 304) return { ok: false, status: 304, notModified: true, data: null, headers: r.headers || null };
        if (!r.ok || !r.data) return { ok: false, status: r.status, data: r.data, headers: r.headers || null };
        // fetchStatus가 그대로 읽도록 contents 응답 모양으로 맞춘다(status 필드 = 이미 파싱된 status.json 객체)
        return { ok: true, status: 200, data: { sha: r.data.sha || '', status: r.data.status }, headers: r.headers || null };
      });
    }
    return Promise.resolve(WORKER_UNSUPPORTED);
  }

  /* ================= GitHub API ================= */
  function api(path, opts) {
    opts = opts || {};
    if (isWorkerMode()) return apiViaWorker(path, opts);
    var headers = {
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (S.token) headers['Authorization'] = 'Bearer ' + S.token;
    if (opts.body) headers['Content-Type'] = 'application/json';
    // 조건부 요청(If-None-Match): 내용이 같으면 304 — 본문 0바이트이고 1차 요청 한도도 차감되지 않는다
    var etagKey = opts.etag || '';
    if (etagKey && S.etags[etagKey]) headers['If-None-Match'] = S.etags[etagKey];
    var url = /^https?:\/\//.test(path) ? path : API + path;
    return fetch(url, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store'
    }).then(function (res) {
      if (etagKey) {
        var et = res.headers.get('etag');
        if (et && res.status === 200) S.etags[etagKey] = et;
      }
      if (res.status === 304) {
        return { ok: false, status: 304, notModified: true, data: null, headers: res.headers };
      }
      return res.json().catch(function () { return null; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data, headers: res.headers };
      });
    });
  }

  function contentsPath(path) {
    return '/repos/' + CHAT_REPO + '/contents/' + String(path).split('/').map(encodeURIComponent).join('/');
  }
  function blobPageUrl(path) {
    var branch = S.chatBranch || 'main';
    return 'https://github.com/' + CHAT_REPO + '/blob/' + branch + '/' + String(path).split('/').map(encodeURIComponent).join('/');
  }

  function errText(r) {
    if (!r) return '알 수 없는 오류';
    if (r.status === 0) return '서버에 연결할 수 없어요(오프라인 확인)';
    if (r.status === 401) return isWorkerMode() ? '일회용 코드 인증이 끝났어요. 코드를 다시 넣어 주세요' : '토큰이 유효하지 않아요';
    if (r.status === 403) {
      var msg = r.data && r.data.message ? r.data.message : '';
      if (/rate limit/i.test(msg)) return 'API 요청 한도를 넘었어요';
      return isWorkerMode() ? '허용되지 않은 요청이에요(출처 확인)' : '권한이 부족해요 (Contents: Read · Issues: Read and write 필요)';
    }
    if (r.status === 404) return '저장소나 이슈를 찾을 수 없어요';
    if (r.status === 409 || r.status === 422) return '요청을 처리할 수 없어요 (이슈가 닫혀 있는지 확인)';
    if (r.status === 413) return '파일이 너무 커요 (GitHub 업로드 한도)';
    if (r.status === 429) return '시도가 너무 많아요. 잠시 후 다시 시도해 주세요';
    if (r.status === 501) return '일회용 코드 모드에서는 지원하지 않아요 — GitHub 토큰을 연결해 주세요';
    if (r.status === 502 || r.status === 503) return 'GitHub 연결이 잠시 지연되고 있어요. 잠시 후 다시 시도해 주세요';
    return '오류 ' + r.status;
  }

  function setStatus(kind, text) {
    var dot = $('statusDot');
    dot.className = 'dot' + (kind === 'ok' ? ' ok' : kind === 'err' ? ' err' : kind === 'wait' ? ' wait' : '');
    $('statusText').textContent = text;
  }
  function renderRepoLine() {
    var parts = String(S.repo).split('/');
    var owner = parts.length > 1 ? parts[0] : '';
    var name = parts.length > 1 ? parts[1] : S.repo;
    $('repoLine').innerHTML = (owner ? '<span class="repo-owner">' + esc(owner) + '/</span>' : '') + esc(name) + ' · #' + esc(activeIssue());
    qbPaintIssue();
  }

  /* ================= 진행현황 (status.json) ================= */
  var STATUS_ORDER = [
    { key: '코쿨', icon: '🎛️' },
    { key: '코줍', icon: '⚡' },
    { key: '코글', icon: '🧑‍💻' },
    { key: '코랩', icon: '🌸' },
    { key: '코웹', icon: '🌐' },
    { key: '코비', icon: '📊' },
    { key: '뮤뮤', icon: '🪄' },
    { key: '뮤이', icon: '🔮' },
    { key: '버드', icon: '🐦' },
    { key: '제미나이', icon: '✨' },
    { key: '안티그래비티', icon: '🚀' }
  ];

  function normKey(k) {
    var s = String(k == null ? '' : k).trim().toLowerCase().replace(/[\s_\-·.@]/g, '');
    if (!s) return '';
    if (s === '코쿨' || s === 'kokul' || s === 'kookul' || s === 'kokool' || s === 'kookool') return '코쿨';
    if (s === '코줍' || s === 'kojup' || s === 'kojub' ||
        s === '분신1' || s === '쿨쿨' || s === 'bunsin1' || s === 'bunsin4' || s === 'kulkul' || s === 'koolkool' || s === 'bunsinone') return '코줍';
    if (s === '코글' || s === 'kogeul' ||
        s === '분신2' || s === 'bunsin2' || s === 'bunsin23' || s === 'bunsintwo') return '코글';
    if (s === '코랩' || s === 'korap' || s === 'kolab' ||
        s === '분신3' || s === 'bunsin3' || s === 'bunsin35' || s === 'bunsinthree') return '코랩';
    if (s === '코웹' || s === 'koweb' || s === 'koweb9' || s === 'letkoshdebug' || s === '코웹9') return '코웹';
    if (s === '코비' || s === 'kobi') return '코비';
    if (s === '뮤뮤' || s === 'mumu' || s === 'museai' || s === 'muse' || s === '뮤즈') return '뮤뮤';
    if (s === '뮤이' || s === 'mui') return '뮤이';
    if (s === '버드' || s === 'bird') return '버드';
    if (s === '제미나이' || s === 'gemini' || s === '구글제미나이' || s === 'googlegemini') return '제미나이';
    if (s === '안티그래비티' || s === 'antigravity') return '안티그래비티';
    return '';
  }
  function strOf(v) {
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'number') return String(v);
    return '';
  }
  // waiting_user 같은 숫자 필드: "2"·2·"결정 2건" 모두 0 이상 정수로
  function numOf(v) {
    if (typeof v === 'number') return isFinite(v) && v > 0 ? Math.floor(v) : 0;
    var s = String(v == null ? '' : v).trim();
    if (!s) return 0;
    var m = /\d+/.exec(s);
    if (!m) return 0;
    var n = Number(m[0]);
    return isFinite(n) && n > 0 ? n : 0;
  }
  // 결정 대기 항목의 문구·시각·선택지 — waiting_user가 배열이거나 question/detail 같은 필드여도 읽는다
  function waitItemText(it) {
    if (it == null) return '';
    if (typeof it === 'string' || typeof it === 'number') return String(it).trim();
    if (typeof it !== 'object') return '';
    return strOf(it.text) || strOf(it.question) || strOf(it.detail) || strOf(it.task) || strOf(it.title) || strOf(it.label) || strOf(it.message) || strOf(it.summary) || strOf(it.q) || strOf(it.prompt) || strOf(it.ask);
  }
  function waitItemAt(it, fallback) {
    if (it && typeof it === 'object') {
      return strOf(it.at) || strOf(it.updated_at) || strOf(it.updatedAt) || strOf(it.time) || strOf(it.since) || fallback || '';
    }
    return fallback || '';
  }
  function waitItemOptions(it) {
    if (!it || typeof it !== 'object') return [];
    var o = it.options || it.choices || it.alternatives;
    if (!Array.isArray(o)) return [];
    var out = [];
    o.forEach(function (x) {
      var t = (typeof x === 'string' || typeof x === 'number') ? String(x).trim() : (x && (strOf(x.label) || strOf(x.text)));
      if (t) out.push(t);
    });
    return out;
  }
  // status.json에 결정 항목이 적혀 있으면 항목별로 뽑는다(없으면 빈 배열 → 화면은 task·최근 댓글로 보충)
  function parseWaitItems(val) {
    var out = [], seen = {};
    var at = strOf(val.updated_at) || strOf(val.updatedAt) || strOf(val.at) || strOf(val.time);
    var hasWaitField = (val.waiting_user !== undefined || val.waitingUser !== undefined || val.waiting !== undefined);
    function add(it, fallbackAt) {
      var t = waitItemText(it);
      if (!t || t.length > 600) return;
      var k = t.replace(/\s+/g, ' ').slice(0, 140);
      if (seen[k]) return;
      seen[k] = 1;
      out.push({ text: t, at: waitItemAt(it, fallbackAt), options: waitItemOptions(it) });
    }
    ['waiting_user', 'waitingUser', 'wait_items', 'waitItems', 'waiting_items', 'waitingItems',
     'pending_decisions', 'pendingDecisions', 'decisions', 'waiting_list', 'waitingList',
     'questions', 'needs', 'approvals'].forEach(function (k) {
      var x = val[k];
      if (Array.isArray(x)) x.forEach(function (it) { add(it, at); });
    });
    var keys = ['question', 'waiting_question', 'waitingQuestion', 'pending_question', 'decision_question',
      'decision_detail', 'decisionDetail', 'decision', 'waiting_for', 'waitingFor', 'waiting_reason',
      'waitingReason', 'wait_reason', 'wait_note', 'waitNote', 'need', 'ask', 'approval'];
    // detail/details는 waiting_user와 함께 있을 때만 결정 상세로 본다(일반 진행 메모와 구분)
    if (hasWaitField) keys = keys.concat(['detail', 'details']);
    keys.forEach(function (k) {
      var x = val[k];
      if (Array.isArray(x)) x.forEach(function (it) { add(it, at); });
      else if (typeof x === 'string' || typeof x === 'number') add(String(x), at);
    });
    return out;
  }
  // status.json이 { "코쿨": {...} } / [ {...} ] / { "agents": [...] } 어느 형태여도 받아준다
  function collectStatus(raw) {
    var map = {};
    function put(name, val) {
      var k = normKey(name);
      if (!k || val == null) return;
      var o;
      if (typeof val === 'string' || typeof val === 'number') {
        o = { status: strOf(val), task: '', credit: '', updated_at: '', wait: 0, waitItems: [] };
      } else if (typeof val === 'object') {
        var waitRaw = val.waiting_user !== undefined ? val.waiting_user
          : (val.waitingUser !== undefined ? val.waitingUser : val.waiting);
        var waitItems = parseWaitItems(val);
        var waitArrLen = 0;
        ['waiting_user', 'waitingUser', 'wait_items', 'waitItems', 'waiting_items', 'waitingItems',
         'pending_decisions', 'pendingDecisions', 'decisions', 'waiting_list', 'waitingList', 'questions'].forEach(function (qk) {
          if (Array.isArray(val[qk]) && val[qk].length > waitArrLen) waitArrLen = val[qk].length;
        });
        var waitNum = Array.isArray(waitRaw) ? waitRaw.length : numOf(waitRaw);
        if (!waitNum && waitArrLen) waitNum = waitArrLen;
        o = {
          status: strOf(val.status) || strOf(val.state) || strOf(val.stage) || strOf(val.current),
          task: strOf(val.task) || strOf(val.work) || strOf(val.doing) || strOf(val.message) || strOf(val.detail) || strOf(val.summary),
          credit: strOf(val.credit) || strOf(val.credit_status) || strOf(val.credits),
          updated_at: strOf(val.updated_at) || strOf(val.updatedAt) || strOf(val.at) || strOf(val.time) || strOf(val.since) || strOf(val.updated),
          wait: waitNum,
          waitItems: waitItems
        };
      } else {
        return;
      }
      map[k] = o;
    }
    function walk(x) {
      if (!x) return;
      if (Array.isArray(x)) {
        x.forEach(function (it) {
          if (it && typeof it === 'object') {
            var nm = it.name || it.agent || it.who || it.id || it.key || it.title;
            if (nm) put(nm, it);
          }
        });
        return;
      }
      if (typeof x !== 'object') return;
      ['agents', 'members', 'statuses', 'list', 'items', 'participants', 'team', 'data'].forEach(function (k) {
        if (x[k] && typeof x[k] === 'object') walk(x[k]);
      });
      Object.keys(x).forEach(function (k) {
        if (['agents', 'members', 'statuses', 'list', 'items', 'participants', 'team', 'data', 'updated_at', 'updatedAt', 'version', 'meta'].indexOf(k) >= 0) return;
        if (!normKey(k)) return;
        put(k, x[k]);
      });
    }
    walk(raw);
    return map;
  }
  function statusKind(s) {
    var t = String(s || '').toLowerCase();
    if (/오류|에러|실패|멈|중단|차단|error|fail|block|stuck|중지/.test(t)) return 'err';
    if (/완료|끝|성공|done|complete|finish|success|배포|출시/.test(t)) return 'ok';
    if (/확인|질문|요청|검토|hold|need|ask|waiting for/.test(t)) return 'warn';
    if (/진행|작업|실행|달리|busy|work|run|progress|processing|ongoing/.test(t)) return 'busy';
    if (/대기|쉬|없음|idle|standby|pause|pending/.test(t)) return 'idle';
    return 'idle';
  }
  function shortStatus(s) {
    var t = String(s || '').replace(/\s+/g, ' ').trim();
    if (t.length > 10) t = t.slice(0, 10) + '…';
    return t;
  }
  // 크레딧 소진 판정: status 문자열 또는 credit 필드 어느 쪽이든 잡는다
  function isCreditOut(st) {
    if (!st) return false;
    var s = String(st.status || '');
    var c = String(st.credit || '').trim();
    if (/크레딧\s*(소진|고갈|바닥|없음|없|부족|0)/.test(s)) return true;
    if (/소진|고갈|바닥|없음|부족/.test(c)) return true;
    if (/^(0|zero|none|empty|out)$/i.test(c)) return true;
    return false;
  }

  // 공개 페이지 요약용 정리: 링크·이미지·마크다운을 걷어내고, 비공개 앱 이름·개인 식별어는 가린다
  // limit을 주면 그 글자 수에서 줄인다(기본 38자 — 현황 바용, 패널용은 더 길게)
  function cleanActivity(text, limit) {
    var s = String(text == null ? '' : text);
    s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
    s = s.replace(/\[([^\]]{0,60})\]\([^)]*\)/g, '$1');
    s = s.replace(/https?:\/\/\S+/g, ' ');
    s = s.replace(/`+/g, '');
    s = s.replace(/\*\*|__|~~/g, '');
    s = s.replace(/^[\s>#]+/gm, '');
    s = s.replace(/[|]/g, ' ');
    // 보고 댓글의 머리말·메타 줄은 요약에서 띄운다
    var META = /^(작성\s*시각|접수\s*지시|중복\s*확인|담당\s*범위|발신|출처|---|•\s*접수)/;
    var lines = s.split(/\r?\n/).map(function (l) {
      return l.replace(/^[\s\-*•·]+/, '').replace(/^(\[[^\]]{1,8}\]\s*)+/, '').replace(/\s+/g, ' ').trim();
    }).filter(function (l) { return l && !META.test(l); });
    s = lines.slice(0, 2).join(' ');
    s = s.replace(/\s+/g, ' ').trim();
    // 비공개 앱·상품 이름은 가린다
    s = s.replace(/study[\s._-]*app|ko[\s._-]*study/gi, '내부 앱');
    s = s.replace(/학습\s*앱/g, '내부 앱');
    s = maskName(s);
    s = s.replace(/\s+/g, ' ').trim();
    var max = (typeof limit === 'number' && limit > 0) ? Math.floor(limit) : 38;
    if (s.length > max) s = s.slice(0, max).replace(/[\s,·:;.!?~→-]+$/, '') + '…';
    return s;
  }

  // 오피스 채팅방(Issue #3) 댓글에서 피클별 마지막 활동만 뽑는다 (status.json보다 최신일 때만 쓰임)
  function buildActivity(list) {
    var map = {};
    (list || []).forEach(function (c) {
      if (!c || c.__pending || !c.created_at) return;
      var t = Date.parse(c.created_at);
      if (isNaN(t)) return;
      var p = parsedOf(c);
      var who = p && p.who ? p.who.name : '';
      if (!who) return;
      var prev = map[who];
      if (!prev || t > prev.t) map[who] = { t: t, iso: c.created_at, id: c.id, text: p.text };
    });
    return map;
  }
  var STALE_MS = 2 * 60 * 60 * 1000;

  // 피클 한 명의 유효 상태(실제 표시 기준): status.json + Issue #3 최근 활동 중 최신
  function signalOf(map, act, key) {
    var st = (map && map[key]) || { status: '', task: '', credit: '', updated_at: '', wait: 0, waitItems: [] };
    var creditOut = isCreditOut(st);
    var status = st.status || '대기 중';
    var stTime = Date.parse(st.updated_at || '');
    var live = (act && act[key]) || null;
    var useLive = !!(live && live.t && (isNaN(stTime) ? true : live.t > stTime));
    // status.json의 '크레딧 소진'보다 Issue #3 활동이 더 최신이면 복귀한 것으로 본다 (2026-12-16 코쿨)
    if (useLive && creditOut) { creditOut = false; status = '작업 중'; }
    var kind = creditOut ? 'credit' : statusKind(status);
    var body = useLive ? (cleanActivity(live.text) || st.task) : st.task;
    var whenIso = useLive ? live.iso : st.updated_at;
    var whenT = useLive ? live.t : stTime;
    var wait = st.wait || 0;
    // 유효 마지막 시각이 2시간을 넘으면 멈춘 것으로 본다
    var stale = !isNaN(whenT) && whenT > 0 && (Date.now() - whenT) > STALE_MS;
    return {
      st: st, kind: kind, status: status, creditOut: creditOut, body: body,
      whenIso: whenIso, whenT: whenT, useLive: useLive, wait: wait, stale: stale,
      waitItems: st.waitItems || []
    };
  }

  function renderStatusBar() {
    var bar = $('statusBar');
    if (!bar) return;
    var map = collectStatus(S.statusData);
    var act = S.activity || {};
    var rows = STATUS_ORDER.map(function (a, i) {
      var s = signalOf(map, act, a.key);
      // 정렬: 크레딧 소진 → 오류 → 확인 대기 → 결정 필요 → 나머지(STATUS_ORDER 그대로)
      s.pri = s.creditOut ? 0 : (s.kind === 'err' ? 1 : (s.kind === 'warn' ? 2 : (s.wait > 0 ? 3 : 4)));
      s.a = a; s.i = i;
      return s;
    });
    rows.sort(function (x, y) { return (x.pri - y.pri) || (x.i - y.i); });
    // 접힌 상단 요약 바의 점 — 펼치지 않아도 누가 바쁘고 누가 멈췄는지 한눈에
    var dots = $('hmDots');
    if (dots) {
      var dhtml = rows.map(function (r) {
        var dk = r.creditOut ? 'credit' : r.kind;
        var dlab = r.a.key + ' · ' + (r.creditOut ? '크레딧 소진' : (r.wait > 0 ? '결정 필요 ' + r.wait : r.status)) + (r.stale ? ' · 멈춤' : '');
        return '<span class="hm-dot" data-kind="' + esc(dk) + '" title="' + esc(dlab) + '"></span>';
      }).join('');
      if (dots.__html !== dhtml) { dots.__html = dhtml; dots.innerHTML = dhtml; }
    }
    // 접힌 상단 요약 · 채팅 상단 결정 필요 배너 — 모바일에서도 펼치지 않고 바로 보이게
    var waitTotal = 0, errN = 0, busyN = 0;
    rows.forEach(function (r) {
      var wn = r.wait > 0 ? Math.round(r.wait) : 0;
      waitTotal += wn;
      if (r.kind === 'err' || r.creditOut) errN++;
      else if (r.kind === 'busy') busyN++;
    });
    var sum = $('hmSummary');
    if (sum) {
      var sumTxt = waitTotal > 0 ? ('결정 ' + waitTotal) : (errN > 0 ? ('확인 ' + errN) : (busyN > 0 ? ('가동 ' + busyN) : '이상 없음'));
      if (sum.textContent !== sumTxt) sum.textContent = sumTxt;
      sum.setAttribute('data-alert', (waitTotal > 0 || errN > 0) ? '1' : '0');
    }
    var cw = $('chatWaitBtn');
    if (cw) {
      if (waitTotal > 0) {
        cw.hidden = false;
        var cwHtml = '🙋 <b>결정 필요 ' + waitTotal + '건</b><span class="arrow">→</span>';
        if (cw.__html !== cwHtml) { cw.__html = cwHtml; cw.innerHTML = cwHtml; }
        cw.setAttribute('aria-label', '결정 필요 ' + waitTotal + '건 — 항목 보기');
      } else {
        cw.hidden = true;
        if (cw.__html) { cw.__html = ''; cw.innerHTML = ''; }
      }
    }
    var html = rows.map(function (r) {
      var when = r.whenIso ? fmtAgo(r.whenIso) : '';
      // 배지는 한 칸만: 크레딧 소진 > 결정 필요 N > 현재 상태
      var waitN = r.wait > 0 ? Math.round(r.wait) : 0;
      var badge = r.creditOut ? '크레딧 소진' : (waitN > 0 ? '결정 필요 ' + waitN : shortStatus(r.status));
      var badgeCls = (!r.creditOut && waitN > 0) ? ' dec' : '';
      // 결정 필요 배지는 버튼 — 누르면 대기 항목 패널이 열린다
      var badgeHtml = (!r.creditOut && waitN > 0)
        ? '<button type="button" class="s-badge dec s-badge-btn" data-wait-open="' + esc(r.a.key) + '" aria-haspopup="dialog" aria-expanded="' + (waitPanelOpenKey === r.a.key ? 'true' : 'false') + '" title="눌러서 결정을 기다리는 항목 보기" aria-label="' + esc(r.a.key + ' · 결정 필요 ' + waitN + '건 — 자세히 보기') + '">' + esc(badge) + '</button>'
        : '<span class="s-badge' + badgeCls + '">' + esc(badge) + '</span>';
      var taskHtml = r.body
        ? '<span class="tx">' + esc(r.body) + '</span>'
        : '<span class="tx s-muted">' + (S.statusMissing ? '상태 파일 없음' : '작업 없음') + '</span>';
      var whenHtml = r.stale
        ? '<span class="s-when stale" title="' + esc(when) + '">멈춤</span>'
        : (when ? '<span class="s-when' + (r.useLive ? ' live' : '') + '">· ' + esc(when) + '</span>' : '');
      var tip = r.a.key + ' · ' + r.status
        + (r.creditOut ? ' · 크레딧 소진' : '')
        + (r.st.credit && !r.creditOut ? ' · 크레딧 ' + r.st.credit : '')
        + (waitN > 0 ? ' · 결정 필요 ' + waitN + '건' : '')
        + (r.body ? ' · ' + r.body : '')
        + (when ? ' · ' + when + (r.useLive ? ' (Issue #3 최근 활동)' : '') : '')
        + (r.stale ? ' · 2시간 넘게 갱신 없음' : '');
      return '<div class="status-card" data-kind="' + r.kind + '" data-agent="' + esc(r.a.key) + '"'
        + (r.stale ? ' data-stale="1"' : '')
        + (waitN > 0 ? ' data-wait="1"' : '')
        + ' title="' + esc(tip) + '">'
        + '<div class="s-top"><span class="s-face" aria-hidden="true">' + r.a.icon + '</span><b>' + esc(r.a.key) + '</b>'
        + badgeHtml + '</div>'
        + '<div class="s-task">' + taskHtml + whenHtml + '</div>'
        + '</div>';
    }).join('');
    if (bar.__html !== html) {
      bar.__html = html;
      bar.innerHTML = html;
    }
    // 대시보드 탭이 열려 있으면 피클 카드도 같이 맞춘다
    if (document.body.classList.contains('view-dash')) renderPickles();
    // 결정 패널이 열려 있으면 대기 목록도 최신 상태로 다시 그린다
    refreshWaitPanelIfOpen();
  }

  /* ================= 결정 필요 상세 패널 ================= */
  // '결정 필요 N' 배지(현황 바·대시보드)를 누르면 열려, 지금 운영자가 결정해 줘야 할 항목을 보여 준다.
  // 항목을 누르면 채팅방(Issue #3)으로 가 입력창에 '@피클 [결정] '을 프리필한다.
  var WAIT_EMPTY_MSG = '세부 결정 항목이 status.json에 적혀 있지 않아요. 채팅방에서 이 피클에게 직접 물어보거나 최근 댓글 원문을 확인해 주세요.';
  function fmtWhenFull(iso) {
    var raw = String(iso == null ? '' : iso).trim();
    var t = Date.parse(raw);
    if (isNaN(t)) return raw.slice(0, 16);
    try {
      return new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: KST }).format(new Date(t));
    } catch (e) { return raw.slice(0, 16); }
  }
  function waitClassOf(key) {
    var k = KNOWN[key];
    return (k && k.cls) ? k.cls : 'ai';
  }
  // 해당 피클의 최근 Issue #3 댓글 — status.json 항목이 짧거나 비었을 때 "무슨 결정인지" 보조로 보여 준다
  function waitSuppComment(key) {
    var live = (S.activity && S.activity[key]) || null;
    if (!live || !live.text) return null;
    var issueNo = S.issue || DEFAULTS.issue;
    return {
      id: live.id || '',
      iso: live.iso || '',
      t: live.t || 0,
      text: cleanActivity(live.text, 104),
      url: 'https://github.com/' + CHAT_REPO + '/issues/' + encodeURIComponent(issueNo) + (live.id ? '#issuecomment-' + live.id : '')
    };
  }
  function buildWaitItemsFor(sig, key, supp) {
    var st = sig.st || {};
    var items = [];
    var explicit = (sig.waitItems || []).slice();
    explicit.forEach(function (it) {
      items.push({
        tag: (it.options && it.options.length) ? '질문' : '결정 요청',
        text: it.text,
        at: it.at || st.updated_at || '',
        options: it.options || []
      });
    });
    var taskText = String(st.task || '').trim();
    if (!explicit.length && taskText) {
      items.push({ tag: '상태 메모', text: taskText, at: st.updated_at || '', options: [] });
    }
    // 최근 댓글은 (1) 결정 항목이 없고 상태 메모가 비었거나 짧거나 (2) waiting_user N보다 표시할 항목이 적을 때 항목으로 승격
    var suppUsed = false;
    var shortMain = !explicit.length && (!items.length || (taskText && taskText.replace(/\s+/g, '').length < 16));
    if (supp && supp.text && (shortMain || sig.wait > items.length)) {
      items.push({ tag: '최근 댓글', text: supp.text, at: supp.iso, options: [] });
      suppUsed = true;
    }
    while (items.length < sig.wait) {
      if (supp && supp.text && !suppUsed) {
        items.push({ tag: '최근 댓글', text: supp.text, at: supp.iso, options: [] });
        suppUsed = true;
        continue;
      }
      items.push({ tag: '상세', text: WAIT_EMPTY_MSG, at: st.updated_at || '', options: [], generic: true });
    }
    return { items: items, suppUsed: suppUsed };
  }
  function collectWaitGroups() {
    var map = collectStatus(S.statusData);
    var act = S.activity || {};
    var groups = [];
    var total = 0;
    STATUS_ORDER.forEach(function (a) {
      var sig = signalOf(map, act, a.key);
      var n = sig.wait > 0 ? Math.round(sig.wait) : 0;
      if (!n) return;
      total += n;
      var st = sig.st || {};
      var supp = waitSuppComment(a.key);
      var built = buildWaitItemsFor(sig, a.key, supp);
      groups.push({
        key: a.key, icon: a.icon, cls: waitClassOf(a.key), wait: n,
        whenIso: st.updated_at || sig.whenIso || '',
        items: built.items,
        supp: built.suppUsed ? null : supp
      });
    });
    return { groups: groups, total: total };
  }
  function renderWaitPanel() {
    var list = $('waitList'), title = $('waitTitle'), lead = $('waitLead');
    if (!list) return;
    var res = collectWaitGroups();
    if (title) title.innerHTML = '🙋 결정 필요 <span class="wait-count">' + res.total + '</span>건';
    if (!res.total) {
      if (lead) lead.hidden = true;
      list.innerHTML = '<div class="wait-empty"><div class="wait-empty-ico" aria-hidden="true">✅</div>'
        + '<b>지금은 결정을 기다리는 항목이 없어요</b>'
        + '<span>피클이 결정을 요청하면 ‘결정 필요 N’ 배지가 생겨요.</span></div>';
      return;
    }
    if (lead) lead.hidden = false;
    list.innerHTML = res.groups.map(function (g) {
      var whenFull = g.whenIso ? fmtWhenFull(g.whenIso) : '';
      var whenAgo = g.whenIso ? fmtAgo(g.whenIso) : '';
      var itemsHtml = g.items.map(function (it, idx) {
        var atFull = it.at ? fmtWhenFull(it.at) : whenFull;
        var atAgo = it.at ? fmtAgo(it.at) : whenAgo;
        var opts = (it.options && it.options.length)
          ? '<span class="wait-item-opts">선택지: ' + esc(it.options.map(function (o) { return maskName(o); }).join(' / ')) + '</span>'
          : '';
        return '<button type="button" class="wait-item' + (it.generic ? ' generic' : '') + '" data-wait-pick="' + esc(g.key) + '" data-wait-idx="' + idx + '"'
          + ' aria-label="' + esc(g.key + '에게 결정 답장하기 — ' + clipText(it.text, 48)) + '">'
          + '<span class="wait-item-top">'
          + '<span class="wait-item-tag">' + esc(it.tag) + '</span>'
          + (atAgo ? '<span class="wait-item-when" title="' + esc(atFull) + '">' + esc(atAgo) + '</span>' : '')
          + '</span>'
          + '<span class="wait-item-tx">' + esc(maskName(it.text)) + '</span>'
          + opts
          + '<span class="wait-item-cta">@' + esc(g.key) + ' [결정] 로 답장 →</span>'
          + '</button>';
      }).join('');
      var refHtml = '';
      if (g.supp && g.supp.text) {
        refHtml = '<div class="wait-ref">'
          + '<div class="wait-ref-top"><span class="wait-item-tag">최근 Issue #3 댓글 · 참고</span>'
          + (g.supp.iso ? '<span class="wait-item-when" title="' + esc(fmtWhenFull(g.supp.iso)) + '">' + esc(fmtAgo(g.supp.iso)) + '</span>' : '')
          + '</div>'
          + '<div class="wait-ref-tx">' + esc(g.supp.text) + '</div>'
          + (g.supp.url ? '<a class="wait-ref-link" href="' + esc(g.supp.url) + '" target="_blank" rel="noopener noreferrer">원문 보기 ↗</a>' : '')
          + '</div>';
      }
      return '<section class="wait-group" data-agent="' + esc(g.key) + '" aria-label="' + esc(g.key + ' 결정 필요 ' + g.wait + '건') + '">'
        + '<div class="wait-g-head">'
        + '<span class="chip ' + esc(g.cls) + ' wait-g-who"><span class="face" aria-hidden="true">' + g.icon + '</span>' + esc(g.key) + '</span>'
        + '<span class="wait-g-n">결정 필요 ' + g.wait + '건</span>'
        + (whenFull ? '<span class="wait-g-when" title="' + esc(whenFull + (whenAgo ? ' · ' + whenAgo : '')) + '">상태 갱신 ' + esc(whenAgo) + '</span>' : '')
        + '</div>'
        + '<div class="wait-items">' + itemsHtml + '</div>'
        + refHtml
        + '</section>';
    }).join('');
  }
  function syncWaitTriggerAria() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-wait-open]'), function (b) {
      var k = b.getAttribute('data-wait-open');
      b.setAttribute('aria-expanded', (waitPanelOpenKey && k === waitPanelOpenKey) ? 'true' : 'false');
    });
  }
  function refreshWaitPanelIfOpen() {
    var ov = $('waitOverlay');
    if (!ov) return;
    if (!ov.hidden) renderWaitPanel();
    syncWaitTriggerAria();
  }
  function openWaitPanel(trigger, key) {
    var ov = $('waitOverlay');
    if (!ov) return;
    waitTriggerEl = trigger || null;
    waitPanelOpenKey = String(key || '');
    renderWaitPanel();
    ov.hidden = false;
    syncWaitTriggerAria();
    // 현황 바 카드에서 열면 그 피클 묶음을 바로 보이게
    if (waitPanelOpenKey) {
      var g = ov.querySelector('.wait-group[data-agent="' + waitPanelOpenKey.replace(/"/g, '') + '"]');
      if (g && g.scrollIntoView) { try { g.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
    }
    var closeBtn = $('waitClose');
    if (closeBtn) { try { closeBtn.focus({ preventScroll: true }); } catch (e) { try { closeBtn.focus(); } catch (e2) {} } }
  }
  function closeWaitPanel(restoreFocus) {
    var ov = $('waitOverlay');
    if (!ov || ov.hidden) return;
    ov.hidden = true;
    waitPanelOpenKey = '';
    syncWaitTriggerAria();
    if (restoreFocus !== false && waitTriggerEl && document.contains(waitTriggerEl) && waitTriggerEl.focus) {
      try { waitTriggerEl.focus({ preventScroll: true }); } catch (e) {}
    }
    waitTriggerEl = null;
  }
  // 항목을 누르면 채팅방(Issue #3)으로 이동해 입력창에 '@피클 [결정] '을 채우고 포커스를 준다
  function prefillDecisionReply(key) {
    key = String(key || '').trim();
    if (!key) return;
    closeWaitPanel(false);
    if (S.view !== 'chat' || S.active !== 'chat') setView('chat', { silent: false });
    var prefix = '@' + key + ' [결정] ';
    var cur = String(input.value || '').replace(/^\s+/, '');
    if (cur.indexOf(prefix) !== 0) input.value = prefix + cur;
    input.focus();
    try { input.setSelectionRange(prefix.length, prefix.length); } catch (e) {}
    autoGrow();
    setSendUI();
    try { input.scrollTop = input.scrollHeight; } catch (e) {}
    if (input.scrollIntoView) { try { input.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {} }
    toast('입력창에 ' + prefix + '를 채웠어요 — 결정 내용을 이어서 적어 주세요', 'ok');
  }
  function initWaitPanel() {
    var ov = $('waitOverlay');
    if (!ov) return;
    function findTrigger(e) {
      var t = e.target;
      return (t && t.closest) ? t.closest('[data-wait-open]') : null;
    }
    ['statusBar', 'dbPickles'].forEach(function (id) {
      var host = $(id);
      if (!host) return;
      host.addEventListener('click', function (e) {
        var b = findTrigger(e);
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        openWaitPanel(b, b.getAttribute('data-wait-open'));
      });
    });
    var list = $('waitList');
    if (list) list.addEventListener('click', function (e) {
      var t = e.target;
      var item = (t && t.closest) ? t.closest('[data-wait-pick]') : null;
      if (!item) return;
      e.preventDefault();
      prefillDecisionReply(item.getAttribute('data-wait-pick'));
    });
    var closeBtn = $('waitClose');
    if (closeBtn) closeBtn.addEventListener('click', function () { closeWaitPanel(true); });
    ov.addEventListener('click', function (e) { if (e.target === ov) closeWaitPanel(true); });
  }


  /* ================= 렌더 ================= */
  function nearBottom() {
    return thread.scrollHeight - thread.scrollTop - thread.clientHeight < 90;
  }
  function scrollBottom(smooth) {
    thread.scrollTo({ top: thread.scrollHeight, behavior: smooth === false ? 'auto' : 'smooth' });
  }

  function stateCard(kind, title, lines, buttons) {
    var html = '<div class="state"><div class="big">' + kind + '</div><h2>' + esc(title) + '</h2>';
    (lines || []).forEach(function (l) { html += '<p>' + l + '</p>'; });
    if (buttons && buttons.length) {
      html += '<div class="row">';
      buttons.forEach(function (b, i) {
        html += '<button type="button" class="btn ' + (b.cls || '') + '" data-act="' + b.act + '">' + (i === 0 ? '<span class="spin"></span>' : '') + '<span class="txt">' + b.label + '</span></button>';
      });
      html += '</div>';
    }
    return html + '</div>';
  }

  function paintState() {
    thread.__html = '';   // render()의 동일 HTML 스킵 방지
    if (S.roomState === 'loading') {
      thread.innerHTML = stateCard('💬', '불러오는 중이에요', ['채팅방을 준비하고 있습니다…'], []);
      return;
    }
    if (S.roomState === 'no-token') {
      thread.innerHTML = stateCard('🔐', '접속이 필요해요',
        ['<b>일회용 코드(8자리)</b>로 바로 들어오거나, GitHub 토큰으로 직접 접속할 수 있어요.'],
        [{ act: 'token', label: '접속하기', cls: 'primary' }]);
      return;
    }
    if (S.roomState === 'worker-limited') {
      thread.innerHTML = stateCard('🔒', '일회용 코드 모드에서는 열 수 없어요',
        [esc(S.lastError || '이 방은 GitHub 토큰을 연결하면 볼 수 있어요.')],
        [{ act: 'token', label: 'GitHub 토큰 연결', cls: 'primary' }, { act: 'refresh', label: '다시 시도' }]);
      return;
    }
    if (S.roomState === 'no-repo') {
      thread.innerHTML = stateCard('📦', '저장소를 찾을 수 없어요',
        ['<code>' + esc(S.repo) + '</code> 저장소가 없거나 토큰 권한이 부족해요.',
         '비공개 저장소 <code>' + esc(S.repo) + '</code>를 새로 만들거나, 설정에서 다른 저장소를 지정해 주세요.'],
        [{ act: 'create-repo', label: '비공개 저장소 만들기', cls: 'primary' },
         { act: 'settings', label: '설정 열기' }]);
      return;
    }
    if (S.roomState === 'no-issue') {
      thread.innerHTML = stateCard('🌱', '아직 채팅방이 없어요',
        ['<code>' + esc(S.repo) + '</code>에 <b>#' + esc(activeIssue()) + '</b> 이슈를 만들어 대화를 시작할 수 있어요.'],
        [{ act: 'create-issue', label: '채팅방 첫 시작하기', cls: 'primary' }]);
      return;
    }
    if (S.roomState === 'error') {
      thread.innerHTML = stateCard('⚠️', '불러오지 못했어요',
        [esc(S.lastError || '잠시 후 새로고침해 주세요.')],
        [{ act: 'refresh', label: '다시 시도', cls: 'primary' }, { act: 'settings', label: '설정 열기' }]);
      return;
    }
    if (S.roomState === 'ready' && !S.comments.length) {
      if (S.active === 'stock') {
        thread.innerHTML = stateCard('📈', '첫 종목 토론을 시작해 보세요',
          ['위 <b>투자 전문가 토론</b> 가이드의 <b>템플릿·주제 넣기</b>를 눌러 입력창에 4단계 양식을 채운 뒤 보내면 돼요.',
           '① 종목·지수 ② 근거·수치 ③ 리스크 ④ 관점 순으로 적고, 이 댓글은 Issue #' + esc(STOCK_ISSUE) + '에 저장됩니다.'],
          []);
        return;
      }
      thread.innerHTML = stateCard('💬', '첫 메시지를 남겨 보세요',
        ['아래 입력창에 쓰면 <b>[bykosh]</b> 태그가 붙어 대화가 시작돼요.',
         '코쿨·코줍·코글·코랩·코웹·코비·뮤뮤·뮤이·버드·제미나이·안티그래비티는 각자 태그로 말을 걸어옵니다. 이미지는 Ctrl+V로 바로 붙여넣을 수 있어요.'],
        []);
      return;
    }
  }

  function olderLabel(R) {
    var loaded = R.comments.filter(function (c) { return !c.__pending; }).length;
    var remain = Math.max(0, (R.totalCount || loaded) - loaded);
    return '▲ 이전 메시지 더 보기' + (remain ? ' · 남은 ' + remain + '건' : '');
  }
  // 반복 시스템·루틴·상태 보고 판별 — 문패 뒤 [순환…]·[자동…]·[체크인…]·[일일…]·[QA…]·[완료…]·[접수…]·[배포 완료]·[갱신…]·[참고]·[중단…]·[동의…]
  // 또는 「30분 순환 보고」로 시작하는 글
  var ROUTINE_HEAD_RE = /^(?:\d{1,2}:\d{2}\s*)?\[(?:순환|자동|체크인|일일|데일리|Baseline\s*QA|QA|완료|접수|배포\s*완료|갱신|참고|중단|동의)[^\]]{0,24}\]/;
  var ROUTINE_CYCLE_RE = /^(?:\d{1,2}:\d{2}\s*)?(?:30분\s*순환|순환\s*보고|자동\s*보고|체크인\s*보고)/;
  // 질문·승인 요청·직접 지시가 섞인 글은 루틴·상태 보고라도 1줄 접기 대상에서 뺀다
  // 판정 전에 URL·코드·인용(FAQ 제목 등) 안의 ?·질문은 걷어낸다 — 그건 사람에게 묻는 말이 아니다(2026-12-26 4차)
  function guardScanText(s) {
    return String(s || '')
      .replace(/https?:\/\/[^\s)`]+/g, ' ')
      .replace(/`[^`\n]*`/g, ' ')
      .replace(/「[^」\n]*」/g, ' ')
      .replace(/“[^”\n]*”/g, ' ')
      .replace(/"[^"\n]*"/g, ' ')
      // 「AdSense 승인 대기 중」·「크몽 승인 대기 중」처럼 플랫폼 심사 현황은 승인 요청이 아니라 단순 상태라 걷어낸다(2026-12-26 5차)
      .replace(/(?:AdSense|애드센스|크몽|심사|판매|상품|등록|계정)\s*승인\s*대기\s*중/g, ' ');
  }
  // 「승인」을 단독으로 잡으면 「승인 전 14」·「승인 후」·「AdSense 승인 대기」 같은 현황에도 걸려 보고가 접히지 않는다.
  // → 사람의 승인이 실제로 필요한 표현(승인 필요/요청/부탁/대기 중/해 주/받아야)만 가드로 잡는다(2026-12-26 5차).
  //   운영자·질문(?)·허락·결정 필요·확인 부탁·질문·작업 인계 비접힘 원칙은 그대로다.
  //   6차: ① 보호성 안내(「명시 승인 후에만 게시/실행/진행/반영/배포」)는 「승인 후」 걷힘에 접히지 않게 가드 유지
  //        ② 승인 뒤 요청 어휘 근접 매칭을 10→30자로 넓힘(「확인」은 현황 문구가 많아 제외 — 실측 flips +1건)
  var ROUTINE_GUARD_RE = /(?:\?|？|허락|결정\s*필요|확인\s*부탁|질문(?!\s*[·/]|답변|\s*\d)|승인\s*(?:이|을|를|은|는)?\s*(?:필요|요청|부탁|대기\s*중|해\s*주|해주|달라|기다|받아야)|승인[^\n]{0,30}(?:부탁|요청|필요|주세요|주십시오)|승인\s*(?:을|를)?\s*확인\s*(?:부탁|요청|필요)|승인\s*후\s*에만|승인\s*후\s*(?:게시|실행|진행|반영|배포))/;
  // 작업 인계 핵심 코멘트(「@코웹 인계」·「코웹 배포 인계」·「인계합니다」 등)는 상태 문패가 붙어 있어도 접지 않는다(6차: @ 없는 「코웹 … 인계」·「배포 인계」도 포함)
  var HANDOVER_GUARD_RE = /(?:인계\s*(?:합니다|드립니다|바랍니다|부탁|해\s*주)|코웹[^\n]{0,14}인계|(?:작업|배포)\s*인계|인계\s*코멘트)/;
  function isRoutineReport(text) {
    // GitHub 제목(### …)으로 올린 보고는 parseComment가 첫 줄을 **…**로 감싸므로 문패 판정 때 앞의 **는 걷어낸다
    var s = String(text || '').replace(/^\*\*/, '');
    if (!ROUTINE_HEAD_RE.test(s) && !ROUTINE_CYCLE_RE.test(s)) return false;
    return !ROUTINE_GUARD_RE.test(guardScanText(s)) && !HANDOVER_GUARD_RE.test(s);
  }
  function isLongText(text, routine) {
    var s = String(text || '');
    var nl = (s.match(/\n/g) || []).length;
    if (routine) return s.length > ROUTINE_CHARS || nl > (ROUTINE_LINES - 1);
    return s.length > LONG_CHARS || nl > 14;
  }
  // 루틴 보고 1줄 요약 — 첫 줄이 「18:04 30분 순환 보고」처럼 제목만 있거나 「[동의·적용 완료]」처럼 문패만 있으면 다음 줄 핵심을 이어 붙인다
  function oneLineSummary(text) {
    var lines = String(text || '').split(/\r?\n/);
    var i = 0, first = '';
    for (; i < lines.length; i++) { if (lines[i].trim()) { first = lines[i].trim(); i++; break; } }
    first = first.replace(/^\*\*/, '').replace(/\*\*$/, '');
    if (first && first.length < 40 && (/(?:보고|체크인|자동)\s*$/.test(first) || /^\[[^\]]{1,24}\]$/.test(first))) {
      for (; i < lines.length; i++) {
        if (lines[i].trim()) { first += ' · ' + lines[i].trim(); break; }
      }
    }
    first = first.replace(/\s+/g, ' ').trim();
    if (first.length > ROUTINE_EXCERPT) {
      // 잘린 자리에 코드·굵게 표시가 반쪽으로 남지 않게 닫히지 않은 표시를 턴다 — 말줄임 포함 최대 ROUTINE_EXCERPT자
      return first.slice(0, ROUTINE_EXCERPT - 1).replace(/`[^`]*$/, '').replace(/\*\*[^*]*$/, '').replace(/[*_]+$/, '').trim() + '…';
    }
    return first;
  }
  // 댓글 하나의 접기 계획 — 사용자(me) 댓글은 루틴 보고로 판정하지 않는다
  function foldPlan(p) {
    var text = String((p && p.text) || '');
    // 발신자 말머리 없이 첫 대괄호가 [QA]·[완료]·[접수] 등이면 parseComment가 걷어낸 문패를 다시 붙여 판정한다
    var routineText = (p && p.routineLabel) ? '[' + p.routineLabel + '] ' + text : text;
    var routine = !!(p && p.who && p.who.who !== 'me' && isRoutineReport(routineText));
    var longOne = isLongText(text, routine);
    return { longOne: longOne, routine: longOne && routine,
      excerpt: (longOne && routine) ? oneLineSummary(routineText) : text.slice(0, LONG_EXCERPT) };
  }
  function foldBodyHtml(plan) {
    return '<div class="bubble-body clip' + (plan.routine ? ' routine' : '') + '">'
      + renderMd(plan.excerpt) + (plan.routine ? '' : '…') + '</div>';
  }
  function foldOn() { return S.longFold !== false; }
  function moreLabel(len) { return '자세히 보기 · ' + Number(len || 0).toLocaleString('ko-KR') + '자 ▾'; }

  /* ================= 메시지 필터 · 로그 묶음 (2026-12-28) ================= */
  var FILTER_KEY = 'pickleRoom.filter';
  var FILTER_DEFS = [
    { key: 'all', label: '전체' },
    { key: 'decision', label: '결정·질문' },
    { key: 'core', label: '완료·핵심' },
    { key: 'nolog', label: '로그 숨김' }
  ];
  function filterLabel(key) {
    for (var i = 0; i < FILTER_DEFS.length; i++) if (FILTER_DEFS[i].key === key) return FILTER_DEFS[i].label;
    return '전체';
  }
  function initFilterUI() {
    var saved = read(FILTER_KEY);
    S.filter = FILTER_DEFS.some(function (f) { return f.key === saved; }) ? saved : 'all';
    var host = $('chatFilters');
    if (!host) return;
    host.innerHTML = '';
    FILTER_DEFS.forEach(function (f) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'cb-f';
      b.setAttribute('data-filter', f.key);
      b.setAttribute('aria-pressed', S.filter === f.key ? 'true' : 'false');
      b.textContent = f.label;
      b.setAttribute('data-n', '0');
      b.addEventListener('click', function () { setFilter(f.key); });
      host.appendChild(b);
    });
    renderFilterCounts();
  }
  function filterCountsOf(R) {
    var counts = { all: 0, decision: 0, core: 0, nolog: 0 };
    ((R && R.comments) || []).forEach(function (c) {
      if (!c) return;
      var p = parsedOf(c);
      if (!p) return;
      counts.all++;
      if (hasDecisionSignal(p)) counts.decision++;
      if (isCoreMessage(p)) counts.core++;
      if (!isSystemLog(p)) counts.nolog++;
    });
    return counts;
  }
  function renderFilterCounts() {
    var host = $('chatFilters');
    if (!host) return;
    var counts = filterCountsOf(room());
    Array.prototype.forEach.call(host.querySelectorAll('.cb-f'), function (b) {
      var k = b.getAttribute('data-filter');
      b.setAttribute('data-n', String(counts[k] || 0));
      b.setAttribute('aria-pressed', S.filter === k ? 'true' : 'false');
      b.setAttribute('aria-label', filterLabel(k) + ' 필터 · ' + (counts[k] || 0) + '건');
    });
  }
  function setFilter(key) {
    if (!FILTER_DEFS.some(function (f) { return f.key === key; })) key = 'all';
    S.filter = key;
    store(FILTER_KEY, key);
    renderFilterCounts();
    render({ force: true, smooth: false });
  }
  // 내가 보낸 메시지는 '결정·질문' 필터에서만 빠지므로, 전송 직후에는 전체로 돌려 방금 보낸 지시가 보이게 한다
  function ensureOwnMessageVisible() {
    if (S.filter === 'decision') { S.filter = 'all'; store(FILTER_KEY, 'all'); renderFilterCounts(); }
  }
  function filterEmptyHtml() {
    var R = room();
    var wait = collectWaitGroups();
    var ico = S.filter === 'decision' ? '🙋' : (S.filter === 'core' ? '✅' : '🧹');
    var msg = (S.filter === 'decision' && wait.total)
      ? ('상태 기준 결정 필요 ' + wait.total + '건이 있어요.')
      : ('필터를 바꾸면 최근 ' + R.comments.length + '건을 모두 볼 수 있어요.');
    return '<div class="filter-empty"><div class="fe-ico" aria-hidden="true">' + ico + '</div>'
      + '<b>' + esc(filterLabel(S.filter)) + '에 맞는 메시지가 없어요</b>'
      + '<span>' + esc(msg) + '</span>'
      + '<div class="fe-acts">'
      + (S.filter === 'decision' && wait.total ? '<button type="button" class="dec" data-fe-wait="1">🙋 결정 필요 ' + wait.total + '건 보기</button>' : '')
      + '<button type="button" class="primary" data-filter-set="all">전체 보기</button>'
      + '</div></div>';
  }
  function plainSummary(text, n) {
    var s = oneLineSummary(text || '');
    s = s.replace(/\*\*|__|~~|`/g, '').replace(/^\s*#{1,6}\s+/gm, '').replace(/\s+/g, ' ').trim();
    if (s.length > n) s = s.slice(0, n - 1).trim() + '…';
    return maskName(s);
  }
  // 연속 시스템 로그(접수·순환·진행…) 또는 같은 피클의 연속 라운드 보고([완료]·[QA]…)를 하나로 묶는다
  function groupRunAt(items, start) {
    var first = items[start];
    var p0 = first.p;
    if (!p0 || (p0.who && p0.who.who === 'me')) return null;
    var sys0 = isSystemLog(p0);
    var routine0 = isRoutineLike(p0);
    if (!sys0 && !routine0) return null;
    var who0 = p0.who.who;
    var day0 = dayKey(first.c.created_at);
    var list = [first];
    var j = start + 1;
    while (j < items.length) {
      var it = items[j];
      var p = it.p;
      if (!p || (p.who && p.who.who === 'me')) break;
      if (dayKey(it.c.created_at) !== day0) break;
      if (sys0 && isSystemLog(p)) { list.push(it); j++; continue; }
      if (!sys0 && routine0 && isRoutineLike(p) && p.who.who === who0) { list.push(it); j++; continue; }
      break;
    }
    if (list.length < 2) return null;
    return { items: list, end: j, sys: sys0 };
  }
  function logGroupHtml(run) {
    var n = run.items.length;
    var ids = run.items.map(function (it) { return String(it.c.id); }).join(',');
    var title, meta = '';
    if (run.sys) {
      var counts = {};
      run.items.forEach(function (it) {
        var m = /\[([^\]]{1,16})\]/.exec(headTextOf(it.p));
        var k = m ? m[1].split(/[·\s]/)[0] : '로그';
        counts[k] = (counts[k] || 0) + 1;
      });
      title = '시스템 로그 ' + n + '건';
      meta = Object.keys(counts).map(function (k) { return k + ' ' + counts[k]; }).join(' · ');
    } else {
      var last = run.items[n - 1];
      title = (last.p.who.name || '보고') + ' 보고 ' + n + '건';
      meta = plainSummary(headTextOf(last.p), 54);
    }
    var isOpen = !!OPEN_LOG[ids];
    return '<details class="log-group" data-log-group="' + esc(ids) + '"' + (isOpen ? ' open' : '') + '>'
      + '<summary><span class="lg-ico" aria-hidden="true">' + (run.sys ? '🧹' : '📚') + '</span>'
      + '<span>' + esc(title) + '</span><span class="lg-meta">' + esc(meta) + '</span>'
      + '<span class="lg-chev" aria-hidden="true">▾</span></summary>'
      + '<div class="lg-body"></div></details>';
  }
  function logGroupRows(ids) {
    var R = room();
    var set = {};
    String(ids || '').split(',').forEach(function (id) { set[id] = 1; });
    var issueNo = roomIssue(S.active);
    var html = '';
    (R.comments || []).forEach(function (c) {
      if (!set[String(c.id)]) return;
      var p = parsedOf(c);
      if (!p) return;
      var nm = (p.who.who === 'ext') ? (p.who.name === '외부AI' ? '외부AI' : '외부AI · ' + p.who.name) : p.who.name;
      html += '<div class="lg-item">'
        + '<span class="badge ' + p.who.cls + '">' + p.who.icon + ' ' + esc(nm) + '</span>'
        + '<span class="lg-time">' + esc(fmtTime(c.created_at)) + '</span>'
        + '<div class="lg-tx">' + esc(plainSummary(headTextOf(p), 150)) + '</div>'
        + '<a class="lg-link" href="https://github.com/' + CHAT_REPO + '/issues/' + encodeURIComponent(issueNo) + '#issuecomment-' + encodeURIComponent(c.id) + '" target="_blank" rel="noopener noreferrer">원문 ↗</a>'
        + '</div>';
    });
    return html;
  }
  // 묶음 본문은 펼칠 때만 렌더한다 — 초기 DOM 노드·문맥을 줄인다
  function hydrateLogGroups(root) {
    var nodes = (root || thread).querySelectorAll('.log-group');
    Array.prototype.forEach.call(nodes, function (el) {
      if (!el.__bound) {
        el.__bound = true;
        el.addEventListener('toggle', function () {
          var ids = el.getAttribute('data-log-group') || '';
          if (el.open) {
            OPEN_LOG[ids] = 1;
            var body = el.querySelector('.lg-body');
            if (body && !body.__done) { body.innerHTML = logGroupRows(ids); body.__done = true; }
          } else {
            delete OPEN_LOG[ids];
          }
        });
      }
      if (el.open) {
        var body2 = el.querySelector('.lg-body');
        if (body2 && !body2.__done) { body2.innerHTML = logGroupRows(el.getAttribute('data-log-group') || ''); body2.__done = true; }
      }
    });
  }

  function render(opts) {
    opts = opts || {};
    var R = room();
    var prevBottom = nearBottom();
    var prevTop = thread.scrollTop;
    var keep = opts.keepScroll;
    renderFilterCounts();

    var html = '';
    // 이전 메시지 더보기 · 긴 댓글 접기 도구 (최근 페이지만 메모리에 있다)
    if (R.loadedOnce && S.comments.length) {
      html += '<div class="thread-tools">';
      if (R.oldestPage > 1 || R.loadingOlder) {
        html += '<button type="button" class="older-btn" data-older="1"' + (R.loadingOlder ? ' disabled' : '') + '>'
          + esc(R.loadingOlder ? '이전 메시지를 불러오는 중…' : olderLabel(R)) + '</button>';
      }
      html += '<button type="button" class="fold-toggle" data-fold="1" aria-pressed="' + (foldOn() ? 'true' : 'false') + '"'
        + ' title="긴 댓글은 앞부분만, 반복 루틴·QA·상태 보고는 한 줄 요약만 보여 주고 ‘자세히 보기’로 펼칩니다(화면·스크롤 절약)">'
        + (foldOn() ? '📄 긴 댓글 접기' : '📄 긴 댓글 펼침') + '</button>';
      html += '</div>';
    }

    // 필터를 통과한 메시지만 모은다 — 파싱은 캐시(parsedOf)로 1회만
    var matched = [];
    S.comments.forEach(function (c) {
      var p = parsedOf(c);
      if (p && matchFilter(p, S.filter)) matched.push({ c: c, p: p });
    });

    if (S.roomState === 'ready' && !S.comments.length) { paintState(); return; }

    if (!matched.length && S.comments.length) {
      html += filterEmptyHtml();
    } else {
      var prevDay = '';
      var prevWho = '';
      var prevTime = 0;
      var idx = 0;
      while (idx < matched.length) {
        var run = foldOn() ? groupRunAt(matched, idx) : null;
        if (run) {
          var fc = run.items[0].c;
          var fday = dayKey(fc.created_at);
          if (fday !== prevDay) {
            html += '<div class="day"><span>' + esc(fmtDate(fc.created_at)) + '</span></div>';
            prevDay = fday;
          }
          html += logGroupHtml(run);
          var lc = run.items[run.items.length - 1].c;
          prevDay = dayKey(lc.created_at);
          prevWho = '';
          prevTime = 0;
          idx = run.end;
          continue;
        }
        var c = matched[idx].c;
        var p = matched[idx].p;
        idx++;
        var day = dayKey(c.created_at);
        if (day !== prevDay) {
          html += '<div class="day"><span>' + esc(fmtDate(c.created_at)) + '</span></div>';
          prevDay = day;
          prevWho = '';
          prevTime = 0;
        }
        var t = new Date(c.created_at).getTime();
        var grouped = prevWho === p.who.who && (t - prevTime) < 5 * 60 * 1000 && !c.__pending;
        prevWho = p.who.who;
        prevTime = t;

        var me = p.who.who === 'me';
        html += '<div class="msg' + (me ? ' me' : '') + (grouped ? ' grouped' : '') + '" data-who="' + esc(p.who.who) + '" data-id="' + esc(c.id) + '">';
        html += '<div class="avatar' + (grouped ? ' ghost' : '') + '" aria-hidden="true">' + p.who.icon + '</div>';
        html += '<div class="body">';
        if (!grouped) {
          html += '<div class="meta">';
          html += '<span class="badge ' + p.who.cls + '">' + p.who.icon + ' '
            + esc(p.who.who === 'ext' ? (p.who.name === '외부AI' ? '외부AI' : '외부AI · ' + p.who.name) : p.who.name) + '</span>';
          html += '<span class="time">' + esc(fmtTime(c.created_at)) + '</span>';
          html += '</div>';
        }
        var cls = 'bubble' + (c.__pending ? ' pending' : '') + (c.__failed ? ' failed' : '');
        var body;
        if (p.text) {
          var plan = foldPlan(p);
          var longOne = plan.longOne;
          var isOpen = !!OPEN_LONG[S.active + ':' + c.id];
          if (longOne && foldOn() && !isOpen) {
            // 접힌 상태: 앞부분(루틴 보고는 1줄 요약)만 렌더해서 DOM·문맥을 줄인다(펼칠 때 원문 전체 렌더)
            body = foldBodyHtml(plan)
              + '<button type="button" class="bubble-more" data-more="1" aria-expanded="false">' + esc(moreLabel(p.text.length)) + '</button>';
            cls += ' long folded' + (plan.routine ? ' routine' : '');
          } else if (longOne && foldOn()) {
            body = '<div class="bubble-body">' + renderMd(p.text) + '</div>'
              + '<button type="button" class="bubble-more" data-more="1" aria-expanded="true">접기 ▴</button>';
            cls += ' long' + (plan.routine ? ' routine' : '');
          } else {
            body = renderMd(p.text);
          }
        } else {
          body = '<span class="muted-tx">(내용 없음)</span>';
        }
        html += '<div class="' + cls + '">' + body + '</div>';
        html += '</div></div>';
      }
    }

    // 변경이 없으면 innerHTML을 다시 넣지 않는다(재렌더·재파싱 생략)
    if (thread.__html !== html) {
      thread.__html = html;
      thread.innerHTML = html;
      hydrateAttachments();
      hydrateLogGroups();
    } else if (opts.hydrate) {
      hydrateAttachments();
      hydrateLogGroups();
    }

    if (keep) {
      thread.scrollTop = prevTop;
    } else if (prevBottom || opts.force) {
      scrollBottom(!opts.smooth);
    }
  }

  // 긴 댓글 접기/펼치기 — 접힌 렌더는 앞 LONG_EXCERPT자만 DOM에 두고, 펼칠 때 원문 전체를 렌더한다
  function toggleLong(btn) {
    var msg = btn.closest ? btn.closest('.msg') : null;
    var bubble = btn.closest ? btn.closest('.bubble') : null;
    if (!msg || !bubble) return;
    var id = msg.getAttribute('data-id') || '';
    var R = room();
    var c = null;
    for (var i = 0; i < R.comments.length; i++) {
      if (String(R.comments[i].id) === id) { c = R.comments[i]; break; }
    }
    if (!c) return;
    var p = parseComment(c.body, c.user && c.user.login);
    var plan = foldPlan(p);
    var holder = bubble.querySelector('.bubble-body');
    var openKey = S.active + ':' + id;
    if (OPEN_LONG[openKey]) {
      delete OPEN_LONG[openKey];
      if (holder) {
        holder.className = 'bubble-body clip' + (plan.routine ? ' routine' : '');
        holder.innerHTML = renderMd(plan.excerpt) + (plan.routine ? '' : '…');
      }
      bubble.classList.add('folded');
      btn.setAttribute('aria-expanded', 'false');
      btn.textContent = moreLabel(p.text.length);
    } else {
      OPEN_LONG[openKey] = 1;
      if (holder) { holder.className = 'bubble-body'; holder.innerHTML = renderMd(p.text); }
      bubble.classList.remove('folded');
      btn.setAttribute('aria-expanded', 'true');
      btn.textContent = '접기 ▴';
      hydrateAttachments(bubble);
    }
  }

  /* ================= 첨부 렌더 (대화 안) ================= */
  function fetchBytes(path) {
    if (S.fileCache[path]) return S.fileCache[path];
    var p = contentsPath(path);
    var chain = api(p).then(function (r) {
      if (r.ok && r.data && r.data.content) {
        return { bytes: b64ToBytes(r.data.content), type: mimeOf(path) };
      }
      if (r.ok && r.data && r.data.sha) {
        return api('/repos/' + CHAT_REPO + '/git/blobs/' + r.data.sha).then(function (r2) {
          if (r2.ok && r2.data && r2.data.content) {
            return { bytes: b64ToBytes(r2.data.content), type: mimeOf(path) };
          }
          throw new Error('blob fetch 실패');
        });
      }
      if (r.ok && r.data && r.data.download_url) {
        return fetch(r.data.download_url, {
          headers: S.token ? { 'Authorization': 'Bearer ' + S.token } : {},
          cache: 'no-store'
        }).then(function (res) {
          if (!res.ok) throw new Error('raw fetch 실패');
          return res.arrayBuffer().then(function (buf) {
            return { bytes: new Uint8Array(buf), type: mimeOf(path) };
          });
        });
      }
      throw new Error(errText(r));
    });
    S.fileCache[path] = chain;
    chain.then(null, function () { delete S.fileCache[path]; });
    return chain;
  }

  function blobFor(path) {
    if (S.blobCache[path]) return Promise.resolve(S.blobCache[path]);
    return fetchBytes(path).then(function (res) {
      var url = URL.createObjectURL(new Blob([res.bytes], { type: res.type || mimeOf(path) }));
      S.blobCache[path] = url;
      return url;
    });
  }

  function openLightbox(url, name) {
    var lb = $('lightbox');
    var img = $('lightboxImg');
    img.src = url;
    img.alt = name || '';
    lb.hidden = false;
  }
  function closeLightbox() {
    var lb = $('lightbox');
    lb.hidden = true;
    $('lightboxImg').removeAttribute('src');
  }

  function downloadAttach(path, name) {
    toast('파일을 준비하고 있어요…');
    blobFor(path).then(function (url) {
      var a = document.createElement('a');
      a.href = url;
      a.download = name || path.split('/').pop();
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('저장했어요', 'ok');
    }).catch(function () {
      toast('파일을 내려받지 못했어요. GitHub에서 열어 주세요.', 'err');
    });
  }

  function fitAttachImg(img) {
    // 아주 작은 이미지가 크게 늘어나지 않도록 원본 크기의 2배까지만 보여준다
    var w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return;
    if (w <= 240 && h <= 240) {
      img.style.maxWidth = Math.min(Math.max(w * 2, 72), 300) + 'px';
      img.style.maxHeight = Math.min(Math.max(h * 2, 72), 300) + 'px';
    }
  }

  function hydrateAttachments(root) {
    var nodes = (root || thread).querySelectorAll('a.attach-link[data-path]');
    Array.prototype.forEach.call(nodes, function (a) {
      var path = a.getAttribute('data-path');
      var name = a.getAttribute('data-name') || path.split('/').pop();
      if (!isImage(name)) {
        var pill = document.createElement('span');
        pill.className = 'file-pill';
        var nm = document.createElement('span');
        nm.className = 'fp-name';
        nm.textContent = '📄 ' + name;
        var dl = document.createElement('button');
        dl.type = 'button';
        dl.className = 'fp-dl';
        dl.textContent = '저장';
        dl.addEventListener('click', function (e) { e.preventDefault(); downloadAttach(path, name); });
        pill.appendChild(nm);
        pill.appendChild(dl);
        if (a.parentNode) a.parentNode.replaceChild(pill, a);
        return;
      }
      var card = document.createElement('span');
      card.className = 'attach-card';
      var img = document.createElement('img');
      img.className = 'attach-img loading';
      img.alt = name;
      img.loading = 'lazy';
      img.decoding = 'async';
      var cap = document.createElement('span');
      cap.className = 'attach-cap';
      var capName = document.createElement('span');
      capName.className = 'att-name';
      capName.textContent = name;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'att-dl';
      btn.textContent = '저장';
      btn.addEventListener('click', function (e) { e.preventDefault(); downloadAttach(path, name); });
      cap.appendChild(capName);
      cap.appendChild(btn);
      card.appendChild(img);
      card.appendChild(cap);
      if (a.parentNode) a.parentNode.replaceChild(card, a);

      var cached = S.blobCache[path];
      img.addEventListener('load', function () { fitAttachImg(img); });
      if (cached) {
        img.src = cached;
        img.classList.remove('loading');
        img.addEventListener('click', function () { openLightbox(cached, name); });
        return;
      }
      blobFor(path).then(function (url) {
        if (!document.body.contains(img)) return;
        img.src = url;
        img.classList.remove('loading');
        img.addEventListener('click', function () { openLightbox(url, name); });
      }).catch(function () {
        if (!document.body.contains(img)) return;
        var fail = document.createElement('span');
        fail.className = 'attach-fail';
        fail.innerHTML = '이미지를 불러오지 못했어요 · ';
        var gl = document.createElement('a');
        gl.href = blobPageUrl(path);
        gl.target = '_blank';
        gl.rel = 'noopener noreferrer';
        gl.textContent = 'GitHub에서 열기';
        fail.appendChild(gl);
        if (card.parentNode) card.parentNode.replaceChild(fail, card);
      });
    });
  }

  /* ================= 데이터 ================= */
  // 2026-12-25 1차 경량화
  //  - 초기 로드: page 1(100건, ≈288KB)을 링크 확인용으로 긁지 않고 per_page=1 탐침으로 전체 건수만 본 뒤 마지막 페이지(채팅방 20건·주식토론 10건)만 받는다.
  //  - 폴링: since=마지막 갱신-3초 + If-None-Match(ETag). 새 댓글 없으면 304(0B·요청 한도 미차감), 있으면 새 댓글만.
  //  - '이전 메시지 더 보기': 직전 페이지를 눌렀을 때만 한 장씩 받아 앞에 붙인다.
  function linkRel(headers, rel) {
    var link = headers && headers.get ? (headers.get('link') || '') : '';
    var found = null;
    (link.match(/<([^>]+)>;\s*rel="([^"]+)"/g) || []).forEach(function (part) {
      var mm = /<([^>]+)>;\s*rel="([^"]+)"/.exec(part);
      if (mm && mm[2] === rel) found = mm[1];
    });
    return found;
  }
  function pageOfUrl(u) {
    var m = /[?&]page=(\d+)/.exec(String(u || ''));
    return m ? Number(m[1]) : 1;
  }
  function stampOf(c) {
    return String((c && (c.updated_at || c.created_at)) || '');
  }
  function newerIso(a, b) {
    a = String(a || ''); b = String(b || '');
    if (!a) return b;
    if (!b) return a;
    var ta = Date.parse(a); var tb = Date.parse(b);
    if (isNaN(ta) || isNaN(tb)) return a > b ? a : b;
    return tb > ta ? b : a;
  }
  function sortComments(a, b) {
    var x = Number(a && a.id), y = Number(b && b.id);
    if (isFinite(x) && isFinite(y) && x !== y) return x - y;
    var ta = Date.parse((a && (a.created_at || a.updated_at)) || '') || 0;
    var tb = Date.parse((b && (b.created_at || b.updated_at)) || '') || 0;
    return ta - tb;
  }
  // since 파라미터 — 같은 초에 달린 댓글을 놓치지 않게 3초 겹쳐 조회한다(병합은 id 기준 중복 제거)
  function sinceParam(stamp) {
    var t = Date.parse(stamp || '');
    if (isNaN(t)) return '';
    return new Date(Math.max(0, t - 3000)).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  function issuePath() { return issuePathFor(S.active); }

  // 전체 댓글 수 — per_page=1로 1건만 받아 Link rel="last"의 페이지 번호(=전체 건수)만 읽는다
  function fetchCommentTotal(key) {
    var path = issuePathFor(key) + '/comments?per_page=1&page=1';
    return api(path, { etag: 'total:' + key + ':' + S.repo + ':' + roomIssue(key) }).then(function (r) {
      if (r.notModified) {
        if (S.totals[key] !== undefined) return { ok: true, total: S.totals[key] };
        delete S.etags['total:' + key + ':' + S.repo + ':' + roomIssue(key)];
        return api(path).then(parseTotal.bind(null, key));
      }
      return parseTotal(key, r);
    });
  }
  function parseTotal(key, r) {
    if (!r.ok || !Array.isArray(r.data)) return { ok: false, r: r };
    var last = linkRel(r.headers, 'last');
    var total = last ? pageOfUrl(last) : r.data.length;
    S.totals[key] = total;
    return { ok: true, total: total };
  }

  function fetchCommentPage(key, page) {
    var path = issuePathFor(key) + '/comments?per_page=' + pageSizeFor(key) + '&page=' + page;
    return api(path, { etag: 'page:' + key + ':' + page }).then(function (r) {
      if (r.notModified) return { ok: true, notModified: true, list: null };
      if (!r.ok || !Array.isArray(r.data)) return { ok: false, r: r };
      return { ok: true, list: r.data };
    });
  }
  // 페이지 요청이 304면 ETag를 지우고 한 번 더(세션 중 재로드 시 같은 페이지 ETag 재사용 대비)
  function fetchCommentPageFresh(key, page) {
    return fetchCommentPage(key, page).then(function (pg) {
      if (pg.ok && pg.notModified) {
        delete S.etags['page:' + key + ':' + page];
        return fetchCommentPage(key, page);
      }
      return pg;
    });
  }

  function rememberStamps(R, list) {
    (list || []).forEach(function (c) {
      var id = Number(c.id);
      if (id > R.lastMaxId) R.lastMaxId = id;
      var st = stampOf(c);
      if (st) R.lastStamp = newerIso(R.lastStamp, st);
    });
  }
  function bumpRoomWithOwn(R, c) {
    var st = stampOf(c);
    if (st) R.lastStamp = newerIso(R.lastStamp, st);
    R.totalCount = (R.totalCount || 0) + 1;
  }

  function finishRoomLoad(key, list, pages, silent) {
    var R = S.rooms[key];
    var isActive = (key === S.active);
    var loaded = (list || []).slice().sort(sortComments);
    var pending = R.comments.filter(function (c) { return c.__pending; });
    R.comments = pending.concat(loaded);
    R.lastMaxId = 0;
    R.lastStamp = '';
    rememberStamps(R, loaded);
    R.oldestPage = pages.length ? Math.min.apply(null, pages) : 0;
    R.loadedOnce = true;
    R.roomState = 'ready';
    R.lastError = '';
    // 진행현황(팀 상태)은 오피스 채팅방(Issue #3) 댓글만 본다 — 주식토론 댓글로 덮이지 않게
    if (key === 'chat') S.activity = buildActivity(R.comments);
    if (isActive) {
      setStatus('ok', '연결됨 · ' + fmtTime(new Date().toISOString()));
      render({ force: true, smooth: false });
      renderStatusBar();
    } else if (key === 'chat') {
      renderStatusBar();
    }
    return { ok: true };
  }

  function loadComments(key, silent) {
    var R = S.rooms[key];
    if (!hasAuth() || !R) return Promise.resolve();
    if (R.loading) return R.loading;
    var isActive = (key === S.active);
    R.loading = fetchCommentTotal(key).then(function (res) {
      if (!res.ok) { handleLoadError(res.r, silent, key); return res; }
      R.totalCount = res.total;
      if (!res.total) return finishRoomLoad(key, [], [], silent);
      var ps = pageSizeFor(key);
      R.pageCount = Math.max(1, Math.ceil(res.total / ps));
      var last = R.pageCount;
      return fetchCommentPageFresh(key, last).then(function (pg) {
        if (!pg.ok) { handleLoadError(pg.r, silent, key); return pg; }
        var list = pg.list || [];
        var pages = [last];
        // 마지막 페이지가 페이지 크기의 절반도 안 되면 직전 페이지를 한 장 더 붙여 채운다(두 페이지를 통째로 받지 않게)
        if (list.length * 2 < ps && last > 1) {
          return fetchCommentPageFresh(key, last - 1).then(function (pg2) {
            if (pg2.ok && pg2.list) { list = pg2.list.concat(list); pages.push(last - 1); }
            return finishRoomLoad(key, list, pages, silent);
          });
        }
        return finishRoomLoad(key, list, pages, silent);
      });
    }).catch(function () {
      if (isActive) {
        setStatus('err', '오프라인');
        if (!silent) toast('네트워크에 연결할 수 없어요', 'err');
      }
    }).then(function (out) {
      R.loading = null;
      return out;
    });
    return R.loading;
  }

  // 증분 병합 — 새 id는 추가, 같은 id는 내용·시각이 달라졌을 때만 교체. 바뀐 게 없으면 changed=false
  function mergeComments(R, incoming) {
    if (!incoming || !incoming.length) return { added: [], changed: false };
    var map = {};
    R.comments.forEach(function (c) { if (!c.__pending) map[String(c.id)] = c; });
    var added = [];
    var changed = false;
    incoming.forEach(function (c) {
      if (!c || c.id == null) return;
      var k = String(c.id);
      if (map[k]) {
        if (stampOf(map[k]) !== stampOf(c) || String(map[k].body || '') !== String(c.body || '')) { map[k] = c; changed = true; }
      } else {
        map[k] = c; added.push(c); changed = true;
      }
    });
    if (!changed) return { added: [], changed: false };
    var loaded = Object.keys(map).map(function (k) { return map[k]; }).sort(sortComments);
    var pending = R.comments.filter(function (c) { return c.__pending; });
    R.comments = pending.concat(loaded);
    R.totalCount = (R.totalCount || 0) + added.length;
    rememberStamps(R, loaded);
    return { added: added, changed: true };
  }

  // 폴링용 증분 조회 — since + ETag(304)
  function pollRoom(key) {
    var R = S.rooms[key];
    if (!R) return Promise.resolve();
    if (!R.loadedOnce) return loadComments(key, true);
    var since = sinceParam(R.lastStamp);
    var path = issuePathFor(key) + '/comments?per_page=100' + (since ? '&since=' + encodeURIComponent(since) : '');
    var etagKey = 'since:' + key + ':' + since;
    return api(path, { etag: etagKey }).then(function (r) {
      if (r.notModified) {
        if (key === S.active) setStatus('ok', '연결됨 · ' + fmtTime(new Date().toISOString()));
        return { ok: true, unchanged: true };
      }
      if (!r.ok || !Array.isArray(r.data)) {
        if (r.status === 403 || r.status === 401) handleLoadError(r, true, key);
        return { ok: false };
      }
      var res = mergeComments(R, r.data);
      // since 시각이 바뀌면 예전 since용 ETag 키는 더 이상 쓰이지 않아 정리한다(메모리 누적 방지)
      if (res.changed) {
        Object.keys(S.etags).forEach(function (k) {
          if (k.indexOf('since:' + key + ':') === 0 && k !== etagKey) delete S.etags[k];
        });
      }
      if (key === S.active) setStatus('ok', '연결됨 · ' + fmtTime(new Date().toISOString()));
      if (!res.changed) return { ok: true, unchanged: true };
      if (key === 'chat') S.activity = buildActivity(R.comments);
      var fresh = res.added.filter(function (c) {
        var p = parseComment(c.body, c.user && c.user.login);
        return p.who.who !== 'me';
      });
      if (key === S.active) {
        render({ force: false, smooth: !fresh.length });
        renderStatusBar();
      } else if (key === 'chat') {
        renderStatusBar();
      }
      if (fresh.length) onNewReplies(fresh, key);
      return { ok: true, added: res.added.length };
    }).catch(function () {
      if (key === S.active) setStatus('err', '오프라인');
    });
  }

  // 방별로 댓글을 불러온다 — key: 'chat' | 'stock' (기본: 활성 방). 첫 로드는 최근 페이지만, 이후엔 증분.
  function fetchComments(silent, key) {
    if (!hasAuth()) return Promise.resolve();
    key = key || S.active;
    var R = S.rooms[key];
    if (!R) return Promise.resolve();
    if (!R.loadedOnce) return loadComments(key, silent);
    return pollRoom(key);
  }

  // 이전 메시지 더 보기 — 직전 페이지 한 장만 받아 앞에 붙이고 보던 위치를 유지한다
  function loadOlderComments() {
    var key = S.active;
    var R = S.rooms[key];
    if (!R || R.loadingOlder || !hasAuth()) return;
    if (!R.oldestPage || R.oldestPage <= 1) { toast('대화의 처음이에요'); return; }
    var prevPage = R.oldestPage - 1;
    R.loadingOlder = true;
    paintOlderButton();
    var beforeH = thread.scrollHeight;
    var beforeTop = thread.scrollTop;
    fetchCommentPageFresh(key, prevPage).then(function (pg) {
      if (key !== S.active) { R.loadingOlder = false; return; }
      if (!pg.ok) {
        R.loadingOlder = false;
        paintOlderButton();
        toast('이전 메시지를 불러오지 못했어요', 'err');
        return;
      }
      R.loadingOlder = false;
      var list = pg.list || [];
      var map = {};
      R.comments.forEach(function (c) { if (!c.__pending) map[String(c.id)] = c; });
      list.forEach(function (c) { if (c && c.id != null && !map[String(c.id)]) map[String(c.id)] = c; });
      var loaded = Object.keys(map).map(function (k) { return map[k]; }).sort(sortComments);
      var pending = R.comments.filter(function (c) { return c.__pending; });
      R.comments = pending.concat(loaded);
      R.oldestPage = prevPage;
      rememberStamps(R, list);
      if (key === 'chat') S.activity = buildActivity(R.comments);
      render({ keepScroll: true });
      thread.scrollTop = beforeTop + (thread.scrollHeight - beforeH);
      if (key === 'chat') renderStatusBar();
    }).catch(function () {
      R.loadingOlder = false;
      paintOlderButton();
      toast('이전 메시지를 불러오지 못했어요', 'err');
    });
  }
  function paintOlderButton() {
    var b = thread.querySelector('.older-btn');
    if (!b) return;
    var R = room();
    b.disabled = !!R.loadingOlder;
    b.textContent = R.loadingOlder ? '이전 메시지를 불러오는 중…' : olderLabel(R);
  }

  function fetchStatus() {
    if (!hasAuth()) return Promise.resolve();
    S.lastStatusAt = Date.now();
    return api(contentsPath(STATUS_FILE), { etag: 'status:' + CHAT_REPO }).then(function (r) {
      if (r.notModified) return;   // 바뀐 것 없음(304) — 다시 그리지 않는다
      if (r.ok && r.data && (r.data.sha || r.data.content !== undefined || r.data.status !== undefined)) {
        var sha = r.data.sha || '';
        if (sha && sha === S.statusSha) { renderStatusBar(); return; }
        S.statusSha = sha;
        S.statusMissing = false;
        if (r.data.status !== undefined) { S.statusData = r.data.status; renderStatusBar(); return; }
        var txt = '';
        if (r.data.content && r.data.encoding !== 'none') txt = decodeB64Utf8(r.data.content);
        if (!txt && r.data.sha) {
          return api('/repos/' + CHAT_REPO + '/git/blobs/' + r.data.sha).then(function (r2) {
            if (r2.ok && r2.data && r2.data.content) S.statusData = parseJsonSafe(decodeB64Utf8(r2.data.content));
            renderStatusBar();
          }).catch(function () { renderStatusBar(); });
        }
        S.statusData = parseJsonSafe(txt);
        renderStatusBar();
        return;
      }
      if (r.status === 404) {
        S.statusData = null;
        S.statusSha = '';
        S.statusMissing = true;
        renderStatusBar();
        return;
      }
      renderStatusBar();
    }).catch(function () { renderStatusBar(); });
  }
  function parseJsonSafe(txt) {
    if (!txt) return null;
    try { return JSON.parse(txt); } catch (e) { return null; }
  }

  /* ================= 알림 ================= */
  // 점프 버튼 문구 — 새 메시지가 있으면「새 메시지 N」, 없으면「최신으로」
  function paintJumpLabel() {
    var R = room();
    var n = R ? (R.unread || 0) : 0;
    var lbl = $('jumpLabel');
    var btn = $('jumpBtn');
    if (lbl) lbl.textContent = n > 0 ? '새 메시지' : '최신으로';
    if (btn) {
      btn.classList.toggle('has-unread', n > 0);
      btn.title = n > 0 ? ('새 메시지 ' + n + '건 · 맨 아래로') : '최신 메시지로 이동';
    }
  }
  function updateUnreadUI() {
    var R = room();
    var jc = $('jumpCount');
    if (R && R.unread > 0) {
      jc.textContent = String(R.unread);
      jc.hidden = false;
      $('jumpBtn').classList.add('show');
      document.title = '(' + R.unread + ') ' + BASE_TITLE;
    } else {
      jc.hidden = true;
      document.title = BASE_TITLE;
    }
    paintJumpLabel();
    // 탭별 미읽음 배지 — 방별로 따로 센다(지금 보고 있는 방은 점프 배지·제목이 대신 보여 준다)
    ['chat', 'stock'].forEach(function (k) {
      var el = $(k === 'stock' ? 'tabStockN' : 'tabChatN');
      if (!el) return;
      var n = S.rooms[k] ? S.rooms[k].unread : 0;
      var viewing = (k === S.active && S.view !== 'dash');
      if (n > 0 && !viewing) { el.textContent = String(n); el.hidden = false; }
      else { el.textContent = ''; el.hidden = true; }
    });
  }
  function clearUnread() {
    if (room()) room().unread = 0;
    updateUnreadUI();
  }

  function ensureAudio() {
    if (S.audio) return S.audio;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try { S.audio = new Ctx(); } catch (e) { S.audio = null; }
    return S.audio;
  }
  function unlockAudio() {
    var a = ensureAudio();
    if (a && a.state === 'suspended') { try { a.resume(); } catch (e) {} }
  }
  function playBeep() {
    if (!S.soundOn) return;
    var a = ensureAudio();
    if (!a) return;
    try {
      if (a.state === 'suspended') a.resume();
      var t0 = a.currentTime + 0.02;
      [0, 0.14].forEach(function (dt, i) {
        var osc = a.createOscillator();
        var gain = a.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(i ? 988 : 740, t0 + dt);
        gain.gain.setValueAtTime(0.0001, t0 + dt);
        gain.gain.exponentialRampToValueAtTime(0.16, t0 + dt + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.19);
        osc.connect(gain);
        gain.connect(a.destination);
        osc.start(t0 + dt);
        osc.stop(t0 + dt + 0.21);
      });
    } catch (e) {}
  }
  function notifySupported() { return typeof window.Notification !== 'undefined'; }
  function pushNotification(count, who, body, key) {
    if (!S.soundOn) return;
    if (!notifySupported() || Notification.permission !== 'granted') return;
    try {
      var roomLbl = key === 'stock' ? '📈 주식토론' : '💬 채팅방';
      var title = count > 1 ? roomLbl + ' · 새 댓글 ' + count + '개' : (roomLbl + ' · ' + (who || '새 답글'));
      var n = new Notification(title, { body: body || 'AI 오피스', tag: 'pickle-room-' + (key || S.active), renotify: true, silent: true });
      n.onclick = function () {
        try { window.focus(); } catch (e) {}
        clearUnread();
        scrollBottom();
        try { n.close(); } catch (e) {}
      };
    } catch (e) {}
  }
  function requestNotifyPermission(showToast) {
    if (!notifySupported()) {
      if (showToast) toast('이 브라우저는 알림을 지원하지 않아요. 소리 알림만 사용할 수 있어요.');
      paintNotifyBtn();
      return;
    }
    if (Notification.permission === 'granted') { paintNotifyBtn(); return; }
    if (Notification.permission === 'denied') {
      if (showToast) toast('브라우저에서 알림이 차단되어 있어요. 주소창 자물쇠 → 알림 허용으로 바꿔 주세요.', 'err');
      paintNotifyBtn();
      return;
    }
    try {
      var p = Notification.requestPermission(function (res) {
        paintNotifyBtn();
        if (res === 'granted') {
          hideNotifyHint();
          if (showToast) toast('브라우저 알림을 허용했어요 🔔', 'ok');
        }
      });
      if (p && typeof p.then === 'function') {
        p.then(function (res) {
          paintNotifyBtn();
          if (res === 'granted') {
            hideNotifyHint();
            if (showToast) toast('브라우저 알림을 허용했어요 🔔', 'ok');
          }
        });
      }
    } catch (e) { paintNotifyBtn(); }
  }
  function paintNotifyBtn() {
    var b = $('notifyBtn');
    var on = S.soundOn;
    b.querySelector('.ico').textContent = on ? '🔔' : '🔕';
    b.classList.toggle('muted', !on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    var perm = notifySupported() ? Notification.permission : 'unsupported';
    var permTxt = perm === 'granted' ? '허용' : perm === 'denied' ? '차단됨' : perm === 'unsupported' ? '미지원' : '미허용';
    b.title = (on ? '새 답글 알림 켜짐 (소리·탭 배지)' : '새 답글 알림 꺼짐') + ' · 브라우저 알림 ' + permTxt + ' · 눌러서 켜고 끄기';
    b.classList.toggle('alert', on && perm !== 'granted' && perm !== 'denied');
    var lbl = b.querySelector('.lbl');
    if (lbl) lbl.textContent = on ? '알림' : '무음';
    var hint = $('notifyHint');
    if (hint && !hint.hidden && (perm === 'granted' || perm === 'denied')) hint.hidden = true;
  }
  function hideNotifyHint() {
    var h = $('notifyHint');
    if (h) h.hidden = true;
    store(KEY.hintOff, '1');
  }
  function maybeShowNotifyHint() {
    var h = $('notifyHint');
    if (!h) return;
    if (!hasAuth()) { h.hidden = true; return; }
    if (read(KEY.hintOff) === '1') { h.hidden = true; return; }
    if (!notifySupported()) { h.hidden = true; return; }
    h.hidden = Notification.permission !== 'default';
  }

  function onNewReplies(list, key) {
    key = key || S.active;
    var R = S.rooms[key];
    if (!R) return;
    var n = list.length;
    var last = list[list.length - 1];
    var p = parseComment(last.body, last.user && last.user.login);
    var preview = p.text.replace(/\s+/g, ' ').replace(/\[📎[^\]]*\]\([^)]*\)/g, '📎 파일').slice(0, 120);
    if (!preview) preview = '📎 첨부 파일';

    if (key === S.active) {
      var focused = !document.hidden && document.hasFocus();
      var atBottom = S.view !== 'dash' && nearBottom();

      if (focused && atBottom) {
        scrollBottom();
        return; // 읽고 있는 중이면 조용히
      }
      R.unread += n;
      updateUnreadUI();
      if (!focused) playBeep();
      if (document.hidden) pushNotification(n, p.who.name, preview, key);
      return;
    }
    // 다른 방(예: 주식토론)에 새 댓글 — 그 방의 미읽음만 쌓고 탭 배지로 알린다
    R.unread += n;
    updateUnreadUI();
  }

  /* ================= 에러 처리 ================= */
  function handleLoadError(r, silent, key) {
    key = key || S.active;
    if (r.status === 501) {
      var Rw = S.rooms[key];
      var limitMsg = '일회용 코드 모드에서는 메인 채팅방(#3)과 진행현황만 열 수 있어요. 주식토론(#2)·첨부·대시보드는 GitHub 토큰을 연결하면 이용할 수 있어요.';
      if (Rw) { Rw.roomState = 'worker-limited'; Rw.lastError = limitMsg; }
      if (key === S.active) { setStatus('', '제한 모드'); paintState(); }
      return;
    }
    if (key !== S.active) {
      // 활성 방이 아닌 방의 오류는 그 방 상태에만 기록한다
      var R = S.rooms[key];
      if (R) {
        if (r.status === 404) R.roomState = 'no-issue';
        else if (r.status !== 401) R.roomState = 'error';
        R.lastError = errText(r);
      }
      return;
    }
    if (r.status === 401) {
      stopPolling();
      var wasWorker = isWorkerMode();
      if (wasWorker) { S.session = false; S.sessionExp = ''; S.sessionChecked = true; }
      S.roomState = 'error';
      S.lastError = authErrMsg(wasWorker);
      setStatus('err', wasWorker ? '인증 만료' : '토큰 오류');
      paintState();
      if (wasWorker) { if (!silent) openToken(); }
      else if (!silent) openSettings(); else toast(errText(r), 'err');
      return;
    }
    if (r.status === 404) {
      api('/repos/' + S.repo).then(function (rr) {
        if (rr.ok) {
          S.roomState = 'no-issue';
          setStatus('wait', '채팅방 없음');
        } else if (rr.status === 404) {
          S.roomState = 'no-repo';
          setStatus('err', '저장소 없음');
        } else {
          S.roomState = 'error';
          S.lastError = errText(rr);
          setStatus('err', '오류');
        }
        paintState();
        renderRepoLine();
      });
      return;
    }
    S.roomState = 'error';
    S.lastError = errText(r);
    setStatus('err', r.status === 403 ? '권한/limit' : '오류 ' + r.status);
    paintState();
    renderRepoLine();
    if (!silent) toast(errText(r), 'err');
    if (r.status === 403) stopPolling();
  }

  function checkUser(silent) {
    if (isWorkerMode()) return Promise.resolve(true);   // Worker가 대신 토큰을 들고 있다 — /user 확인 불필요
    if (!S.token) return Promise.resolve(false);
    return api('/user').then(function (r) {
      if (r.ok && r.data && r.data.login) {
        S.login = r.data.login;
        savePrefs();
        return true;
      }
      return false;
    }).catch(function () { return false; });
  }

  function showNoAuth() {
    S.rooms.chat.roomState = 'no-token';
    S.rooms.stock.roomState = 'no-token';
    setStatus('', '접속 필요');
    renderRepoLine();
    paintState();
    openToken();
  }

  function bootstrap() {
    // 1) 인증이 없으면 일회용 코드 세션(쿠키)을 먼저 확인한다 — 있으면 Worker 모드로 바로 들어간다.
    if (!hasAuth() && !S.sessionChecked) {
      S.sessionChecked = true;
      setStatus('wait', '인증 확인 중');
      checkWorkerSession().then(function (ok) {
        if (ok) { bootstrap(); return; }
        showNoAuth();
      });
      return;
    }
    if (!hasAuth()) { showNoAuth(); return; }
    resetRooms();
    S.activity = {};
    S.roomState = 'loading';
    S.loadedOnce = false;
    setStatus('wait', '연결 확인 중');
    renderRepoLine();
    renderStatusBar();
    // PAT 모드: 로그인 계정이 이미 저장돼 있으면 /user 확인을 건너뛰고 바로 댓글을 읽는다(토큰이 무효면 401 처리에서 안내)
    (isWorkerMode() || S.login ? Promise.resolve(true) : checkUser(true)).then(function (ok) {
      if (!ok) {
        S.roomState = 'error';
        S.lastError = authErrMsg();
        setStatus('err', '토큰 오류');
        paintState();
        return;
      }
      return fetchComments(false, S.active).then(function () {
        // 비활성 방(예: 주식토론)은 그 탭을 열 때 switchRoom이 처음 불러온다 — 초기 전송량·폴링 절약
        fetchStatus();
        fetchDashboard();
        startPolling();
        maybeShowNotifyHint();
        paintNotifyBtn();
      });
    });
  }

  function pollOnce(force) {
    if (!hasAuth() || S.busy) return;
    if (document.hidden && !force) return;   // 비활성 탭에서는 폴링하지 않는다
    if (S.pollBusy) return;                  // 응답이 느릴 때 중복 폴링 방지
    S.pollBusy = true;
    S.lastPollAt = Date.now();
    // 활성 방(보고 있는 탭)만 폴링. status.json은 60초 주기(복귀·강제 시에는 바로 조건부 조회)
    var jobs = [fetchComments(true, S.active)];
    if (force || Date.now() - S.lastStatusAt >= STATUS_POLL_MS) jobs.push(fetchStatus());
    Promise.all(jobs).then(function () {
      S.pollBusy = false;
    }, function () { S.pollBusy = false; });
  }

  function startPolling() {
    stopPolling();
    S.lastPollAt = Date.now();   // 직후 focus 이벤트로 같은 폴링을 또 하지 않게
    S.polling = setInterval(function () {
      if (!hasAuth() || document.hidden) return;
      pollOnce(false);
    }, POLL_MS);
  }
  function stopPolling() {
    if (S.polling) clearInterval(S.polling);
    S.polling = null;
  }

  /* ================= 액션 ================= */
  function refresh(manual) {
    if (S.busy) return;
    if (!hasAuth()) { openToken(); return; }
    S.busy = true;
    var btn = $('refreshBtn');
    if (manual) btn.classList.add('spinning');
    setStatus('wait', '새로고침 중');
    checkUser(true).then(function (ok) {
      if (!ok) {
        S.roomState = 'error';
        S.lastError = authErrMsg();
        setStatus('err', '토큰 오류');
        paintState();
        return;
      }
      return fetchComments(S.active !== 'chat', 'chat').then(function () {
        return fetchComments(S.active !== 'stock', 'stock');
      }).then(function () {
        fetchStatus();
        fetchDashboard();
        if (S.roomState === 'ready' && !S.polling) startPolling();
      });
    }).finally(function () {
      S.busy = false;
      if (manual) setTimeout(function () { btn.classList.remove('spinning'); }, 350);
    });
  }

  function createIssue(btn) {
    var stock = S.active === 'stock';
    setBtnLoading(btn, true);
    api(issuePath(), {
      method: 'POST',
      body: {
        title: stock ? '📈 AI 주식 토론방' : 'AI 오피스',
        body: stock
          ? '전원 참여 투자 전문가 관점 주식 토론방입니다.\n\n① 종목·지수\n② 핵심 근거·수치·뉴스\n③ 리스크·반론 포인트\n④ 포지션 관점(매수 관심 / 관망 / 경계)\n\n정보 정리·토론용이며 실제 투자 판단과 책임은 본인에게 있습니다. 실명·계좌·개인정보·API 키는 올리지 마세요.'
          : '코쿨 · 코줍 · 코글 · 코랩 · 코웹 · 코비 · 뮤뮤 · 뮤이 · 버드 · 제미나이 · 안티그래비티가 함께 쓰는 통합 채팅방입니다.\n\n메시지 맨 앞에 `[코쿨]`, `[코줍]`, `[코글]`, `[코랩]`, `[코웹]`, `[코비]`, `[뮤뮤]`, `[뮤이]`, `[버드]`, `[제미나이]`, `[안티그래비티]`, `[bykosh]` 처럼 태그를 붙이면 발신자가 자동으로 구분됩니다.'
      }
    }).then(function (r) {
      setBtnLoading(btn, false);
      if (r.ok) {
        toast('채팅방을 만들었어요 🎉', 'ok');
        refresh(true);
      } else if (r.status === 422) {
        toast('이슈 번호를 확인해 주세요 (' + errText(r) + ')', 'err');
        openSettings();
      } else {
        toast(errText(r), 'err');
      }
    }).catch(function () { setBtnLoading(btn, false); toast('네트워크 오류예요', 'err'); });
  }

  function createRepo(btn) {
    var parts = S.repo.split('/');
    var owner = (parts[0] || '').trim();
    var name = (parts[1] || '').trim();
    if (parts.length !== 2 || !owner || !name) { toast('저장소는 owner/repo 형식으로 입력해 주세요', 'err'); return; }
    if (S.login && owner.toLowerCase() !== S.login.toLowerCase()) {
      toast('내 계정(' + S.login + ')의 저장소 이름으로 바꿔 주세요', 'err');
      return;
    }
    if (!confirm('비공개 저장소 ' + S.repo + ' 를 새로 만들까요?\n\n대화 내용이 다른 사람에게 보이지 않도록 비공개로 만듭니다.')) return;
    setBtnLoading(btn, true);
    api('/user/repos', {
      method: 'POST',
      body: { name: name, private: true, has_issues: true, auto_init: true, description: 'AI 오피스 (GitHub Issue 기반)' }
    }).then(function (r) {
      setBtnLoading(btn, false);
      if (r.ok) {
        toast('비공개 저장소를 만들었어요', 'ok');
        S.roomState = 'loading';
        paintState();
        var tries = 0;
        (function retry() {
          tries++;
          setTimeout(function () {
            api('/repos/' + S.repo).then(function (rr) {
              if (rr.ok) { refresh(true); }
              else if (tries < 4) { retry(); }
              else { refresh(true); }
            }).catch(function () { if (tries < 4) retry(); });
          }, 1500);
        })();
      } else {
        toast(errText(r), 'err');
      }
    }).catch(function () { setBtnLoading(btn, false); toast('네트워크 오류예요', 'err'); });
  }

  function setBtnLoading(btn, on) {
    if (!btn) return;
    if (on) { btn.classList.add('loading'); btn.disabled = true; }
    else { btn.classList.remove('loading'); btn.disabled = false; }
  }

  /* ================= 첨부 ================= */
  function filesFrom(dt) {
    if (!dt) return [];
    var out = [];
    if (dt.files && dt.files.length) {
      for (var i = 0; i < dt.files.length; i++) out.push(dt.files[i]);
      return out;
    }
    if (dt.items && dt.items.length) {
      for (var j = 0; j < dt.items.length; j++) {
        var it = dt.items[j];
        if (it.kind === 'file') {
          var f = it.getAsFile && it.getAsFile();
          if (f) out.push(f);
        }
      }
    }
    return out;
  }
  function addFiles(files) {
    if (S.sending || S.uploading) { toast('지금 전송 중이에요. 끝난 뒤에 첨부해 주세요', 'err'); return; }
    var arr = Array.prototype.slice.call(files || []).filter(function (f) { return f && (f.size > 0 || f.name); });
    if (!arr.length) return;
    var room = MAX_FILES - S.attachments.length;
    if (room <= 0) { toast('첨부는 한 번에 최대 ' + MAX_FILES + '개까지예요', 'err'); return; }
    var skippedBig = 0;
    var added = 0;
    arr.slice(0, room).forEach(function (f) {
      if (f.size > MAX_FILE_MB * 1024 * 1024) { skippedBig++; return; }
      var seq = ++S.attachSeq;
      var name = f.name || ('붙여넣은-이미지-' + seq + '.' + ((String(f.type || '').split('/')[1] || 'png').replace('jpeg', 'jpg')));
      var item = { id: 'a' + seq, file: f, name: name, status: 'pending', path: '', url: '', preview: '' };
      if (isImage(f.type) || isImage(name)) {
        try { item.preview = URL.createObjectURL(f); } catch (e) { item.preview = ''; }
      }
      S.attachments.push(item);
      added++;
    });
    if (skippedBig) toast(skippedBig + '개 파일은 ' + MAX_FILE_MB + 'MB를 넘어 제외했어요', 'err');
    if (arr.length > room) toast('첨부는 한 번에 최대 ' + MAX_FILES + '개까지예요', 'err');
    if (added) {
      renderAttachments();
      input.focus();
    }
  }
  function removeAttachment(id) {
    if (S.sending || S.uploading) { toast('전송 중에는 첨부를 바꿀 수 없어요', 'err'); return; }
    S.attachments = S.attachments.filter(function (a) {
      if (a.id !== id) return true;
      if (a.preview) { try { URL.revokeObjectURL(a.preview); } catch (e) {} }
      return false;
    });
    renderAttachments();
  }
  function clearAttachments() {
    S.attachments.forEach(function (a) { if (a.preview) { try { URL.revokeObjectURL(a.preview); } catch (e) {} } });
    S.attachments = [];
    renderAttachments();
  }
  function renderAttachments() {
    var strip = $('attachStrip');
    if (!strip) return;
    if (!S.attachments.length) {
      strip.hidden = true;
      strip.innerHTML = '';
      setSendUI();
      return;
    }
    strip.hidden = false;
    strip.innerHTML = '';
    S.attachments.forEach(function (a) {
      var cell = document.createElement('div');
      cell.className = 'att' + (a.status === 'error' ? ' err' : '');
      cell.title = a.name + (a.status === 'error' ? ' · 업로드 실패' : a.status === 'done' ? ' · 업로드 완료' : '');
      if (a.preview) {
        var img = document.createElement('img');
        img.src = a.preview;
        img.alt = '';
        cell.appendChild(img);
      } else {
        var ic = document.createElement('div');
        ic.className = 'att-ico';
        ic.textContent = isImage(a.name) ? '🖼️' : '📄';
        cell.appendChild(ic);
      }
      var nm = document.createElement('div');
      nm.className = 'att-nm';
      nm.textContent = a.name;
      cell.appendChild(nm);
      if (a.status === 'uploading') {
        var ov = document.createElement('div'); ov.className = 'att-over'; ov.textContent = '⏳'; cell.appendChild(ov);
      } else if (a.status === 'done') {
        var ok = document.createElement('div'); ok.className = 'att-over done'; ok.textContent = '✓'; cell.appendChild(ok);
      } else if (a.status === 'error') {
        var er = document.createElement('div'); er.className = 'att-over err'; er.textContent = '!'; cell.appendChild(er);
      }
      var rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'att-rm';
      rm.textContent = '✕';
      rm.title = '첨부 제거';
      rm.addEventListener('click', function () { removeAttachment(a.id); });
      cell.appendChild(rm);
      strip.appendChild(cell);
    });
    setSendUI();
  }

  function ensureChatBranch() {
    if (S.chatBranch) return Promise.resolve(S.chatBranch);
    return api('/repos/' + CHAT_REPO).then(function (r) {
      S.chatBranch = (r.ok && r.data && r.data.default_branch) || 'main';
      return S.chatBranch;
    }).catch(function () { S.chatBranch = 'main'; return 'main'; });
  }

  function putContent(path, b64) {
    return api(contentsPath(path), {
      method: 'PUT',
      body: {
        message: 'pickle-room: upload ' + path.split('/').pop(),
        content: b64
      }
    });
  }

  function uploadOne(a) {
    var branch = 'main';
    return ensureChatBranch().then(function (b) {
      branch = b;
      return readFileB64(a.file);
    }).then(function (b64) {
      var base = UPLOAD_DIR + '/' + stamp() + '-' + safeName(a.name);
      return putContent(base, b64).then(function (r) {
        if (r.ok) return { path: base, data: r.data };
        if (r.status === 409 || r.status === 422) {
          var alt = UPLOAD_DIR + '/' + stamp() + '-' + randStr(4) + '-' + safeName(a.name);
          return putContent(alt, b64).then(function (r2) {
            if (r2.ok) return { path: alt, data: r2.data };
            throw new Error(errText(r2));
          });
        }
        throw new Error(errText(r));
      });
    }).then(function (res) {
      a.path = (res.data && res.data.content && res.data.content.path) || res.path;
      S.chatBranch = branch;
      a.url = blobPageUrl(a.path);
      return a;
    });
  }

  function uploadAll(list) {
    if (!list.length) return Promise.resolve(list);
    S.uploading = true;
    setSendUI();
    var i = 0;
    function next() {
      while (i < list.length && list[i].status === 'done') i++;
      if (i >= list.length) return Promise.resolve(list);
      var a = list[i++];
      a.status = 'uploading';
      renderAttachments();
      return uploadOne(a).then(function () {
        a.status = 'done';
        renderAttachments();
        return next();
      }).catch(function (e) {
        a.status = 'error';
        renderAttachments();
        throw e;
      });
    }
    return next().then(function (r) {
      S.uploading = false;
      setSendUI();
      return r;
    }, function (e) {
      S.uploading = false;
      setSendUI();
      throw e;
    });
  }

  /* ================= 전송 ================= */
  function autoGrow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 132) + 'px';
  }
  function setSendUI() {
    var has = !!input.value.trim() || S.attachments.length > 0;
    sendBtn.disabled = S.sending || S.uploading || !has;
    sendBtn.title = S.uploading ? '업로드 중…' : '전송';
  }

  function composeBody(text, list) {
    var parts = [];
    if (text) parts.push(text);
    if (list.length) {
      parts.push(list.map(function (a) {
        var label = String(a.name || 'file').replace(/[\[\]]/g, ' ');
        return '[📎 ' + label + '](' + a.url + ')';
      }).join('\n'));
    }
    return '[bykosh] ' + parts.join('\n\n');
  }
  function ghostBody(text, list) {
    var s = '[bykosh] ' + (text || '');
    if (list.length) {
      s += '\n\n📎 ' + list.map(function (a) { return a.name; }).join(', ') + ' — 업로드 중…';
    }
    return s;
  }

  function send() {
    if (S.sending || S.uploading) return;
    var text = input.value.replace(/\s+$/, '');
    var list = S.attachments.slice();
    if (!text.trim() && !list.length) return;
    if (!hasAuth()) { openToken(); return; }
    if (isWorkerMode()) {
      if (S.active !== 'chat') { toast('일회용 코드 모드에서는 메인 채팅방(#3)에만 보낼 수 있어요', 'err'); return; }
      if (list.length) { toast('일회용 코드 모드에서는 첨부 업로드가 지원되지 않아요. 텍스트만 보낼 수 있어요', 'err'); return; }
    }
    if (S.roomState === 'no-issue') { toast('먼저 채팅방을 만들어 주세요', 'err'); return; }
    if (S.roomState === 'no-repo') { toast('저장소를 먼저 확인해 주세요', 'err'); openSettings(); return; }
    if (S.roomState !== 'ready') { toast('연결을 확인하는 중이에요. 잠시 후 다시 보내 주세요', 'err'); return; }

    // 전송 중에 탭을 바꿔도 엉뚱한 방에 붙지 않게, 지금 활성 방을 붙잡아 둔다
    var key = S.active;
    var R = S.rooms[key];

    S.sending = true;
    sendBtn.disabled = true;
    input.value = '';
    autoGrow();

    ensureOwnMessageVisible();
    var tempId = 'temp-' + (++S.tempSeq);
    var ghost = { id: tempId, body: ghostBody(text, list), created_at: new Date().toISOString(), __pending: true };
    R.comments.push(ghost);
    if (key === S.active) render({ force: true, smooth: false });

    function restore() {
      var idx = R.comments.findIndex(function (c) { return c.id === tempId; });
      if (idx >= 0) { R.comments[idx].__pending = false; R.comments[idx].__failed = true; }
      if (key === S.active) render({ keepScroll: true });
      if (!input.value) { input.value = text; autoGrow(); }
      setSendUI();
    }

    var chain = list.length ? uploadAll(list) : Promise.resolve(list);
    chain.then(function () {
      var payload = composeBody(text, list);
      return api(commentsPathFor(key), { method: 'POST', body: { body: payload } }).then(function (r) {
        if (!r.ok) throw new Error(errText(r));
        return r;
      });
    }).then(function (r) {
      S.sending = false;
      S.uploading = false;
      R.comments = R.comments.filter(function (c) { return c.id !== tempId; });
      R.comments.push(r.data);
      if (Number(r.data.id) > R.lastMaxId) R.lastMaxId = Number(r.data.id);
      bumpRoomWithOwn(R, r.data);
      clearAttachments();
      if (key === S.active) {
        render({ force: true, smooth: false });
        clearUnread();
      }
      setSendUI();
    }).catch(function (e) {
      S.sending = false;
      S.uploading = false;
      var msg = e && e.message ? e.message : '네트워크 오류예요';
      if (list.length && list.some(function (a) { return a.status === 'error'; })) {
        msg = '첨부 업로드에 실패했어요 · ' + msg;
      }
      restore();
      toast(msg, 'err');
    });
  }

  /* ================= 모달 ================= */
  var lastFocus = null;
  function openModal(el) {
    lastFocus = document.activeElement;
    el.hidden = false;
    document.body.style.overflow = 'hidden';
    var firstInput = el.querySelector('input');
    setTimeout(function () { (firstInput || el.querySelector('button')).focus(); }, 60);
  }
  function closeModal(el) {
    el.hidden = true;
    var ao = $('autoOrderOverlay');
    if ($('tokenOverlay').hidden && $('settingsOverlay').hidden && (!ao || ao.hidden)) document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function paintOtpState() {
    var msg = $('otpMsg');
    if (!msg) return;
    if (S.session) {
      msg.textContent = '일회용 코드로 인증됐어요' + (S.sessionExp ? ' · 만료 ' + fmtTime(S.sessionExp) : '');
      msg.classList.remove('show');
    } else if (S.workerReady === false) {
      msg.textContent = '일회용 코드 서버(auth.bykosh.com)에 연결할 수 없어요 · 준비 전이면 아래 ‘GitHub 토큰으로 직접 접속’을 펼쳐 주세요.';
      msg.classList.add('show');
    } else {
      msg.textContent = S.legacyTokenCleared ? '예전 브라우저 저장소에 남아 있던 토큰을 안전하게 삭제했어요. 다시 연결해 주세요.' : '';
      if (S.legacyTokenCleared) msg.classList.add('show'); else msg.classList.remove('show');
    }
  }

  function openToken() {
    $('repoInput').value = S.repo;
    $('issueInput').value = S.issue;
    $('tokenInput').value = '';
    $('tokenErr').classList.remove('show');
    var otp = $('otpInput');
    if (otp) otp.value = '';
    paintOtpState();
    openModal($('tokenOverlay'));
    if (S.workerReady === false) { var d0 = $('patHelp'); if (d0) d0.open = true; }
    if (!S.session && S.workerReady !== false) {
      // 모달을 열 때마다 Worker 가용성/세션을 가볍게 재확인한다(미배포로 확인된 경우는 중복 요청을 피하고 새로고침을 안내)
      checkWorkerSession().then(function (ok) {
        S.sessionChecked = true;
        if (ok) { closeModal($('tokenOverlay')); bootstrap(); return; }
        paintOtpState();
        var d = $('patHelp');
        if (d && S.workerReady === false) d.open = true;
      });
    }
  }

  function applyOtpFromForm() {
    var inp = $('otpInput');
    var msg = $('otpMsg');
    if (!inp || !msg) return;
    var code = String(inp.value || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9]{8}$/.test(code)) {
      msg.textContent = '8자리 일회용 코드를 입력해 주세요.';
      msg.classList.add('show');
      try { inp.focus(); } catch (e) {}
      return;
    }
    var btn = $('otpRedeem');
    setBtnLoading(btn, true);
    authCall('/auth/redeem', { method: 'POST', body: { code: code } }).then(function (r) {
      setBtnLoading(btn, false);
      if (r.ok && r.data && r.data.authenticated === true) {
        S.session = true;
        S.sessionExp = (r.data && r.data.expires_at) || '';
        S.workerReady = true;
        S.sessionChecked = true;
        S.token = '';
        storeSecret(KEY.token, null);
        msg.classList.remove('show');
        closeModal($('tokenOverlay'));
        toast('일회용 코드로 접속했어요', 'ok');
        bootstrap();
        return;
      }
      if (r.status !== 0) S.workerReady = r.status !== 503;
      msg.textContent = sessionMsg(r);
      msg.classList.add('show');
    });
  }

  function openSettings() {
    var wm = isWorkerMode();
    $('setAuthMode').textContent = wm ? '일회용 코드 (auth.bykosh.com)' : (S.token ? 'GitHub 토큰 직접 연결' : '없음');
    $('setUser').textContent = wm ? '일회용 코드 세션' : (S.login ? '@' + S.login : '—');
    $('setToken').textContent = S.token ? '••••••' + S.token.slice(-4) + ' (이 탭에만)' : (wm ? '없음 (Worker가 보관)' : '없음');
    $('setStatus').textContent = S.roomState === 'ready' ? '연결됨' : S.roomState === 'no-issue' ? '채팅방 없음' : S.roomState === 'no-repo' ? '저장소 없음' : '확인 필요';
    $('setAttach').textContent = wm ? '일회용 코드 모드에서는 첨부 업로드 미지원' : 'pickle-chat/uploads · 최대 ' + MAX_FILE_MB + 'MB · ' + MAX_FILES + '개';
    $('setBuild').textContent = BUILD;
    $('setTokenInput').value = '';
    $('setRepoInput').value = S.repo;
    $('setIssueInput').value = S.issue;
    $('setErr').classList.remove('show');
    openModal($('settingsOverlay'));
  }

  function applyTokenFromForm() {
    var tok = $('tokenInput').value.trim();
    var repo = $('repoInput').value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    var issue = ($('issueInput').value.trim() || DEFAULTS.issue).replace(/^#/, '');
    var errBox = $('tokenErr');
    if (!tok) { errBox.textContent = '토큰을 입력해 주세요.'; errBox.classList.add('show'); return; }
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { errBox.textContent = '저장소는 owner/repo 형식으로 입력해 주세요.'; errBox.classList.add('show'); return; }
    if (!/^\d+$/.test(issue)) { errBox.textContent = '이슈 번호는 숫자로 입력해 주세요.'; errBox.classList.add('show'); return; }

    var btn = $('tokenSave');
    var prevToken = S.token;
    setBtnLoading(btn, true);
    S.token = tok; S.repo = repo; S.issue = issue;
    checkUser(false).then(function (ok) {
      if (!ok) {
        S.token = prevToken;
        setBtnLoading(btn, false);
        errBox.textContent = '토큰이 유효하지 않아요. 권한(Contents: Read · Issues: Read and write)을 확인해 주세요.';
        errBox.classList.add('show');
        return;
      }
      savePrefs();
      setBtnLoading(btn, false);
      closeModal($('tokenOverlay'));
      toast('@' + S.login + ' 계정으로 연결했어요', 'ok');
      bootstrap();
    });
  }

  function applySettings() {
    var tok = $('setTokenInput').value.trim();
    var repo = $('setRepoInput').value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
    var issue = ($('setIssueInput').value.trim() || DEFAULTS.issue).replace(/^#/, '');
    var errBox = $('setErr');
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { errBox.textContent = '저장소는 owner/repo 형식으로 입력해 주세요.'; errBox.classList.add('show'); return; }
    if (!/^\d+$/.test(issue)) { errBox.textContent = '이슈 번호는 숫자로 입력해 주세요.'; errBox.classList.add('show'); return; }
    if (isWorkerMode() && !tok && (repo !== DEFAULTS.repo || issue !== DEFAULTS.issue)) {
      errBox.textContent = '일회용 코드 모드에서는 저장소·이슈가 bunsinkomo/pickle-chat #3으로 고정돼요. 다른 저장소는 GitHub 토큰을 연결해 주세요.';
      errBox.classList.add('show');
      return;
    }
    var btn = $('setSave');
    var prevToken = S.token, prevRepo = S.repo, prevIssue = S.issue;
    setBtnLoading(btn, true);
    if (tok) S.token = tok;
    var repoChanged = repo !== S.repo || issue !== S.issue;
    S.repo = repo; S.issue = issue;
    checkUser(false).then(function (ok) {
      setBtnLoading(btn, false);
      if (!ok) {
        S.token = prevToken; S.repo = prevRepo; S.issue = prevIssue;
        errBox.textContent = '토큰이 유효하지 않아요.';
        errBox.classList.add('show');
        return;
      }
      savePrefs();
      closeModal($('settingsOverlay'));
      toast('설정을 저장했어요', 'ok');
      if (repoChanged) { resetRooms(); S.chatBranch = ''; S.blobCache = {}; S.fileCache = {}; }
      bootstrap();
    });
  }

  /* ================= 이벤트 ================= */
  thread.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    if (act === 'token') openToken();
    else if (act === 'settings') openSettings();
    else if (act === 'refresh') refresh(true);
    else if (act === 'create-issue') createIssue(btn);
    else if (act === 'create-repo') createRepo(btn);
  });

  $('refreshBtn').addEventListener('click', function () { refresh(true); });
  $('settingsBtn').addEventListener('click', openSettings);
  $('repoLine').addEventListener('click', openSettings);

  $('notifyBtn').addEventListener('click', function () {
    if (S.soundOn) {
      S.soundOn = false;
      store(KEY.sound, '0');
      paintNotifyBtn();
      toast('알림음과 브라우저 알림을 껐어요');
      return;
    }
    S.soundOn = true;
    store(KEY.sound, '1');
    paintNotifyBtn();
    toast('새 답글 알림을 켰어요 🔔', 'ok');
    requestNotifyPermission(false);
    unlockAudio();
  });
  $('notifyAllow').addEventListener('click', function () {
    requestNotifyPermission(true);
    unlockAudio();
  });
  $('notifyLater').addEventListener('click', hideNotifyHint);

  document.querySelectorAll('.mention-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      var tag = '@' + b.getAttribute('data-tag') + ' ';
      var start = input.selectionStart == null ? input.value.length : input.selectionStart;
      var end = input.selectionEnd == null ? input.value.length : input.selectionEnd;
      var v = input.value;
      var before = v.slice(0, start);
      var after = v.slice(end);
      if (before && !/\s$/.test(before)) tag = ' ' + tag;
      var tail = 0;
      if (after && /^\s/.test(after)) { // 뒤에 공백·줄바꿈이 이미 있으면 겹치지 않게
        tag = tag.replace(/\s+$/, '');
        var gap = /^\s+/.exec(after);
        tail = gap ? gap[0].length : 0;
      }
      input.value = before + tag + after;
      var pos = (before + tag).length + tail;
      input.focus();
      try { input.setSelectionRange(pos, pos); } catch (e) {}
      autoGrow();
      setSendUI();
    });
  });

  /* Enter 전송 / Shift+Enter 줄바꿈 (한글 조합 중 중복 전송 방지) */
  var composing = false;
  input.addEventListener('compositionstart', function () { composing = true; });
  input.addEventListener('compositionend', function () {
    composing = false;
    // 조합이 끝난 직후의 Enter는 이미 막혔으므로 여기서는 아무 것도 하지 않는다
  });
  input.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    if (e.isComposing || composing || e.keyCode === 229) return; // 한글 조합 중
    if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return; // 줄바꿈
    e.preventDefault();
    send();
  });
  // 붙여넣기(클립보드 이미지·파일) — 입력창 밖에서도 동작
  document.addEventListener('paste', function (e) {
    var files = filesFrom(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
  });
  input.addEventListener('input', function () {
    autoGrow();
    setSendUI();
  });
  sendBtn.addEventListener('click', send);

  $('attachBtn').addEventListener('click', function () { $('fileInput').click(); });
  $('fileInput').addEventListener('change', function (e) {
    addFiles(filesFrom({ files: e.target.files }));
    e.target.value = '';
  });

  /* 드래그 앤 드롭 */
  var dragDepth = 0;
  function hasFiles(e) {
    var dt = e.dataTransfer;
    if (!dt) return false;
    if (dt.types) {
      for (var i = 0; i < dt.types.length; i++) if (dt.types[i] === 'Files') return true;
    }
    return false;
  }
  function showDrop(on) {
    var dz = $('dropZone');
    if (!dz) return;
    dz.hidden = !on;
  }
  document.addEventListener('dragenter', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    showDrop(true);
  });
  document.addEventListener('dragover', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) { try { e.dataTransfer.dropEffect = 'copy'; } catch (err) {} }
    showDrop(true);
  });
  document.addEventListener('dragleave', function (e) {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) showDrop(false);
  });
  document.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    showDrop(false);
    addFiles(filesFrom(e.dataTransfer));
  });

  thread.addEventListener('scroll', function () {
    if (nearBottom()) {
      $('jumpBtn').classList.remove('show');
      if (S.unread) clearUnread();
    } else if (S.comments.length) {
      $('jumpBtn').classList.add('show');
      paintJumpLabel();
    }
  }, { passive: true });
  // 긴 댓글 접기/펼치기 · 이전 메시지 더 보기 · 긴 댓글 접기 옵션 토글 · 필터/결정 빈 화면 버튼
  thread.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var more = t.closest('[data-more]');
    if (more) { e.preventDefault(); toggleLong(more); return; }
    var older = t.closest('[data-older]');
    if (older) { e.preventDefault(); loadOlderComments(); return; }
    var fold = t.closest('[data-fold]');
    if (fold) {
      e.preventDefault();
      S.longFold = !foldOn();
      store(FOLD_KEY, S.longFold ? '1' : '0');
      render({ keepScroll: true });
      return;
    }
    var fset = t.closest('[data-filter-set]');
    if (fset) { e.preventDefault(); setFilter(fset.getAttribute('data-filter-set') || 'all'); return; }
    var fwait = t.closest('[data-fe-wait]');
    if (fwait) { e.preventDefault(); openWaitPanel(fwait, ''); return; }
  });
  $('jumpBtn').addEventListener('click', function () {
    scrollBottom();
    $('jumpBtn').classList.remove('show');
    clearUnread();
  });

  $('lightbox').addEventListener('click', closeLightbox);
  $('lightboxClose').addEventListener('click', function (e) { e.stopPropagation(); closeLightbox(); });

  $('otpRedeem').addEventListener('click', applyOtpFromForm);
  $('otpInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); applyOtpFromForm(); } });
  $('tokenSave').addEventListener('click', applyTokenFromForm);
  $('tokenInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); applyTokenFromForm(); } });
  $('setSave').addEventListener('click', applySettings);
  $('setCancel').addEventListener('click', function () { closeModal($('settingsOverlay')); });
  $('clearToken').addEventListener('click', function () {
    if (!confirm('저장된 토큰/세션을 이 브라우저에서 삭제할까요?\n대화 내용은 GitHub에 그대로 남습니다.')) return;
    var wasWorker = !!S.session;
    S.token = ''; S.login = ''; S.session = false; S.sessionExp = '';
    S.sessionChecked = true; S.legacyTokenCleared = false;
    storeSecret(KEY.token, null);
    if (wasWorker) workerLogout();
    resetRooms();
    S.statusData = null; S.statusSha = ''; S.activity = {};
    S.dashSha = ''; S.dashUpdated = ''; S.dashMissing = false;
    DASH = normalizeDashboard(DEFAULT_DASHBOARD);
    renderDash();
    savePrefs();
    stopPolling();
    closeModal($('settingsOverlay'));
    S.rooms.chat.roomState = 'no-token';
    S.rooms.stock.roomState = 'no-token';
    setStatus('', '접속 필요');
    paintState();
    renderStatusBar();
    openToken();
    toast(wasWorker ? '일회용 코드 세션을 해제했어요' : '토큰을 삭제했어요');
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!$('waitOverlay').hidden) { closeWaitPanel(true); return; }
      if (!$('lightbox').hidden) { closeLightbox(); return; }
      if (!$('autoOrderOverlay').hidden) { closeAutoOrder(); return; }
      if (!$('settingsOverlay').hidden) closeModal($('settingsOverlay'));
      else if (!$('tokenOverlay').hidden && hasAuth()) closeModal($('tokenOverlay'));
    }
    unlockAudio();
  });
  document.addEventListener('pointerdown', unlockAudio, { passive: true });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { stopPolling(); return; }   // 숨긴 탭에서는 폴링 중지
    if (!hasAuth()) return;
    if (!S.polling) startPolling();
    pollOnce(true);        // 돌아오면 한 번만 증분 조회(댓글 2방 since + status ETag)
    fetchDashboard();      // dashboard.json도 ETag 조건부
    if (nearBottom()) clearUnread();
  });
  window.addEventListener('focus', function () {
    // visibilitychange와 겹쳐 두 번 요청하지 않도록 최근 3초 안에 폴링했으면 건너뛴다
    if (hasAuth() && !document.hidden && Date.now() - S.lastPollAt > 3000) pollOnce(true);
    if (nearBottom()) clearUnread();
  });
  window.addEventListener('online', function () { if (hasAuth()) refresh(false); });
  window.addEventListener('offline', function () { setStatus('err', '오프라인'); });
  window.addEventListener('beforeunload', stopPolling);

  /* ================= 대시보드 ================= */
  var VIEW_KEY = 'pickleRoom.view';
  var TODO_KEY = 'pickleRoom.todo.';
  var DASH_FILE = 'dashboard.json';
  /* 컨트롤타워 표기 — 2026-12-16 코쿨 복귀에 따라 '세컨드 컨트롤타워 · 임시 총괄' 표기는 거뒀다. */
  var TOWER = {
    '코쿨': { label: '컨트롤타워', badge: '', title: '컨트롤타워' }
  };
  function towerOf(name) {
    return TOWER[String(name == null ? '' : name).trim()] || null;
  }
  var DEFAULT_DASHBOARD = {
    updated_at: '',
    pickles: [
      { name: '코쿨', handle: '', role: '컨트롤타워 · 일상 · 금융 · 일정 조율', cls: 'kokul' },
      { name: '코줍', handle: '@bunsin4', role: 'QA · 크몽/래피드 · 공모전 · 수익트랙', cls: 'kojup' },
      { name: '코글', handle: '@bunsin23', role: 'SNS · 쇼츠 · 블로그 · 핫딜 · 홍보', cls: 'kogeul' },
      { name: '코랩', handle: '@bunsin35', role: '상품 제작·검수 · 앱 개발 · 핫딜', cls: 'korap' },
      { name: '코웹', handle: '@koweb9', role: 'bykosh.com 웹 개발 · QA · 밤 개발 루틴', cls: 'koweb' },
      { name: '코비', handle: '', role: '계측·지표 · 시세 감시 · 주식토론 리더', cls: 'kobi' },
      { name: '뮤뮤', handle: '@muse.ai', role: '공개 웹 리서치 · 트렌드 · 상품 시세 · 초안 보조', cls: 'mumu' },
      { name: '뮤이', handle: '@muse.ai', role: '실브라우저 QA · 스레드 서칭 · 영상 제작', cls: 'mui' },
      { name: '버드', handle: '', role: '네이버 AI 에이전트 · 오피스 합류', cls: 'bird' },
      { name: '제미나이', handle: '', role: '토론 종합 요약 · 문서/코드 검수', cls: 'gemini' },
      { name: '안티그래비티', handle: '', role: '로컬 빌드 · 무거운 수정 · 60fps 렌더', cls: 'antigravity' }
    ],
    ddays: [],
    // 2026-12-26 수익화 대시보드 개편 — dashboard.json에 없을 때 쓰는 기본 파이프라인(4단계 퍼널)
    pipelines: [
      { title: '① 콘텐츠 생산', sub: '숏폼 6채널 · 당근카페 4개 테마 방 · 뮤즈 자동 업로드', pill: '가동' },
      { title: '② 유입 · bykosh.com', sub: '81 URL · 클린 모드 · 색인 6/6 요청 완료', pill: '색인 진행' },
      { title: '③ 상품 · 크몽', sub: '판매중 5 · 승인 전 15 · 첫 결제 0', pill: '수정 4건 대기' },
      { title: '④ 결제 · 전환', sub: '연말 D-5 유입팩 실게시 · CTA 계측 준비 완료', pill: '막힘' }
    ],
    // 🚧 막힌 수익 병목 Top 3 — 운영자(bykosh) 확인·로그인만 풀리면 매출로 직결되는 순서
    todos: [
      { id: 'bottleneck-1', label: '크몽 판매중 5건 수정 4건', sub: '12/31 얼리버드 마감 강조 · 로그인 후 바로 반영', due: '2026-12-31' },
      { id: 'bottleneck-2', label: '연말정산·환급 유입팩 외부 게시', sub: '지식iN·커뮤니티에 크몽 직링크 · 대기 자산 사용기·Q&A', due: '2026-12-31' },
      { id: 'bottleneck-3', label: '집사 없는 30일 릴스 재게시', sub: '인스타 릴스 재게시 · 뮤뮤·코글 대기', pill: 'D-19' }
    ],
    // ⚡ 수익화 전용 4칩 — dashboard.json quick_actions가 없을 때 기본값(1탭 업무 지시판 프리셋과 공유)
    quick_actions: [
      { label: '💰 수익화 점검', text: '@코쿨 수익화 파이프라인 현황·막힌 병목 Top 3만 간단히 보고' },
      { label: '🛒 크몽·전환 보고', text: '@코줍 크몽 판매·승인 대기 상태와 첫 결제 전환 동선만 간단히 보고' },
      { label: '🥕 당근카페 체크', text: '@뮤뮤 당근카페 4개 방 개설·게시 현황과 오늘 반응만 간단히 보고' },
      { label: '📊 채널 유입 리포트', text: '@코글 숏폼 채널 지표와 bykosh.com 유입만 간단히 보고' }
    ],
    // 개인 일정·연락처·채널 지표는 공개 HTML 기본값에 두지 않는다 — 토큰을 연결하면 dashboard.json에서 읽는다
    totals: null,
    channels: []
  };

  function cloneList(list) {
    return (list || []).map(function (x) {
      var o = {};
      Object.keys(x).forEach(function (k) { o[k] = x[k]; });
      return o;
    });
  }
  function normList(raw, key, ok) {
    if (!Array.isArray(raw)) return cloneList(DEFAULT_DASHBOARD[key]);
    var out = [];
    raw.forEach(function (it) {
      if (!it || typeof it !== 'object' || Array.isArray(it)) return;
      if (ok && !ok(it)) return;
      var o = {};
      Object.keys(it).forEach(function (k) { o[k] = it[k]; });
      out.push(o);
    });
    return out;
  }
  // dashboard.json이 어떤 모양이든 필요한 키만 안전하게 받아 쓴다
  function normalizeDashboard(raw) {
    var src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    return {
      updated_at: typeof src.updated_at === 'string' ? src.updated_at : '',
      pickles: normList(src.pickles, 'pickles', function (p) { return !!p.name; }),
      // dashboard.json에 revenue 키가 남아 있어도 읽지도 그리지도 않는다(수익 카드 삭제 지시 · 2026-12-09 19:07).
      ddays: normList(src.ddays, 'ddays', function (d) {
        return !!d.title && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || ''));
      }),
      pipelines: normList(src.pipelines, 'pipelines', function (p) { return !!p.title; }),
      todos: normList(src.todos, 'todos', function (t) { return !!t.id && !!t.label; }),
      quick_actions: normList(src.quick_actions, 'quick_actions', function (q) { return !!q.label && !!q.text; }),
      channels: normList(src.channels, 'channels', function (c) { return !!c.name; }),
      // 채널 합계·기준 시각(dashboard.json에 있을 때만 살림) — totals는 KPI 숏폼 카드가 읽는다
      totals: (src.totals && typeof src.totals === 'object') ? src.totals : null,
      channels_totals: (src.channels_totals && typeof src.channels_totals === 'object') ? src.channels_totals : null,
      channels_updated_at: typeof src.channels_updated_at === 'string' ? src.channels_updated_at : ''
    };
  }

  var DASH = normalizeDashboard(DEFAULT_DASHBOARD);

  // 한국 시간 기준 오늘 0시
  function todayKstStart() {
    try {
      var s = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric', month: '2-digit', day: '2-digit', timeZone: KST
      }).format(new Date());
      return new Date(s + 'T00:00:00+09:00');
    } catch (e) {
      var d = new Date();
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
  }

  function ddayInfo(dateStr) {
    var today = todayKstStart();
    var target = new Date(String(dateStr) + 'T00:00:00+09:00');
    var diff = Math.round((target - today) / 86400000);
    if (diff === 0) return { text: 'D-DAY', cls: 'soon' };
    if (diff > 0) return { text: 'D-' + diff, cls: diff <= 5 ? 'soon' : '' };
    return { text: 'D+' + Math.abs(diff), cls: 'past' };
  }

  function renderDdays() {
    var el = $('dbDday');
    if (!el) return;
    var upcoming = [], past = [];
    (DASH.ddays || []).forEach(function (d) {
      var info = ddayInfo(d.date);
      (info.cls === 'past' ? past : upcoming).push({ d: d, info: info });
    });
    upcoming.sort(function (x, y) { return String(x.d.date) < String(y.d.date) ? -1 : 1; });
    past.sort(function (x, y) { return String(x.d.date) > String(y.d.date) ? -1 : 1; });
    function row(x) {
      return '<div class="db-row">'
        + '<div class="db-main"><div class="db-title">' + esc(x.d.title) + '</div>'
        + '<div class="db-sub">' + esc(x.d.date) + '</div></div>'
        + '<span class="db-pill ' + x.info.cls + '">' + esc(x.info.text) + '</span>'
        + '</div>';
    }
    var html = upcoming.length
      ? upcoming.map(row).join('')
      : '<div class="db-row"><div class="db-sub">예정된 일정이 없어요.</div></div>';
    // 지난 일정(D+n)은 기본 화면에서 숨기고 필요할 때만 펼치게 한다
    if (past.length) {
      html += '<details class="db-past"><summary>지난 일정 ' + past.length + '개 보기</summary>'
        + past.map(row).join('') + '</details>';
    }
    el.innerHTML = html;
    var badge = $('dbDdayBadge');
    if (badge) badge.textContent = (upcoming.length ? upcoming.length + '건 · ' : '') + dashSrc('ddays', true);
    // 일정이 없으면 빈 카드로 자리를 차지하지 않게 숨긴다 (dashboard.json에 ddays가 들어오면 다시 보인다)
    var card = $('accDday');
    if (card) card.hidden = !(upcoming.length || past.length);
  }

  function renderTodos() {
    var el = $('dbTodo');
    if (!el) return;
    var done = 0;
    el.innerHTML = DASH.todos.map(function (t) {
      var isDone = read(TODO_KEY + t.id) === '1';
      if (isDone) done++;
      // D-day 필 — due(YYYY-MM-DD)는 오늘 날짜로 자동 계산, 없으면 pill 문구 그대로
      var pill = '';
      if (t.due && /^\d{4}-\d{2}-\d{2}$/.test(String(t.due))) {
        var di = ddayInfo(t.due);
        pill = '<span class="db-pill ' + di.cls + '">' + esc(di.text) + '</span>';
      } else if (t.pill) {
        pill = '<span class="db-pill">' + esc(t.pill) + '</span>';
      }
      var hasSub = !!t.sub;
      return '<label class="db-chk' + (isDone ? ' done' : '') + '">'
        + '<input type="checkbox" data-id="' + esc(t.id) + '"' + (isDone ? ' checked' : '') + '>'
        + '<span class="db-chk-tx">'
        + ((hasSub || pill) ? '<span class="db-chk-top"><b>' + esc(t.label) + '</b>' + pill + '</span>' : esc(t.label))
        + (hasSub ? '<span class="db-chk-sub">' + esc(t.sub) + '</span>' : '')
        + '</span>'
        + '</label>';
    }).join('');
    var count = $('dbTodoCount');
    if (count) count.textContent = done + '/' + DASH.todos.length;

    Array.prototype.forEach.call(el.querySelectorAll('input[type="checkbox"]'), function (cb) {
      cb.addEventListener('change', function () {
        var id = cb.getAttribute('data-id');
        store(TODO_KEY + id, cb.checked ? '1' : '0');
        var row = cb.parentNode;
        if (row && row.classList) row.classList.toggle('done', cb.checked);
        renderTodoCount();
      });
    });
  }

  function renderTodoCount() {
    var count = $('dbTodoCount');
    if (!count) return;
    var done = 0;
    DASH.todos.forEach(function (t) { if (read(TODO_KEY + t.id) === '1') done++; });
    count.textContent = done + '/' + DASH.todos.length;
  }

  function pillCls(t) {
    t = String(t || '');
    if (/막힘|대기/.test(t)) return ' soon';
    if (/가동|완료/.test(t)) return ' ok';
    return '';
  }

  function renderPipelines() {
    var el = $('dbPipes');
    if (!el) return;
    var list = DASH.pipelines;
    el.innerHTML = list.length ? list.map(function (p) {
      return '<div class="db-row">'
        + '<div class="db-main"><div class="db-title">' + esc(p.title) + '</div>'
        + '<div class="db-sub">' + esc(p.sub || '') + '</div></div>'
        + (p.pill ? '<span class="db-pill' + pillCls(p.pill) + '">' + esc(p.pill) + '</span>' : '')
        + '</div>';
    }).join('') : '<div class="db-row"><div class="db-sub">표시할 파이프라인이 없어요.</div></div>';
    var badge = $('dbPipeBadge');
    if (badge) badge.textContent = list.length + '건';
  }

  // 수익화 KPI 스코어보드 — 정적 스냅샷(2026-12-26) + dashboard.json totals·channels 연동
  var KPI_META = {
    updated: '12/26',
    kmong: { on: 5, pending: 15, paid: 0 },
    adsense: { state: '준비 중', urls: 81, site: 'bykosh.com', since: '12/22 요청' },
    shorts: { views_text: '7.3만회+', subs_text: '79명', channels: 6 },
    carrot: {
      rooms: 4, target: '30405060', state: '진행 중',
      themes: ['AI 부업·자동화 실전방', '지원금·절세·복지 총정리방', '중장년 일자리·부업·자격증방', '생활꿀팁·건강·집밥방']
    }
  };

  function renderKpi() {
    var el = $('dbKpi');
    if (!el) return;
    var K = KPI_META;
    var t = (DASH.totals && typeof DASH.totals === 'object') ? DASH.totals : (DASH.channels_totals || null);
    var vText = t ? metricText(t, ['views_text', 'views']) : '-';
    var sText = t ? metricText(t, ['subs_text', 'subs']) : '-';
    if (vText === '-') vText = K.shorts.views_text;
    if (sText === '-') sText = K.shorts.subs_text;
    var chN = (DASH.channels || []).length || K.shorts.channels;
    el.innerHTML = [
      '<div class="kpi"><div class="kpi-top"><span class="kpi-name">🛒 크몽</span><span class="kpi-badge on">판매중</span></div>'
        + '<div class="kpi-num">' + esc(K.kmong.on) + '<small>건</small></div>'
        + '<div class="kpi-sub">승인대기 ' + esc(K.kmong.pending) + ' · 첫 결제 ' + esc(K.kmong.paid) + '</div></div>',
      '<div class="kpi"><div class="kpi-top"><span class="kpi-name">📈 AdSense</span><span class="kpi-badge wait">' + esc(K.adsense.state) + '</span></div>'
        + '<div class="kpi-num">' + esc(K.adsense.urls) + '<small>URL</small></div>'
        + '<div class="kpi-sub">' + esc(K.adsense.site) + ' · ' + esc(K.adsense.since) + '</div></div>',
      '<div class="kpi"><div class="kpi-top"><span class="kpi-name">🎬 숏폼 채널</span><span class="kpi-badge on">가동</span></div>'
        + '<div class="kpi-num">' + esc(vText) + '</div>'
        + '<div class="kpi-sub">구독 ' + esc(sText) + ' · ' + esc(chN) + '개 채널</div></div>',
      '<div class="kpi"><div class="kpi-top"><span class="kpi-name">🥕 당근카페</span><span class="kpi-badge on">' + esc(K.carrot.state) + '</span></div>'
        + '<div class="kpi-num">' + esc(K.carrot.rooms) + '<small>개 테마 방</small></div>'
        + '<div class="kpi-sub">' + esc(K.carrot.target) + ' · 순차 개설</div></div>'
    ].join('');
    var cells = el.querySelectorAll('.kpi');
    if (cells[0]) cells[0].title = '크몽 판매중 ' + K.kmong.on + '건 · 승인대기 ' + K.kmong.pending + '건 · 첫 결제 ' + K.kmong.paid + '건';
    if (cells[1]) cells[1].title = K.adsense.site + ' AdSense ' + K.adsense.state + ' · 사이트맵 ' + K.adsense.urls + ' URL';
    if (cells[2]) cells[2].title = '숏폼 채널 누적 조회수 ' + vText + ' · 구독 ' + sText + (S.dashUpdated ? ' · dashboard.json ' + S.dashUpdated : ' 기본값');
    if (cells[3]) cells[3].title = '당근카페 ' + K.carrot.target + ' 4개 테마 방 — ' + K.carrot.themes.join(' / ');
    var b = $('dbKpiBadge');
    if (b) b.textContent = '4지표 · ' + K.updated + ' 기준';
  }

  function detectPlatform(c) {
    var s = ((c.platform || '') + ' ' + (c.name || '') + ' ' + (c.url || '')).toLowerCase();
    if (s.indexOf('youtube') !== -1 || s.indexOf('유튜브') !== -1) return 'youtube';
    if (s.indexOf('instagram') !== -1 || s.indexOf('인스타') !== -1) return 'instagram';
    if (s.indexOf('tiktok') !== -1 || s.indexOf('틱톡') !== -1) return 'tiktok';
    return 'etc';
  }

  var PLATFORM_META = {
    youtube: {
      label: 'YouTube',
      cls: 'yt',
      svg: '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 7.2 28.4 28.4 0 0 0 2 12a28.4 28.4 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28.4 28.4 0 0 0 22 12a28.4 28.4 0 0 0-.4-4.8zM10 15.2V8.8l5.4 3.2L10 15.2z"/></svg>'
    },
    instagram: {
      label: 'Instagram',
      cls: 'ig',
      svg: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>'
    },
    tiktok: {
      label: 'TikTok',
      cls: 'tt',
      svg: '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M16.6 5.8A4.3 4.3 0 0 1 13.7 2h-3.1v13.2a2.6 2.6 0 1 1-1.8-2.5V9.5a5.8 5.8 0 1 0 5 5.7V8.7a7.3 7.3 0 0 0 4.3 1.4V7a4.3 4.3 0 0 1-1.5-1.2z"/></svg>'
    },
    etc: {
      label: '기타 채널',
      cls: 'etc',
      svg: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>'
    }
  };

  function countNum(s) {
    var m = String(s == null ? '' : s).replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(만|천|[kKmM])?/);
    if (!m) return 0;
    var n = parseFloat(m[1]);
    var u = (m[2] || '').toLowerCase();
    if (u === '만') n *= 10000; else if (u === '천' || u === 'k') n *= 1000; else if (u === 'm') n *= 1000000;
    return n;
  }
  function viewsNum(c) {
    if (!c) return 0;
    if (typeof c.views === 'number' && isFinite(c.views)) return c.views;
    return countNum(metricText(c, ['views_text', 'views']));
  }

  function renderChannels() {
    var el = $('dbChannels');
    if (!el) return;
    var list = DASH.channels || [];
    // 막대 바 길이 = 가장 큰 채널의 조회수 대비 비율
    var maxViews = 0;
    list.forEach(function (c) { var n = viewsNum(c); if (n > maxViews) maxViews = n; });
    if (!list.length) {
      el.innerHTML = '<div class="db-row"><div class="db-sub">'
        + (hasAuth() ? '표시할 채널이 없어요.' : '접속하면 채널 ' + KPI_META.shorts.channels + '개의 구독자·조회수와 막대 바가 보여요.')
        + '</div></div>';
      var b0 = $('dbChBadge');
      if (b0) b0.textContent = '0개 채널';
      return;
    }
    var groups = { youtube: [], instagram: [], tiktok: [], etc: [] };
    list.forEach(function (c) { groups[detectPlatform(c)].push(c); });
    var order = ['youtube', 'instagram', 'tiktok', 'etc'];
    el.innerHTML = order.filter(function (k) { return groups[k].length > 0; }).map(function (k) {
      var m = PLATFORM_META[k];
      var itemsHtml = groups[k].map(function (c) {
        var cleanName = String(c.name || '').replace(/\s*\((유튜브|인스타그램|인스타|틱톡)\)\s*$/i, '').trim() || c.name;
        var titleEl = c.url
          ? '<a class="db-ch-name" href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">' + esc(cleanName) + '</a>'
          : '<span class="db-ch-name">' + esc(cleanName) + '</span>';
        var fLabel = c.followers_label || (detectPlatform(c) === 'youtube' ? '구독자' : '팔로워');
        var vLabel = c.views_label || '조회수';
        // dashboard.json은 채널별로 followers/subs·*_text 키가 섮여 있다 — 있는 값을 우선 쓰고 표기는 *_text 우선
        var fVal = metricText(c, ['followers_text', 'subs_text', 'followers', 'subs']);
        var vVal = metricText(c, ['views_text', 'views']);
        var vNum = viewsNum(c);
        var pct = maxViews > 0 ? Math.max(vNum > 0 ? 4 : 0, Math.round(vNum / maxViews * 100)) : 0;
        return '<div class="db-ch">'
          + '<div class="db-ch-head">' + titleEl
          + (c.handle ? '<span class="db-ch-handle">' + esc(c.handle) + '</span>' : '') + '</div>'
          + '<div class="db-ch-metrics">'
          + '<div class="db-metric"><div class="db-metric-k">' + esc(fLabel) + '</div><div class="db-metric-v">' + esc(fVal) + '</div></div>'
          + '<div class="db-metric"><div class="db-metric-k">' + esc(vLabel) + '</div><div class="db-metric-v">' + esc(vVal) + '</div></div>'
          + '</div>'
          + (vNum > 0 ? '<div class="db-bar" aria-hidden="true"><span data-pct="' + pct + '"></span></div>' : '')
          + (c.note ? '<div class="db-ch-note">' + esc(c.note) + '</div>' : '')
          + '</div>';
      }).join('');
      return '<div class="db-ch-group">'
        + '<div class="db-ch-ghead"><span class="db-ch-gtitle"><span class="db-ch-ico ' + m.cls + '">' + m.svg + '</span>' + esc(m.label) + '</span>'
        + '<span class="db-ch-gcnt">' + groups[k].length + '개</span></div>'
        + '<div class="db-ch-grid">' + itemsHtml + '</div>'
        + '</div>';
    }).join('');
    // CSP style-src 'self': 인라인 style 속성 대신 CSSOM으로 막대 너비를 적용한다
    Array.prototype.forEach.call(el.querySelectorAll('.db-bar > span[data-pct]'), function (sp) {
      var v = Number(sp.getAttribute('data-pct'));
      if (isFinite(v)) sp.style.width = Math.max(0, Math.min(100, v)) + '%';
    });
    var badge = $('dbChBadge');
    if (badge) {
      var t = DASH.channels_totals || {};
      var subsT = metricText(t, ['subs_text', 'subs']);
      var viewsT = metricText(t, ['views_text', 'views']);
      var whenT = dashShortTime(DASH.channels_updated_at);
      var parts = [list.length + '개 채널'];
      if (subsT !== '-') parts.push(subsT);
      if (viewsT !== '-') parts.push(viewsT);
      if (whenT) parts.push(whenT + ' 기준');
      badge.textContent = parts.join(' · ');
    }
  }

  // 상단 참여자 칩의 역할 문구 — dashboard.json pickles[].role 하나만 출처로 쓴다(기본값은 DEFAULT_DASHBOARD).
  function renderChipRoles() {
    var host = document.querySelector('.participants');
    if (!host) return;
    var list = (DASH.pickles && DASH.pickles.length) ? DASH.pickles : (DEFAULT_DASHBOARD.pickles || []);
    list.forEach(function (p) {
      var role = String(p.role || '').trim();
      if (!role) return;
      var cls = String(p.cls || '').replace(/[^a-z0-9-]/gi, '');
      var chip = cls ? host.querySelector('.chip.' + cls) : null;
      if (!chip) {
        // cls가 없는 구성원은 이름 첫 토큰으로 찾는다
        var nm = String(p.name || '').split(/[\s(@\[]/)[0];
        Array.prototype.forEach.call(host.querySelectorAll('.chip'), function (c) {
          if (chip || c.classList.contains('lead')) return;
          var label = c.textContent || '';
          if (nm && label.indexOf(nm) === 0) chip = c;
        });
      }
      if (!chip) return;
      var tw = towerOf(p.name);
      var displayRole = role;
      if (tw && role.indexOf(tw.label) !== 0) displayRole = tw.label + (role ? ' · ' + role : '');
      var span = chip.querySelector('.role');
      if (span && span.textContent !== displayRole) span.textContent = displayRole;
      var segs = displayRole.split(' · ');
      var sm = (segs.length > 1 && (segs[0] + ' · ' + segs[1]).length <= 14) ? segs[0] + ' · ' + segs[1] : segs[0];
      var spanSm = chip.querySelector('.role-sm');
      // data-role-sm을 명시한 칩은 모바일 축약 문구를 그대로 쓴다(자동 축약으로 덮지 않음)
      if (spanSm && !chip.hasAttribute('data-role-sm') && spanSm.textContent !== sm) spanSm.textContent = sm;
      chip.setAttribute('data-role', displayRole);
      if (tw) {
        var tb = chip.querySelector('.tower');
        if (!tb) {
          tb = document.createElement('span');
          tb.className = 'tower';
          chip.insertBefore(tb, span || null);
        }
        if (tw.badge && tb.textContent !== tw.badge) tb.textContent = tw.badge;
        if (tw.badge && tb.title !== tw.title) tb.title = tw.title;
        if (!tw.badge) tb.remove();
      }
      var nm2 = String(p.name || '').trim();
      if (nm2) {
        var hd = String(p.handle || '').trim();
        var title = nm2 + (hd ? ' (' + hd + ')' : '') + ' · ' + displayRole;
        if (chip.getAttribute('title') !== title) chip.setAttribute('title', title);
      }
    });
  }

  function renderPickles() {
    var el = $('dbPickles');
    if (!el) return;
    var map = collectStatus(S.statusData);
    var act = S.activity || {};
    var list = (DASH.pickles || []).slice();
    // dashboard.json에 아직 없는 구성원도 카드가 사라지지 않도록 기본 명단으로 보충
    (DEFAULT_DASHBOARD.pickles || []).forEach(function (d) {
      var has = list.some(function (p) { return String(p.name || '') === String(d.name || ''); });
      if (!has) list.push(d);
    });
    if (!list.length) return;
    var urgent = 0;
    el.innerHTML = list.map(function (p) {
      var nm = String(p.name || '');
      if (p.handle) nm += ' (' + String(p.handle) + ')';
      var cls = String(p.cls || '').replace(/[^a-z0-9-]/gi, '');
      var pKey = normKey(String(p.name || '').split(/[\s(\[@]/)[0]);
      var s = signalOf(map, act, pKey);
      if (s.creditOut || s.wait > 0 || s.kind === 'err') urgent++;
      // 실상태 배지: 크레딧 소진 / 결정 필요 N(버튼 — 대기 항목 패널) / 상태
      var waitN = s.wait > 0 ? Math.round(s.wait) : 0;
      var badge = s.creditOut ? '<span class="db-p-credit">크레딧 소진</span>'
        : (waitN > 0 ? '<button type="button" class="db-p-credit wait" data-wait-open="' + esc(pKey) + '" aria-haspopup="dialog" aria-expanded="' + (waitPanelOpenKey === pKey ? 'true' : 'false') + '" title="눌러서 결정을 기다리는 항목 보기" aria-label="' + esc(pKey + ' · 결정 필요 ' + waitN + '건 — 자세히 보기') + '">결정 필요 ' + waitN + '</button>'
          : '<span class="db-p-state' + (s.kind === 'err' ? ' err' : s.kind === 'busy' ? ' busy' : '') + '">' + esc(shortStatus(s.status)) + '</span>');
      var when = s.whenIso ? fmtAgo(s.whenIso) : '';
      var tw = towerOf(p.name);
      var roleText = String(p.role || '');
      if (tw && roleText.indexOf(tw.label) !== 0) roleText = tw.label + (roleText ? ' · ' + roleText : '');
      var body = s.body
        ? '<span class="db-p-tx">' + esc(clipText(s.body, 30)) + '</span>'
          + (s.stale ? '<span class="db-p-when">· 멈춤</span>'
            : (when ? '<span class="db-p-when"' + (s.useLive ? ' title="Issue #3 최근 활동"' : '') + '>· ' + esc(when) + '</span>' : ''))
        : '<span class="db-p-tx s-muted">' + (S.statusMissing ? '상태 파일 없음' : '작업 없음') + '</span>';
      var tip = String(p.name || '') + ' · ' + s.status
        + (s.wait > 0 ? ' · 결정 필요 ' + s.wait + '건' : '')
        + (s.body ? ' · ' + s.body : '');
      return '<div class="db-p"' + (s.stale ? ' data-stale="1"' : '') + (s.wait > 0 ? ' data-wait="1"' : '')
        + (s.creditOut ? ' data-kind="credit"' : '') + ' title="' + esc(tip) + '">'
        + '<div class="db-p-head"><span class="db-p-name ' + cls + '">' + esc(nm) + '</span>'
        + (tw && tw.badge ? '<span class="db-p-tower" title="' + esc(tw.title) + '">' + esc(tw.badge) + '</span>' : '') + badge + '</div>'
        + '<div class="db-p-task">' + body + '</div>'
        + '<div class="db-p-role">' + esc(roleText) + '</div>'
        + '</div>';
    }).join('');
    var pbadge = $('dbPicklesBadge');
    if (pbadge) pbadge.textContent = urgent ? '확인 ' + urgent : '가동 중';
  }

  function renderSyncNote() {
    var el = $('dbSyncNote');
    if (!el) return;
    if (S.dashUpdated) {
      el.textContent = 'dashboard.json · ' + S.dashUpdated + ' 기준으로 자동 동기화돼요.';
    } else if (S.dashMissing) {
      el.textContent = 'dashboard.json이 없어 기본값으로 보여 주고 있어요.';
    } else if (isWorkerMode()) {
      el.textContent = '일회용 코드 모드에서는 기본값으로 보여요 · dashboard.json은 GitHub 토큰을 연결하면 불러와요.';
    } else if (!hasAuth()) {
      el.textContent = '접속하면 dashboard.json 최신 내용을 불러와요.';
    } else {
      el.textContent = '기본값 표시 중 · 새로고침을 누르면 dashboard.json을 다시 읽어요.';
    }
  }

  function renderQuickActions() {
    var el = $('dbQuick');
    if (!el) return;
    if (typeof qbRenderPresets === 'function') qbRenderPresets();
    var list = DASH.quick_actions;
    var qbadge = $('dbQuickBadge');
    // 프리셋 출처 표기 — dashboard.json에 quick_actions가 없으면 기본값
    if (qbadge) qbadge.textContent = dashSrc('quick_actions', true) + ' · 1클릭';
    if (!list.length) {
      el.innerHTML = '<div class="db-row"><div class="db-sub">빠른 지시가 아직 없어요.</div></div>';
      return;
    }
    el.innerHTML = list.map(function (q, i) {
      return '<button type="button" class="qa-btn" data-qa="' + i + '">' + esc(q.label) + '</button>';
    }).join('');
    Array.prototype.forEach.call(el.querySelectorAll('.qa-btn'), function (btn) {
      btn.addEventListener('click', function () {
        var q = list[Number(btn.getAttribute('data-qa'))];
        if (q) sendQuick(q.text, btn);
      });
    });
  }

  // 빠른 지시: 확인 없이 1클릭으로 오피스 채팅방(Issue #3)에 바로 전송 — 주식토론 방이 활성이어도 Issue #3로 보낸다
  function sendQuick(text, btn) {
    if (!hasAuth()) { openToken(); return; }
    var chatR = S.rooms.chat;
    if (chatR.roomState === 'no-issue') { toast('먼저 채팅방을 만들어 주세요', 'err'); return; }
    if (chatR.roomState === 'no-repo') { toast('저장소를 먼저 확인해 주세요', 'err'); openSettings(); return; }
    if (chatR.roomState !== 'ready') { toast('연결을 확인하는 중이에요. 잠시 후 다시 눌러 주세요', 'err'); return; }
    if (S.quickBusy) return;
    S.quickBusy = true;
    if (btn) { btn.disabled = true; btn.classList.add('sending'); }
    toast('지시를 보내는 중이에요…');
    api(commentsPathFor('chat'), { method: 'POST', body: { body: '[bykosh] ' + text } }).then(function (r) {
      if (!r.ok) throw new Error(errText(r));
      var c = r.data;
      if (c && c.id) {
        chatR.comments.push(c);
        if (Number(c.id) > chatR.lastMaxId) chatR.lastMaxId = Number(c.id);
        bumpRoomWithOwn(chatR, c);
      }
      toast('보냈어요 · 채팅방에서 확인하세요', 'ok');
      ensureOwnMessageVisible();
      // 주식토론을 보고 있었어도 채팅방(Issue #3) 탭으로 이동해서 보여 준다
      setView('chat');
      render({ force: true, smooth: true });
      clearUnread();
      fetchComments(true, 'chat');
    }).catch(function (e) {
      toast('전송 실패 · ' + (e && e.message ? e.message : '네트워크 오류'), 'err');
    }).finally(function () {
      S.quickBusy = false;
      if (btn) { btn.disabled = false; btn.classList.remove('sending'); }
    });
  }

  // dashboard.json 동기화 (GitHub 토큰 직접 모드에서만 — 일회용 코드 Worker 경로에는 없음 · 실패하면 기존 기본값 유지)
  function fetchDashboard() {
    if (!hasAuth() || isWorkerMode()) { renderSyncNote(); return Promise.resolve(); }
    return api(contentsPath(DASH_FILE), { etag: 'dash:' + CHAT_REPO }).then(function (r) {
      if (r.notModified) return;   // 바뀐 것 없음(304)
      if (r.ok && r.data && (r.data.sha || r.data.content !== undefined)) {
        var sha = r.data.sha || '';
        if (sha && sha === S.dashSha) return;
        S.dashSha = sha;
        S.dashMissing = false;
        var txt = '';
        if (r.data.content && r.data.encoding !== 'none') txt = decodeB64Utf8(r.data.content);
        if (!txt && r.data.sha) {
          return api('/repos/' + CHAT_REPO + '/git/blobs/' + r.data.sha).then(function (r2) {
            if (r2.ok && r2.data && r2.data.content) applyDashboard(parseJsonSafe(decodeB64Utf8(r2.data.content)));
          }).catch(function () {});
        }
        applyDashboard(parseJsonSafe(txt));
        return;
      }
      if (r.status === 404) {
        S.dashMissing = true;
        S.dashSha = '';
        applyDashboard(null);
        return;
      }
      renderSyncNote();
    }).catch(function () {});
  }

  function applyDashboard(raw) {
    DASH = normalizeDashboard(raw);
    // 어떤 카드가 dashboard.json 실데이터인지 기록 (아니면 기본값 — 화면에 꼭 표기)
    S.dashKeys = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      ['pickles', 'ddays', 'todos', 'pipelines', 'quick_actions', 'channels'].forEach(function (k) {
        if (Array.isArray(raw[k]) && raw[k].length) S.dashKeys[k] = true;
      });
    }
    S.dashUpdated = DASH.updated_at || '';
    renderDash();
  }

  // 카드 출처·기준 시각: dashboard.json 실데이터인지, 기본값인지
  function dashShortTime(s) {
    var t = String(s || '').trim();
    var m = /^\d{4}-(\d{1,2})-(\d{1,2})[ T]+(\d{2}:\d{2})/.exec(t);
    if (m) return Number(m[1]) + '/' + Number(m[2]) + ' ' + m[3];
    if (/^\d{2}:\d{2}$/.test(t)) return t;
    return '';
  }
  function dashSrc(key, short) {
    if (S.dashKeys && S.dashKeys[key]) {
      var t = dashShortTime(S.dashUpdated);
      if (short) return 'dash' + (t ? ' ' + t : '');
      return 'dashboard.json' + (t ? ' ' + t : '');
    }
    return short ? '기본값' : '기본값 · 갱신 필요';
  }

  function renderDash() {
    renderChipRoles();
    renderKpi();
    renderPickles();
    renderDdays();
    renderTodos();
    renderChannels();
    renderPipelines();
    renderQuickActions();
    renderSyncNote();
    aoPaintDashHint();
  }

  // 방을 바꾼다 — 💬 채팅방(Issue #3·설정 이슈) ↔ 📈 주식토론(Issue #2). 캐시·미읽음·상태는 방별로 그대로 남는다
  function paintRoomUI() {
    var stock = S.active === 'stock';
    input.placeholder = stock
      ? '종목·지수·근거·리스크·관점 (Issue #' + STOCK_ISSUE + ')'
      : '메시지를 입력하세요 (이미지는 붙여넣기)';
    autoGrow();
    var hint = $('composerHint');
    if (hint) {
      hint.innerHTML = stock
        ? '👑 <b>bykosh</b> 이름으로 📈 주식토론방(#' + esc(STOCK_ISSUE) + ')에 보냅니다'
        : '👑 <b>bykosh</b> 이름으로 보냅니다';
    }
  }

  function switchRoom(key) {
    if (!S.rooms[key]) return;
    S.active = key;
    var R = S.rooms[key];
    R.unread = 0;
    renderRepoLine();
    paintRoomUI();
    updateUnreadUI();
    renderFilterCounts();
    if (R.roomState === 'ready') {
      if (R.comments.length) render({ force: true, smooth: false });
      else paintState();
    } else {
      paintState();
    }
    if (hasAuth() && R.roomState !== 'no-token') fetchComments(true, key);
  }

  function setView(v, opts) {
    if (v !== 'dash' && v !== 'stock') v = 'chat';
    S.view = v;
    var isDash = v === 'dash';
    document.body.classList.toggle('view-dash', isDash);
    document.body.classList.toggle('view-stock', v === 'stock');
    var tabs = { chat: $('tabChat'), dash: $('tabDash'), stock: $('tabStock') };
    Object.keys(tabs).forEach(function (k) {
      var b = tabs[k];
      if (!b) return;
      var on = k === v;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (!opts || !opts.silent) store(VIEW_KEY, v);
    // 📈 주식토론 탭 → Issue #2, 💬 채팅방·📊 대시보드 → Issue #3
    switchRoom(v === 'stock' ? 'stock' : 'chat');
    if (isDash) renderDash();
    else if (S.comments && S.comments.length) scrollBottom();
  }

  function initDash() {
    var tc = $('tabChat'), td = $('tabDash'), ts = $('tabStock');
    if (tc) tc.addEventListener('click', function () { setView('chat'); });
    if (td) td.addEventListener('click', function () { setView('dash'); });
    if (ts) ts.addEventListener('click', function () { setView('stock'); });
    renderDash();
    var saved = read(VIEW_KEY);
    setView((saved === 'dash' || saved === 'stock') ? saved : 'chat', { silent: true });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) renderDash();
    });
  }

  /* ================= ⚡ 1탭 업무 지시판 ================= */
  // 두 화면(⚡ 빠른 지시 카드 · 1탭 업무 지시판)의 프리셋은 한 곳 — dashboard.json quick_actions
  function qbPresets() {
    var list = (DASH && DASH.quick_actions && DASH.quick_actions.length)
      ? DASH.quick_actions
      : DEFAULT_DASHBOARD.quick_actions;
    return (list || []).map(function (q) {
      var raw = String(q.label || '').trim();
      var ico = '⚡', label = raw;
      var m = /^(\S+)\s+(.+)$/.exec(raw);
      // 앞 토막이 이모지(한글 없음·짧은 토막)면 아이콘으로 뗀다
      if (m && m[1].length <= 4 && !/[\uAC00-\uD7A3]/.test(m[1])) { ico = m[1]; label = m[2]; }
      return { ico: ico, label: label, text: String(q.text || raw) };
    });
  }
  function qbRenderPresets() {
    var el = $('qbPresets');
    if (!el) return;
    el.innerHTML = '';
    qbPresets().forEach(function (pr) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'qb-p';
      b.textContent = pr.ico + ' ' + pr.label;
      b.title = pr.text;
      b.addEventListener('click', function () {
        var inp = $('qbInput');
        if (inp) inp.value = pr.text;
        qbDoCopy(pr.text);
      });
      el.appendChild(b);
    });
  }
  var PEOPLE = [
    { who: '전체', face: '🐾', cls: '' },
    { who: '코쿨', face: '🎛️', cls: 'kokul' },
    { who: '코줍', face: '⚡', cls: 'kojup' },
    { who: '코글', face: '🧑‍💻', cls: 'kogeul' },
    { who: '코랩', face: '🌸', cls: 'korap' },
    { who: '코웹', face: '🌐', cls: 'koweb' },
    { who: '코비', face: '📊', cls: 'kobi' },
    { who: '뮤뮤', face: '🪄', cls: 'mumu' },
    { who: '뮤이', face: '🔮', cls: 'mui' },
    { who: '버드', face: '🐦', cls: 'bird' },
    { who: '제미나이', face: '✨', cls: 'gemini' },
    { who: '안티그래비티', face: '🚀', cls: 'antigravity' }
  ];
  var QB_WHO = PEOPLE;
  var QB_MAX_RECENT = 5;
  var QBK = {
    open: 'pickleRoom.dir.open',
    pick: 'pickleRoom.dir.pick',
    auto: 'pickleRoom.dir.auto',
    ids: 'pickleRoom.dir.ids',
    who: 'pickleRoom.dir.w.',
    body: 'pickleRoom.dir.b.',
    at: 'pickleRoom.dir.t.'
  };
  var QB = { who: '전체' };

  function qbIssueUrl() {
    return 'https://github.com/' + S.repo + '/issues/' + encodeURIComponent(S.issue);
  }
  function qbPaintIssue() {
    var a = $('qbIssue');
    if (!a) return;
    a.href = qbIssueUrl();
    a.title = S.repo + ' Issue #' + S.issue + ' 열기';
    a.textContent = 'Issue #' + S.issue + ' ↗';
  }
  function qbSay(msg, kind) {
    var el = $('qbStatus');
    if (!el) return;
    el.textContent = msg;
    el.className = 'qb-status' + (kind ? ' ' + kind : '');
  }
  // 클립보드: 보안 컨텍스트에서는 API, 아니면 예전 방식으로도 시도
  function qbLegacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-2000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    var ok = false;
    try {
      ta.focus();
      ta.select();
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(ta);
    if (!ok) throw new Error('copy-failed');
    return true;
  }
  function qbCopyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () {
        try { qbLegacyCopy(text); return true; } catch (e) { throw new Error('copy-failed'); }
      });
    }
    return new Promise(function (resolve, reject) {
      try { qbLegacyCopy(text); resolve(true); } catch (e) { reject(e); }
    });
  }

  function qbSetWho(who) {
    QB.who = who;
    store(QBK.pick, who);
    var el = $('qbWho');
    if (!el) return;
    Array.prototype.forEach.call(el.querySelectorAll('.chip'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-who') === who ? 'true' : 'false');
    });
    qbSay('담당: ' + who + ' — 지시를 누르면 [지시/@' + who + '] 로 복사됩니다.', '');
  }

  function qbSaveRecent(who, body) {
    var id = 'd' + Date.now();
    try {
      localStorage.setItem(QBK.who + id, who);
      localStorage.setItem(QBK.body + id, body);
      localStorage.setItem(QBK.at + id, String(Date.now()));
      var ids = read(QBK.ids) ? JSON.parse(read(QBK.ids)) : [];
      if (!Array.isArray(ids)) ids = [];
      ids.unshift(id);
      while (ids.length > QB_MAX_RECENT) {
        var drop = ids.pop();
        localStorage.removeItem(QBK.who + drop);
        localStorage.removeItem(QBK.body + drop);
        localStorage.removeItem(QBK.at + drop);
      }
      store(QBK.ids, JSON.stringify(ids));
    } catch (e) {}
    qbRenderRecent();
  }

  function qbRenderRecent() {
    var box = $('qbRecent');
    if (!box) return;
    box.innerHTML = '';
    var ids = [];
    try { ids = JSON.parse(read(QBK.ids) || '[]'); } catch (e) { ids = []; }
    if (!Array.isArray(ids)) ids = [];
    var shown = 0;
    ids.slice(0, QB_MAX_RECENT).forEach(function (id) {
      var who = read(QBK.who + id) || '전체';
      var body = read(QBK.body + id) || '';
      if (!body) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'qb-rec';
      b.title = '다시 복사 · [지시/@' + who + '] ' + body;
      var w = document.createElement('span');
      w.className = 'qb-rec-who';
      w.textContent = '@' + who;
      var tx = document.createElement('span');
      tx.className = 'qb-rec-tx';
      tx.textContent = body;
      var cp = document.createElement('span');
      cp.className = 'qb-rec-cp';
      cp.textContent = '복사';
      b.appendChild(w);
      b.appendChild(tx);
      b.appendChild(cp);
      b.addEventListener('click', function () {
        var prev = QB.who;
        QB.who = who;
        qbDoCopy(body);
        QB.who = prev;
      });
      box.appendChild(b);
      shown++;
    });
    box.hidden = shown === 0;
  }

  function qbDoCopy(body) {
    body = String(body == null ? '' : body).replace(/\s+$/, '').replace(/^\s+/, '');
    if (!body) {
      qbSay('한 줄 지시를 먼저 적어 주세요.', 'err');
      var inp = $('qbInput');
      if (inp) inp.focus();
      return;
    }
    var who = QB.who;
    var text = '[지시/@' + who + '] ' + body;
    var auto = $('qbAuto');
    qbCopyText(text).then(function () {
      qbSaveRecent(who, body);
      qbSay('[지시/@' + who + '] 복사했어요 · Issue #3에 붙여넣으면 전달됩니다.', 'ok');
      if (auto && auto.checked) {
        try { window.open(qbIssueUrl(), '_blank', 'noopener'); } catch (e) {}
      }
    }).catch(function () {
      qbSay('복사가 막혔어요. 이 문장을 직접 선택해 복사해 주세요: ' + text, 'err');
    });
  }

  /* ================= 🤖 자율 가동 오더 ================= */
  // bykosh 님 지시(2026-12-20, 코줍 전달): "피클들에게 '알아서 할 일 찾아서 진행해'라고 바로 오더할 수 있는 버튼/기능"
  // 원클릭에 가까운 빠른 오더 + 오발송 방지: 모달에서 대상·분야를 고르고 문구를 확인·수정한 뒤에만 Issue #3로 보낸다.
  // 자율 가동 오더 대상 — 빠른 지시판(PEOPLE)과 같은 목록을 재사용한다
  var AO_WHO = PEOPLE.filter(function (o) { return ['전체', '코쿨', '코줍', '코글', '코랩', '코웹', '코비', '뮤이'].indexOf(o.who) !== -1; });
  // 2026-12-28 토큰 효율: 매 라운드 6피클+뮤뮤+뮤이+감지 스크립트가 읽는 오더를 핵심만 남긴 초압축 포맷으로
  var AO_FOCUS = [
    { key: '전체', label: '🧭 전체(알아서)', body: '알아서 할 일(수익화·개발·콘텐츠·검수)을 찾아 진행.' },
    { key: '수익화', label: '💰 수익화·전환', body: '수익화·전환: 상품·가격·전환 동선·결제 직전 이탈↓ 우선 — 알아서 진행.' },
    { key: '웹콘텐츠', label: '🌐 웹·콘텐츠', body: 'bykosh.com 페이지·SEO·콘텐츠 보강 우선 — 알아서 진행.' },
    { key: '앱QA', label: '📱 앱·QA', body: '앱 점검·버그 수정·실기기 QA 우선 — 알아서 진행.' },
    { key: '홍보리서치', label: '📢 홍보·리서치', body: '무료 채널 홍보·트렌드·경쟁작 조사 우선 — 알아서 진행.' }
  ];
  // 승인 선 — 결제·본인인증·개인정보·대외 최종 제출은 확인 요청
  var AO_GUARD = '승인 필요(결제·본인인증·개인정보·대외 최종 제출)는 멈추고 확인 요청.';
  // 가동 시간 프리셋 (2026-12-21 추가: "1시간, 5시간, 1일, 3일" + 직접 입력)
  var AO_TIME = [
    { hours: 0, label: '제한 없음' },
    { hours: 1, label: '1시간' },
    { hours: 5, label: '5시간' },
    { hours: 24, label: '1일' },
    { hours: 72, label: '3일' }
  ];
  var AO = { who: ['전체'], focus: '전체', timeMode: 'preset', timeHours: 0, customDays: 0, customHours: 0, busy: false };

  function aoFocusOf(key) {
    for (var i = 0; i < AO_FOCUS.length; i++) if (AO_FOCUS[i].key === key) return AO_FOCUS[i];
    return AO_FOCUS[0];
  }
  function aoWhoText() {
    if (AO.who.indexOf('전체') !== -1 || !AO.who.length) return '@전체';
    var out = [];
    AO_WHO.forEach(function (o) {
      if (o.who !== '전체' && AO.who.indexOf(o.who) !== -1) out.push('@' + o.who);
    });
    return out.length ? out.join(' ') : '@전체';
  }
  function aoWhoLabel() {
    return aoWhoText().replace(/@/g, '').split(' ').join('·') + '에게';
  }
  function aoReadNum(el) {
    if (!el) return 0;
    var n = parseInt(String(el.value == null ? '' : el.value).replace(/[^0-9]/g, ''), 10);
    if (!isFinite(n) || n < 0) n = 0;
    return n;
  }
  function aoTimeHoursOf() {
    if (AO.timeMode === 'custom') return (AO.customDays || 0) * 24 + (AO.customHours || 0);
    return AO.timeHours || 0;
  }
  function aoTimeLabelOf(hours) {
    if (AO.timeMode === 'custom') {
      var d = AO.customDays || 0, h = AO.customHours || 0;
      if (d > 0 && h > 0) return d + '일 ' + h + '시간';
      if (d > 0) return d + '일';
      return h + '시간';
    }
    for (var i = 0; i < AO_TIME.length; i++) if (AO_TIME[i].hours === hours) return AO_TIME[i].label;
    return hours + '시간';
  }
  function aoPad2(n) {
    n = Number(n) || 0;
    return (n < 10 ? '0' : '') + n;
  }
  function aoKstParts(date) {
    var out = {};
    try {
      var parts = new Intl.DateTimeFormat('en-US', {
        timeZone: KST, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).formatToParts(date);
      for (var i = 0; i < parts.length; i++) if (parts[i].type !== 'literal') out[parts[i].type] = parts[i].value;
    } catch (e) {
      var k = new Date(date.getTime() + 9 * 3600000);
      out = {
        year: String(k.getUTCFullYear()), month: aoPad2(k.getUTCMonth() + 1), day: aoPad2(k.getUTCDate()),
        hour: aoPad2(k.getUTCHours()), minute: aoPad2(k.getUTCMinutes())
      };
    }
    if (out.hour === '24') out.hour = '00';
    return out;
  }
  // 현재 시각 + 가동 시간 → KST 종료 시각. 0이거나 비어 있으면 null(제한 없음)
  function aoTimeSpec() {
    var hours = aoTimeHoursOf();
    if (!(hours > 0)) return null;
    var now = new Date();
    var end = new Date(now.getTime() + hours * 3600000);
    var a = aoKstParts(now), b = aoKstParts(end);
    var sameDay = a.year === b.year && a.month === b.month && a.day === b.day;
    var hm = aoPad2(b.hour) + ':' + aoPad2(b.minute);
    var endText = sameDay ? hm : (Number(b.month) + '/' + Number(b.day) + ' ' + hm);
    return { hours: hours, label: aoTimeLabelOf(hours), endText: endText };
  }
  function aoTextBuilt(spec) {
    if (spec === undefined) spec = aoTimeSpec();
    var when = spec ? ('~' + spec.endText + ' KST(' + spec.label + ') ') : '';
    return '[bykosh] ' + aoWhoText() + ' ' + when + aoFocusOf(AO.focus).body + ' ' + AO_GUARD;
  }
  function aoOpenError(msg) {
    var el = $('aoErr');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('show', !!msg);
  }
  function aoSyncTimeHint(spec) {
    var note = $('aoTimeNote'), hint = $('aoTimeHint'), box = $('aoTimeCustom');
    if (note) note.textContent = spec ? (spec.label + ' 동안') : '제한 없음';
    if (hint) {
      if (spec) hint.innerHTML = '<b>' + spec.label + '</b> · 종료 <b>' + spec.endText + ' KST</b>';
      else hint.textContent = '기간 제한 없이 자유롭게 가동해요';
    }
    if (box) box.classList.toggle('is-custom', AO.timeMode === 'custom');
  }
  function aoSyncTimeInputs() {
    var d = $('aoDays'), h = $('aoHours');
    var days, hours;
    if (AO.timeMode === 'custom') {
      days = AO.customDays || 0; hours = AO.customHours || 0;
    } else {
      days = Math.floor((AO.timeHours || 0) / 24); hours = (AO.timeHours || 0) % 24;
    }
    if (d) d.value = String(days);
    if (h) h.value = String(hours);
  }
  function aoSyncText() {
    var spec = aoTimeSpec();
    var ta = $('aoText');
    if (ta) ta.value = aoTextBuilt(spec);
    var note = $('aoWhoNote');
    if (note) note.textContent = aoWhoLabel();
    aoSyncTimeHint(spec);
  }
  function aoRenderChips() {
    var whoEl = $('aoWho');
    if (whoEl) {
      whoEl.innerHTML = '';
      AO_WHO.forEach(function (o) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ao-chip' + (o.cls ? ' ' + o.cls : '');
        b.setAttribute('data-ao-who', o.who);
        b.setAttribute('aria-pressed', AO.who.indexOf(o.who) !== -1 ? 'true' : 'false');
        var f = document.createElement('span');
        f.setAttribute('aria-hidden', 'true');
        f.textContent = o.face;
        b.appendChild(f);
        b.appendChild(document.createTextNode('@' + o.who));
        b.addEventListener('click', function () { aoToggleWho(o.who); });
        whoEl.appendChild(b);
      });
    }
    var focusEl = $('aoFocus');
    if (focusEl) {
      focusEl.innerHTML = '';
      AO_FOCUS.forEach(function (o) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ao-chip';
        b.setAttribute('data-ao-focus', o.key);
        b.setAttribute('aria-pressed', AO.focus === o.key ? 'true' : 'false');
        b.textContent = o.label;
        b.addEventListener('click', function () { aoSetFocus(o.key); });
        focusEl.appendChild(b);
      });
    }
    var timeEl = $('aoTime');
    if (timeEl) {
      timeEl.innerHTML = '';
      AO_TIME.forEach(function (o) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ao-chip';
        b.setAttribute('data-ao-time', String(o.hours));
        b.setAttribute('aria-pressed', (AO.timeMode === 'preset' && AO.timeHours === o.hours) ? 'true' : 'false');
        b.textContent = o.label;
        b.addEventListener('click', function () { aoSetTimePreset(o.hours); });
        timeEl.appendChild(b);
      });
      var cb = document.createElement('button');
      cb.type = 'button';
      cb.className = 'ao-chip';
      cb.setAttribute('data-ao-time', 'custom');
      cb.setAttribute('aria-pressed', AO.timeMode === 'custom' ? 'true' : 'false');
      cb.textContent = '✏️ 직접 입력';
      cb.addEventListener('click', function () { aoSetTimeCustom(); });
      timeEl.appendChild(cb);
    }
    var note = $('aoWhoNote');
    if (note) note.textContent = aoWhoLabel();
  }
  function aoToggleWho(who) {
    if (who === '전체') {
      AO.who = ['전체'];
    } else {
      var cur = AO.who.filter(function (w) { return w !== '전체'; });
      var i = cur.indexOf(who);
      if (i >= 0) cur.splice(i, 1); else cur.push(who);
      AO.who = cur.length ? cur : ['전체'];
    }
    aoRenderChips();
    aoSyncText();
    aoOpenError('');
  }
  function aoSetFocus(key) {
    AO.focus = aoFocusOf(key).key;
    aoRenderChips();
    aoSyncText();
    aoOpenError('');
  }
  function aoSetTimePreset(hours) {
    AO.timeMode = 'preset';
    AO.timeHours = hours;
    AO.customDays = 0;
    AO.customHours = 0;
    aoSyncTimeInputs();
    aoRenderChips();
    aoSyncText();
    aoOpenError('');
  }
  function aoSetTimeCustom() {
    AO.customDays = Math.min(99, aoReadNum($('aoDays')));
    AO.customHours = Math.min(99, aoReadNum($('aoHours')));
    AO.timeMode = 'custom';
    aoRenderChips();
    aoSyncText();
    aoOpenError('');
    var d = $('aoDays');
    if (d) { try { d.focus(); d.select(); } catch (e) {} }
  }
  function aoOnCustomInput() {
    var d = Math.min(99, aoReadNum($('aoDays')));
    var h = Math.min(99, aoReadNum($('aoHours')));
    AO.customDays = d;
    AO.customHours = h;
    if (d > 0 || h > 0) {
      AO.timeMode = 'custom';
    } else {
      // 0일 0시간이거나 비어 있으면 제한 없음으로 처리
      AO.timeMode = 'preset';
      AO.timeHours = 0;
    }
    aoRenderChips();
    aoSyncText();
    aoOpenError('');
  }
  // 토큰 유무에 따른 전송 버튼 문구·안내
  function aoPaintModalState() {
    var hasToken = hasAuth();
    var txt = $('aoSendTxt'), note = $('aoStatusNote');
    if (txt) txt.textContent = hasToken ? '🚀 Issue #3에 바로 오더 보내기' : '📝 입력창에 채우고 채팅방으로';
    if (note) note.innerHTML = hasToken
      ? (isWorkerMode() ? '일회용 코드로 연결돼 있어요 · 보내면 <b>bykosh</b> 님 이름으로 Issue #3에 바로 댓글로 등록돼요.'
        : 'GitHub 토큰이 연결돼 있어요 · 보내면 <b>bykosh</b> 님 이름으로 Issue #3에 바로 댓글로 등록돼요.')
      : '아직 연결되지 않아 지금은 <b>채팅 입력창에 문구를 채워</b> 드려요. 일회용 코드나 GitHub 토큰을 연결하면 여기서 Issue #3로 바로 보낼 수 있어요.';
  }
  function aoPaintDashHint() {
    var note = $('dbAutoNote');
    if (!note) return;
    note.textContent = hasAuth()
      ? ((isWorkerMode() ? '일회용 코드 연결됨' : 'GitHub 토큰 연결됨') + ' · 버튼을 누르면 대상·분야를 고르고 Issue #3로 바로 보내요.')
      : '연결되지 않았을 때는 누르면 문구를 채팅 입력창에 채워 드려요. 대상·분야를 고른 뒤 보내기 전에 문구를 확인해요.';
  }
  function openAutoOrder() {
    var ov = $('autoOrderOverlay');
    if (!ov) return;
    // 오발송 방지: 열 때마다 기본값(@전체 · 전체(알아서) · 제한 없음)으로 시작하고 현재 시각 기준으로 다시 계산한다
    AO.who = ['전체'];
    AO.focus = '전체';
    AO.timeMode = 'preset';
    AO.timeHours = 0;
    AO.customDays = 0;
    AO.customHours = 0;
    aoSyncTimeInputs();
    aoRenderChips();
    aoSyncText();
    aoOpenError('');
    aoPaintModalState();
    openModal(ov);
  }
  function closeAutoOrder() {
    var ov = $('autoOrderOverlay');
    if (!ov || ov.hidden) return;
    closeModal(ov);
  }
  function aoSendOrder() {
    if (AO.busy) return;
    var ta = $('aoText');
    var text = String(ta ? ta.value : '').replace(/^\s+/, '').replace(/\s+$/, '');
    if (!text) { aoOpenError('오더 문구를 입력해 주세요.'); if (ta) ta.focus(); return; }
    if (text.indexOf('[bykosh]') !== 0) text = '[bykosh] ' + text;
    aoOpenError('');

    // 연결이 없으면 → 채팅 입력창에 문구를 채우고 채팅방으로 이동 + 접속 안내
    if (!hasAuth()) {
      closeAutoOrder();
      if (S.view !== 'chat' || S.active !== 'chat') setView('chat');
      input.value = text;
      autoGrow();
      setSendUI();
      try { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
      try { input.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e2) {}
      toast('문구를 입력창에 채웠어요 · 연결하면 Issue #3로 바로 보낼 수 있어요');
      return;
    }

    var chatR = S.rooms.chat;
    if (chatR.roomState === 'no-issue') { aoOpenError('먼저 채팅방(Issue #3)을 만들어 주세요.'); return; }
    if (chatR.roomState === 'no-repo') { aoOpenError('저장소를 먼저 확인해 주세요. 설정(⚙)에서 저장소를 지정할 수 있어요.'); return; }
    if (chatR.roomState !== 'ready') { aoOpenError('연결을 확인하는 중이에요. 잠시 후 다시 눌러 주세요.'); return; }

    AO.busy = true;
    var btn = $('aoSend');
    setBtnLoading(btn, true);
    api(commentsPathFor('chat'), { method: 'POST', body: { body: text } }).then(function (r) {
      if (!r.ok) throw new Error(errText(r));
      var c = r.data;
      if (c && c.id) {
        chatR.comments.push(c);
        if (Number(c.id) > chatR.lastMaxId) chatR.lastMaxId = Number(c.id);
        bumpRoomWithOwn(chatR, c);
      }
      toast('자율 가동 오더를 Issue #3에 보냈어요', 'ok');
      closeAutoOrder();
      ensureOwnMessageVisible();
      setView('chat');
      render({ force: true, smooth: true });
      clearUnread();
      fetchComments(true, 'chat');
    }).catch(function (e) {
      var msg = e && e.message ? e.message : '네트워크 오류';
      aoOpenError('전송 실패 · ' + msg);
      toast('전송 실패 · ' + msg, 'err');
    }).finally(function () {
      AO.busy = false;
      setBtnLoading(btn, false);
    });
  }
  function initAutoOrder() {
    var ov = $('autoOrderOverlay');
    if (!ov) return;
    var dbBtn = $('dbAutoBtn');
    if (dbBtn) dbBtn.addEventListener('click', function () { openAutoOrder(); });
    var chatBtn = $('chatAutoBtn');
    if (chatBtn) chatBtn.addEventListener('click', function () { openAutoOrder(); });
    var closeBtn = $('aoClose'), cancelBtn = $('aoCancel');
    if (closeBtn) closeBtn.addEventListener('click', closeAutoOrder);
    if (cancelBtn) cancelBtn.addEventListener('click', closeAutoOrder);
    var sendBtn2 = $('aoSend');
    if (sendBtn2) sendBtn2.addEventListener('click', aoSendOrder);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeAutoOrder(); });
    var ta = $('aoText');
    if (ta) ta.addEventListener('input', function () { aoOpenError(''); });
    ['aoDays', 'aoHours'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', aoOnCustomInput);
    });
    aoPaintDashHint();
  }

  /* ================= 📋 핵심 컨텍스트 복사 · 상단 도구 (2026-12-28) ================= */
  // 결정 필요 + 최근 완료·핵심만 추려 다른 AI·채팅에 바로 붙여넣을 초압축 문맥을 만든다(반복 로그·장식 마크다운·URL 제외).
  var CTX_MAX_ITEMS = 6;
  function buildCoreContext() {
    var R = room();
    var parts = aoKstParts(new Date());
    var stampTxt = Number(parts.month) + '/' + Number(parts.day) + ' ' + parts.hour + ':' + parts.minute + ' KST';
    var roomLbl = (S.active === 'stock' ? '주식토론 Issue #' + STOCK_ISSUE : '채팅방 Issue #' + (S.issue || DEFAULTS.issue));
    var wait = collectWaitGroups();
    var srcCount = 0, srcChars = 0;
    (R.comments || []).forEach(function (c) {
      if (c && !c.__pending) { srcCount++; srcChars += String(c.body || '').length; }
    });
    var lines = ['[AI 오피스 핵심] ' + stampTxt + ' · ' + roomLbl + ' · 로드 ' + srcCount + '건'];
    // 1) 결정 필요 — status.json 대기 항목
    var wLines = [];
    (wait.groups || []).forEach(function (g) {
      (g.items || []).forEach(function (it) {
        var raw = String(it.text || '');
        if (!raw || raw === WAIT_EMPTY_MSG) return;
        var txt = cleanActivity(raw, 96);
        if (!txt) return;
        var opt = (it.options && it.options.length)
          ? ' (선택: ' + it.options.slice(0, 4).map(function (o) { return maskName(String(o)).slice(0, 24); }).join(' / ') + ')'
          : '';
        wLines.push('- ' + g.key + ': ' + txt + opt);
      });
    });
    if (!wLines.length && wait.total) wLines.push('- ' + wait.total + '건 (상세는 결정 필요 배지)');
    lines.push('■ 결정 필요 ' + (wait.total || 0) + '건');
    lines = lines.concat(wLines.slice(0, 6));
    // 2) 최근 완료·핵심 — 최신순, 피클별 최신 1건을 먼저(부족하면 2건까지)
    function collectCore(capPerWho) {
      var cnt = {}, out = [];
      for (var i = (R.comments || []).length - 1; i >= 0 && out.length < CTX_MAX_ITEMS; i--) {
        var c = R.comments[i];
        if (!c || c.__pending) continue;
        var p = parsedOf(c);
        if (!p || !p.who || p.who.who === 'me') continue;
        if (!isCoreMessage(p)) continue;
        var w = p.who.who;
        if ((cnt[w] || 0) >= capPerWho) continue;
        var tx = cleanActivity(headTextOf(p), 108);
        if (!tx) continue;
        cnt[w] = (cnt[w] || 0) + 1;
        out.push('- ' + fmtTime(c.created_at) + ' ' + p.who.name + ': ' + tx);
      }
      return out;
    }
    var core = collectCore(1);
    if (core.length < 3) core = collectCore(2);
    lines.push('■ 최근 완료·핵심 ' + core.length + '건');
    lines = lines.concat(core.length ? core : ['- 없음']);
    var text = lines.join('\n');
    return { text: text, srcCount: srcCount, srcChars: srcChars, outChars: text.length };
  }
  function copyCoreContext(btn) {
    var res;
    try { res = buildCoreContext(); } catch (e) { toast('핵심 문맥을 만들지 못했어요', 'err'); return; }
    if (!res || !res.text) { toast('복사할 핵심 내용이 없어요'); return; }
    qbCopyText(res.text).then(function () {
      var pct = res.srcChars ? Math.max(0, Math.round((1 - res.outChars / res.srcChars) * 100)) : 0;
      toast('핵심 컨텍스트 복사 · ' + res.srcChars.toLocaleString('ko-KR') + '자 → ' + res.outChars.toLocaleString('ko-KR') + '자 (' + pct + '% 절감)', 'ok');
      if (btn) {
        var orig = btn.getAttribute('data-label') || '📋 핵심 복사';
        btn.classList.add('ok');
        btn.textContent = '✓ 복사됨';
        setTimeout(function () { btn.classList.remove('ok'); btn.textContent = orig; }, 1600);
      }
    }).catch(function () { toast('클립보드 복사가 막혔어요', 'err'); });
  }
  // ⚡ 지시 — 모바일에서 접힌 헤더를 펼치고 1탭 업무 지시판으로 바로 이동
  function openQuickDirective() {
    var board = $('qboard');
    if (!board) return;
    if (hdrMobile()) {
      var hdr = document.querySelector('header');
      if (hdr && hdr.classList.contains('hdr-collapsed')) { hdrApply(true); store(HDR_KEY, '1'); }
    }
    if (!board.classList.contains('is-open')) {
      board.classList.add('is-open');
      var t = $('qbToggle');
      if (t) t.setAttribute('aria-expanded', 'true');
      store(QBK.open, '1');
    }
    try { board.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
    var inp = $('qbInput');
    if (inp) { try { inp.focus({ preventScroll: true }); } catch (e2) { try { inp.focus(); } catch (e3) {} } }
    toast('1탭 업무 지시판을 열었어요 — 담당·지시를 고르고 복사하세요');
  }
  function initChatBar() {
    var cbtn = $('ctxCopyBtn');
    if (cbtn) cbtn.addEventListener('click', function () { copyCoreContext(cbtn); });
    var qbtn = $('qbJumpBtn');
    if (qbtn) qbtn.addEventListener('click', openQuickDirective);
    var obtn = $('chatOrderBtn');
    if (obtn) obtn.addEventListener('click', function () { openAutoOrder(); });
    var wbtn = $('chatWaitBtn');
    if (wbtn) wbtn.addEventListener('click', function () { openWaitPanel(wbtn, ''); });
  }

  /* ================= 상단 컴팩트 헤더 (모바일 기본 접힘) ================= */
  var HDR_KEY = 'pickleRoom.hdrOpen';
  function hdrMobile() {
    try { return window.matchMedia('(max-width:959px)').matches; } catch (e) { return false; }
  }
  function hdrApply(open) {
    var hdr = document.querySelector('header');
    var btn = $('hdrToggle');
    if (!hdr) return;
    if (!hdrMobile()) { hdr.classList.remove('hdr-collapsed'); hdr.classList.add('hdr-open'); if (btn) btn.setAttribute('aria-expanded', 'true'); return; }
    hdr.classList.toggle('hdr-collapsed', !open);
    hdr.classList.toggle('hdr-open', !!open);
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function initHdrToggle() {
    var btn = $('hdrToggle');
    // 기본은 접힘 — 저장된 값이 '펼침'일 때만 펼친다
    hdrApply(read(HDR_KEY) === '1');
    if (btn) {
      btn.addEventListener('click', function () {
        var hdr = document.querySelector('header');
        var next = !!hdr && hdr.classList.contains('hdr-collapsed');
        hdrApply(next);
        store(HDR_KEY, next ? '1' : '0');
      });
    }
    try {
      var mq = window.matchMedia('(max-width:959px)');
      var onChange = function () { hdrApply(read(HDR_KEY) === '1'); };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    } catch (e) {}
  }

  function initQuickBoard() {
    var board = $('qboard');
    var toggle = $('qbToggle');
    if (!board || !toggle) return;

    var savedOpen = read(QBK.open);
    // 기본은 접힘 — 첫 화면에서 채팅·현황 카드가 밀리지 않게
    var isOpen = savedOpen === '1';
    board.classList.toggle('is-open', isOpen);
    toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    toggle.addEventListener('click', function () {
      var next = !board.classList.contains('is-open');
      board.classList.toggle('is-open', next);
      toggle.setAttribute('aria-expanded', next ? 'true' : 'false');
      store(QBK.open, next ? '1' : '0');
    });

    var whoEl = $('qbWho');
    QB_WHO.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (o.cls ? ' ' + o.cls : '');
      b.setAttribute('data-who', o.who);
      b.setAttribute('aria-pressed', 'false');
      var f = document.createElement('span');
      f.className = 'face';
      f.setAttribute('aria-hidden', 'true');
      f.textContent = o.face;
      b.appendChild(f);
      b.appendChild(document.createTextNode(o.who));
      b.addEventListener('click', function () { qbSetWho(o.who); });
      whoEl.appendChild(b);
    });
    qbSetWho(read(QBK.pick) || '전체');

    var presetEl = $('qbPresets');
    if (presetEl) qbRenderPresets();

    var auto = $('qbAuto');
    if (auto) {
      auto.checked = read(QBK.auto) === '1';
      auto.addEventListener('change', function () {
        store(QBK.auto, auto.checked ? '1' : '0');
        qbSay(auto.checked
          ? '복사할 때마다 Issue #3을 새 탭으로 엽니다.'
          : '복사만 하고 Issue #3은 직접 열기로 합니다.', '');
      });
    }

    var copyBtn = $('qbCopy');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      var inp = $('qbInput');
      qbDoCopy(inp ? inp.value : '');
    });
    var inp = $('qbInput');
    if (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        if (e.isComposing) return;
        e.preventDefault();
        qbDoCopy(inp.value);
      });
    }

    qbPaintIssue();
    qbRenderRecent();
  }

  function initAccordions() {
    Array.prototype.forEach.call(document.querySelectorAll('.acc-head'), function (head) {
      var body = document.getElementById(head.getAttribute('aria-controls'));
      if (!body) return;
      var open = head.getAttribute('aria-expanded') === 'true';
      body.hidden = !open;
      head.addEventListener('click', function () {
        var next = head.getAttribute('aria-expanded') !== 'true';
        head.setAttribute('aria-expanded', next ? 'true' : 'false');
        body.hidden = !next;
      });
    });
  }

  /* ================= 📈 주식토론 가이드 (Issue #2) ================= */
  var SG_KEY = 'pickleRoom.sgOpen';
  function stockTemplate(topic) {
    var t = String(topic == null ? '' : topic).trim();
    return '① 종목·지수:' + (t ? ' ' + t : '') + '\n'
      + '② 핵심 근거·수치·뉴스:\n'
      + '③ 리스크·반론 포인트:\n'
      + '④ 포지션 관점: (매수 관심 / 관망 / 경계)';
  }
  function insertComposer(text) {
    var cur = input.value.replace(/\s+$/, '');
    input.value = cur ? cur + '\n' + text : text;
    input.focus();
    autoGrow();
    setSendUI();
    try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
    input.scrollTop = input.scrollHeight;
  }
  function initStockGuide() {
    var g = $('stockGuide'), t = $('sgToggle'), body = $('sgBody');
    if (!g || !t || !body) return;
    function apply(on) {
      body.hidden = !on;
      t.setAttribute('aria-expanded', on ? 'true' : 'false');
      var more = $('sgMore');
      if (more) more.textContent = on ? '접기 ▴' : '템플릿·주제 넣기 ▾';
    }
    apply(read(SG_KEY) === '1');
    t.addEventListener('click', function () {
      var next = body.hidden;
      apply(next);
      store(SG_KEY, next ? '1' : '0');
    });
    function applyTopic(topic) {
      insertComposer(stockTemplate(topic));
      apply(false);
      store(SG_KEY, '0');
      toast('4단계 양식을 입력창에 채웠어요 ✏️', 'ok');
    }
    var ins = $('sgInsert'), topicInp = $('sgTopic');
    if (ins) ins.addEventListener('click', function () {
      applyTopic(topicInp ? topicInp.value : '');
      if (topicInp) topicInp.value = '';
    });
    if (topicInp) topicInp.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      applyTopic(topicInp.value);
      topicInp.value = '';
    });
    Array.prototype.forEach.call(g.querySelectorAll('.sg-chip'), function (b) {
      b.addEventListener('click', function () { applyTopic(b.getAttribute('data-topic') || ''); });
    });
  }

  /* ================= 시작 ================= */
  initAccordions();
  initStockGuide();
  initDash();
  initWaitPanel();
  loadPrefs();
  S.longFold = read(FOLD_KEY) !== '0';   // 긴 댓글 접기 기본 켜짐
  initFilterUI();
  initAutoOrder();
  initChatBar();
  renderRepoLine();
  initQuickBoard();
  initHdrToggle();
  renderStatusBar();
  paintNotifyBtn();
  autoGrow();
  setSendUI();
  bootstrap();
})();
