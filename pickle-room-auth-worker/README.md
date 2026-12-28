# pickle-room-auth-worker

`bykosh.com/pickle-room/`을 **외부/피시방 PC**에서 열 때, GitHub PAT(Personal Access Token)를
브라우저에 절대 넣지 않고 **일회용 코드(OTP, 8자리)** 로 인증해 쓸 수 있게 하는
**Cloudflare Worker + KV + Durable Object (무료 티어 호환)** 인증 프록시입니다.

- **기존 `bykosh.com/pickle-room/` 본판과 `minwon24-guide` `main`은 이 디렉터리 밖에서 전혀 수정하지 않았습니다.**
- **실제 Cloudflare 배포·Secret 등록·본판 전환은 bykosh 승인 후에만 진행합니다.** (아래 「실배포·시크릿 중단선」 참고)
- 브라우저는 GitHub 토큰을 본 적도, 저장한 적도 없습니다. GitHub 토큰은 Worker Secret `GITHUB_TOKEN`으로만
  보관되고, Worker가 고정된 GitHub API 주소로만 서버 간 요청에 실어 보냅니다.
- OTP 발급/소비와 레이트리밋 카운터는 **Durable Object `AuthCoordinator`(단일 쓰기)** 가 단일 스레드로
  처리합니다. 세션 레코드만 KV(`sess:<SHA-256>` 해시)에 저장합니다.

---

## 1. 아키텍처

```
[관리자(서버/CLI)] --(Bearer ADMIN_SECRET)--> POST /auth/issue
                                                │  8자리 OTP 생성(crypto.getRandomValues, 거부 샘플링)
                                                │  AuthCoordinator DO(단일 객체)에 SHA-256 해시만 저장, TTL 300초
                                                ▼
[외부/피시방 PC 브라우저] --(JSON {code})--> POST /auth/redeem
                                                │  AuthCoordinator DO에서 IP·전역 슬롯 원자적 예약(선예약) → 한도 초과면 429
                                                │  해시 일치 → DO 안에서 즉시 삭제(1회용) + used 표식 (원자적·단일 쓰기)
                                                │  32바이트 세션 토큰 생성 → KV에는 SHA-256 해시만 저장(7200초 고정)
                                                ▼
                                       Set-Cookie: __Host-pickle_session=…;
                                         HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=7200

[브라우저] --(쿠키 자동 전송)--> Worker
   GET  /api/issue/comments?page=&per_page=&since=   → https://api.github.com/repos/bunsinkomo/pickle-chat/issues/3/comments
   POST /api/issue/comments  {body}                  → https://api.github.com/repos/bunsinkomo/pickle-chat/issues/3/comments
   GET  /api/status                                  → https://api.github.com/repos/bunsinkomo/pickle-chat/contents/status.json?ref=main
                                                │  Worker가 서버 측에서만 Authorization: Bearer <GITHUB_TOKEN> 부착
                                                │  redirect: 'manual' (토큰이 다른 호스트로 넘어가지 않음)
                                                ▼
                                       [api.github.com]  ← 브라우저에는 토큰이 절대 전달되지 않음
```

Worker는 OTP 입력과 댓글 읽기/쓰기를 바로 해볼 수 있는 **최소 게이트웨이 페이지(`/`)** 도 함께 제공합니다.
(`/`, `/app.js`, `/app.css` — 외부 리소스 0, `textContent`만 사용, `localStorage`/`sessionStorage` 미사용)

> 실제 `pickle-room` 본판 연동(OTP 모드 추가, `localStorage` 토큰 저장 제거, `connect-src`에 인증 도메인 추가 등)은
> **별도 승인 후 다음 단계**입니다. 이 디렉터리는 그 연동 전 단계로, 본판은 손대지 않았습니다.

---

## 2. 디렉터리 구성

| 파일 | 설명 |
|---|---|
| `src/index.js` | Worker 엔트리포인트. 고정 라우트만 존재, 공통 보안 헤더·CORS 적용, 필수 설정 누락 시 503 fail-closed, `AuthCoordinator` DO export |
| `src/config.js` | 고정 보안 상수(OTP 8자리 — `FIXED.OTP_LENGTH` 단일 정의, TTL 300초, 세션 7200초, 쿠키 이름, 허용 repo/issue/경로)와 Origin 화이트리스트 |
| `src/crypto.js` | Web Crypto 유틸: OTP 생성(거부 샘플링), SHA-256, 상수 시간 비교, 세션 토큰, HTML 이스케이프. `OTP_LENGTH`는 `config.js`의 `FIXED.OTP_LENGTH`를 읽음 |
| `src/http.js` | JSON 응답, 보안 헤더, CORS, Origin/Referer CSRF 검사, Content-Type 검증, **스트림 바이트 상한 바디 리더**, 쿠키, `IP_HASH_SALT` 기반 IP 해시 |
| `src/auth.js` | `/auth/issue`, `/auth/redeem`, `/auth/session`, `/auth/logout`. 선예약(atomic reservation) 레이트리밋, OTP 1회 소비, 일반화된 503 |
| `src/store.js` | 저장소 라우팅: `AUTH_COORDINATOR` 바인딩이 있으면 DO, 없으면 KV + isolate 키별 뮤텍스 폴백. `REQUIRE_COORDINATOR=1`이면 바인딩 부재 시 fail-closed |
| `src/coordinator.js` | **Durable Object `AuthCoordinator`** — OTP issue/consume·레이트리밋 예약을 단일 객체에서 직렬 처리(교차 isolate/콜로 원자성) |
| `src/limits.js` | DO와 KV 폴백이 공유하는 순수 예약 카운터 알고리즘(`reserveRedeemWith`/`releaseRedeemWith`/`reserveAdminWith`/`releaseAdminWith`) |
| `src/proxy.js` | 화이트리스트 GitHub 프록시: 댓글 조회/작성, `status.json` 읽기, 응답 필드 세탁(sanitize) |
| `src/audit.js` | 감사 로그(허용 필드만: 시각·액션·IP SHA-256 해시 등) — 코드/토큰/시크릿/본문 기록 금지 |
| `src/client.js` | 최소 게이트웨이 페이지(HTML/CSS/JS 문자열) — CSP `self`만, DOM `textContent`만 사용 |
| `wrangler.toml` | Worker 이름·엔트리·KV 바인딩(`AUTH_KV`)·DO 바인딩(`AUTH_COORDINATOR`)·`new_sqlite_classes` 마이그레이션·`REQUIRE_COORDINATOR="1"`·`ALLOWED_ORIGINS`. **시크릿 값 없음** |
| `.dev.vars.example` | 로컬 개발용 환경변수 자리표시자 예시(`GITHUB_TOKEN`, `ADMIN_SECRET`, `IP_HASH_SALT`, `ALLOWED_ORIGINS`). 실제 `.dev.vars`는 git-ignore |
| `test/*.test.js` (8파일 + helpers) | `node --test` 기반 로컬/보안 단위 테스트 **111건** (외부 의존성 0) |
| `package.json` | ESM, `npm test` = `node --test test/*.test.js`, 런타임 의존성 없음 |

---

## 3. API 명세

모든 응답에는 공통으로 `Cache-Control: no-store`, `Pragma: no-cache`, `Content-Security-Policy`,
`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
`Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy`가 붙습니다.

| Method | Path | 인증 | 요청 | 성공 응답 | 실패 응답 |
|---|---|---|---|---|---|
| `POST` | `/auth/issue` | `Authorization: Bearer <ADMIN_SECRET>` (상수 시간 비교). **브라우저 Origin/Referer가 있으면 403** | JSON `{}` 또는 빈 본문 | `200 { ok, code, expires_at, expires_in: 300 }` | `401 unauthorized` (원인 불구분), `403`, `415`, `429`, **`503 service_unavailable`** (일반화 — 어떤 시크릿이 빠졌는지 비노출) |
| `POST` | `/auth/redeem` | 없음(OTP 자체) + 허용 Origin 필수 + `Content-Type: application/json` | `{ "code": "8자리" }` | `200 { ok, authenticated: true, expires_at, expires_in: 7200 }` + `Set-Cookie: __Host-pickle_session=…; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=7200` | `401 { ok:false, error:"unauthorized" }` (없음/만료/오형식 모두 동일), `403` CSRF, `413`, `415`, `429 rate_limited` + `Retry-After` |
| `GET` | `/auth/session` | 세션 쿠키(선택) | — | `200 { ok, authenticated, expires_at?, expires_in? }` (민감 정보 없음) | `403` (허용되지 않은 Origin/Referer가 있을 때) |
| `POST` | `/auth/logout` | 세션 쿠키(있으면 삭제) + 허용 Origin 필수 | JSON `{}` | `200 { ok, authenticated:false }` + `Set-Cookie: …; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT` | `403`, `413`, `415` |
| `GET` | `/api/issue/comments` | 세션 쿠키 | 쿼리: `page`(1~100), `per_page`(1~100), `since`(ISO-8601) **만 허용** | `200 { ok, count, comments:[…], last_page? }` + `ETag`(있으면). `If-None-Match` 조건부 요청 시 `304` | `400 invalid_query`, `401`, `403`, `503 upstream_rate_limited`(+`Retry-After`), `502 upstream_error` |
| `POST` | `/api/issue/comments` | 세션 쿠키 + 허용 Origin 필수 + JSON | `{ "body": "…" }` **키 1개만**, 1~65,000자 | `201 { ok, comment }` (허용 필드만 세탁) | `400 invalid_body/invalid_comment`, `401`, `403`, `413`, `415`, `502` |
| `GET` | `/api/status` | 세션 쿠키 | — | `200 { ok, status, sha, fetched_at }` (`bunsinkomo/pickle-chat` `main`의 `status.json`, 최대 512KB) | `401`, `403`, `502`, `503` |
| `GET` | `/`, `/app.js`, `/app.css` | 없음 | — | 최소 게이트웨이 페이지(OTP 입력 → 댓글 열람/작성 → 로그아웃) | `405` |
| `GET` | `/health` | 없음 | — | `200 { ok:true }` | `405` |

그 외 모든 경로는 **404**이며, 업스트림(GitHub)을 호출하지 않습니다. 허용 경로에 다른 메서드는 **405** + `Allow` 헤더입니다.

**필수 설정 누락 시(모든 경로)**: `IP_HASH_SALT` 미설정/공백/8자 미만이거나 `REQUIRE_COORDINATOR="1"`인데
`AUTH_COORDINATOR` 바인딩이 없으면 **`503 { "ok":false, "error":"service_unavailable" }`** 로 fail-closed 합니다.
응답 본문에는 어떤 시크릿/설정이 빠졌는지 적지 않습니다(감사 로그에만 내부 `reason:"misconfigured"` 기록).

### OTP 발급 예시 (관리자 서버/CLI)

```bash
curl -sS -X POST https://auth.bykosh.com/auth/issue \
  -H "Authorization: Bearer $ADMIN_SECRET" \
  -H "Content-Type: application/json" \
  -d '{}'
# -> {"ok":true,"code":"K7M2QX9P","expires_at":"2026-12-28T08:35:00.000Z","expires_in":300}
```

- `code`는 **이 응답에서 단 한 번만** 반환됩니다. 저장소에는 `otp:<SHA-256(code)>` 해시만 저장되고 평문은 어디에도 남지 않습니다.
- 5분(300초) 안에 1회만 사용할 수 있으며, 사용 성공 즉시 삭제됩니다.
- 브라우저(외부 PC)에서는 이 API를 호출할 수 없습니다(`ADMIN_SECRET` 미보유 + Origin/Referer 차단).

---

## 4. 필수 보안 요건 충족 내역 (5항목)

### ① GitHub 토큰 격리
- Fine-grained PAT는 Worker Secret **`GITHUB_TOKEN`** 으로만 보관 (`wrangler secret put GITHUB_TOKEN`).
- 부착 지점은 `src/proxy.js`의 `githubFetch` 단 한 곳이며, 대상은 `src/config.js` 상수로 고정된
  `https://api.github.com/repos/bunsinkomo/pickle-chat/...` 뿐입니다. `redirect: 'manual'`로 리다이렉트를 따라가지 않습니다.
- 브라우저 응답 본문·헤더·`localStorage`·`sessionStorage`·코드·에러 메시지·감사 로그 어디에도 토큰이 나오지 않습니다.
  (테스트: `test/secrets-audit.test.js`)

### ② 일회용 코드(OTP) 발급/소비 — 단일 쓰기(DO) + 원자적 선예약
- **8자리 영숫자**, 혼동 문자 `0/O/1/I/L` 제외(`ABCDEFGHJKMNPQRSTUVWXYZ23456789`, 31문자 = 약 8.5×10¹¹ 조합).
  길이는 `src/config.js`의 `FIXED.OTP_LENGTH` **단일 정의**를 `crypto.js`·`auth.js`가 함께 읽습니다.
- `crypto.getRandomValues` + **거부 샘플링**(`256 % 31 = 8` → 248 미만 바이트만 사용)으로 모듈로 편향 제거.
- OTP 저장: **`otp:<SHA-256(code)>` 해시만**, 유효기간 **300초(5분)**.
- 검증 성공 시 **세션 발급 전에** OTP 레코드 삭제 + `otp_used:<hash>` 표식(600초) 기록 → 같은 코드 재사용 불가.
- **동시성·원자성 (QA Medium 1·2 보완)**:
  - **Durable Object `AuthCoordinator`**(`AUTH_COORDINATOR` 바인딩, `new_sqlite_classes` SQLite 무료 백엔드)가
    OTP `issue`/`consume`과 레이트리밋 예약을 **단일 객체 인스턴스에서 직렬 처리**합니다.
    모든 연산이 객체 내부 promise 체인(`_serialized`)으로 큐잉되어 `await` 지점에서도 서로 끼어들지 못하므로,
    **교차 isolate·교차 콜로에서 같은 코드를 동시에 소비해도 정확히 1건만 성공**하고, 카운터 RMW 경합도 없습니다.
  - **레이트리밋은 실패 예약(reservation) 방식**: OTP/ADMIN_SECRET을 평가하기 **전에** IP·전역(관리자는 IP) 슬롯을
    원자적으로 예약합니다. 한도에 걸리면 OTP를 건드리지 않고 즉시 `429`(+`Retry-After`), 실패하면 예약 유지,
    성공/취소(413) 시 예약 환급. 병렬 오답 N건이어도 정확히 한도만큼만 `401`이고 나머지는 `429`입니다.
  - `AUTH_COORDINATOR` 바인딩이 없는 로컬 테스트용 폴백은 **isolate 키별 비동기 뮤텍스** + 같은 예약 로직으로
    단일 isolate 동시성은 동일하게 막습니다(교차 isolate 한계는 §10).
- `POST /auth/issue`는 `ADMIN_SECRET` Bearer + **상수 시간 비교**:
  양쪽을 SHA-256(32바이트)으로 해시한 뒤 **고정 32회 XOR 누적 비교**(조기 종료 없음, 입력 길이 누설 없음).
  실패 시도도 같은 방식으로 원자적 예약(10분당 20회) 후 성공하면 환급합니다.
- `POST /auth/redeem` 레이트리밋: **IP 실패 한도 10분당 5회 → 6번째부터 `429`(유효 코드도 차단)**,
  **전역 실패 한도 10분당 50회 → 전체 일시 잠금**.
- 실패 응답은 존재/만료/형식 오류를 구분하지 않는 **일관된 `401 {"ok":false,"error":"unauthorized"}`**, 잠금은 **`429 {"ok":false,"error":"rate_limited"}` + `Retry-After`** 입니다.

### ③ 세션 관리
- `crypto.getRandomValues` **32바이트 난수 세션 토큰**(64 hex) → KV에는 **`sess:<SHA-256(token)>` 해시만** 저장.
- 쿠키: **`__Host-pickle_session`** — `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=7200`, `Domain` 미설정.
- **만료 2시간(7200초) 고정**. `/auth/session`·`/api/*` 조회는 만료를 연장하지 않으며 KV에 쓰지 않습니다(슬라이딩 만료 없음).
- `POST /auth/logout`은 KV의 세션 키를 즉시 삭제하고 `Max-Age=0` 쿠키로 만료합니다. 이후 이전 쿠키 재사용은 401입니다.
- `GET /auth/session`은 `{ ok, authenticated, expires_at?, expires_in? }`만 반환합니다(토큰·해시·IP 등 미반환).
- `localStorage`/`sessionStorage` 는 서버·클라이언트 코드 어디에서도 사용하지 않습니다.

### ④ 오픈 프록시 차단 & 보안 헤더 & IP 해시 솔트
- 엔드포인트는 **고정 화이트리스트 6개**(`/auth/issue`, `/auth/redeem`, `/auth/session`, `/auth/logout`,
  `/api/issue/comments`, `/api/status`)뿐입니다. repo/issue/URL/path를 받는 파라미터는 존재하지 않습니다.
- `GET /api/issue/comments` 쿼리는 `page`·`per_page`·`since`만 허용하며, 알 수 없는 파라미터·중복·범위 밖·비 ISO 값은
  업스트림 호출 전에 400으로 거절합니다.
- 업스트림 응답은 허용 필드(`id`, `body`, `created_at`, `updated_at`, `user.login`, 검증된 `html_url`,
  `author_association`)만 세탁해 반환하고, `email`·`body_html`·임의 URL 등은 버립니다.
- **Origin / Referer 엄격 검증**: 상태 변경 POST(`/auth/redeem`, `/auth/logout`, `POST /api/issue/comments`)는
  허용 Origin이 반드시 있어야 하며(Origin이 없으면 허용된 Referer로 대체), `Origin: null`·외부 Origin은 Referer가 허용이어도 403입니다.
  쿠키 인증 GET도 Origin/Referer가 있으면 검증합니다. 허용 Origin은 `ALLOWED_ORIGINS` + Worker 자기 자신의 origin뿐입니다.
- 모든 POST는 `Content-Type: application/json`(charset 허용)을 강제합니다(아니면 415).
- 모든 응답에 `Cache-Control: no-store`, 엄격 CSP(`default-src 'none'; …; frame-ancestors 'none'`,
  HTML은 `script-src 'self'; style-src 'self'; connect-src 'self'` + `unsafe-inline` 금지),
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- 입력 검증: JSON 크기 상한(256KB, UTF-8 바이트 기준), 댓글 길이(1~65,000자), 제어문자(널 등) 거부, 타입 검사, XSS 이스케이프 헬퍼(`escapeHtml`) 제공.
  바디는 **스트림을 청크 단위로 읽으며 상한을 넘는 즉시 cancel → 413**(`readRawCapped`; 전체 버퍼링 후 검사하지 않음).
  클라이언트는 `innerHTML` 없이 `textContent`로만 렌더링합니다.
- **IP 해시 솔트(필수 시크릿)**: 감사 로그의 `ip_hash`는 `SHA-256(ip + "|" + IP_HASH_SALT)`입니다.
  코드에 **고정 기본 솔트가 없습니다** — `IP_HASH_SALT`가 없거나(빈 문자열·공백 포함) 8자 미만이면 전체 요청 `503 service_unavailable`로 fail-closed.
  배포 필수 시크릿 체크리스트: **`GITHUB_TOKEN`, `ADMIN_SECRET`, `IP_HASH_SALT`** 3종.
- 감사 로그(`src/audit.js`): `ts`, `action`, `ip_hash`, `route`, `status`, `reason`, `method`만 기록.
  OTP 코드·세션 토큰·GitHub PAT·ADMIN_SECRET 평문·댓글 본문·원본 IP는 절대 기록하지 않습니다.

### ⑤ 실배포·시크릿 중단선
- 이 작업에서는 **Cloudflare 배포, Secret 등록, KV/DO 생성, `pickle-room` 본판 전환을 실행하지 않았습니다.**
- `wrangler.toml`과 `.dev.vars.example`에는 시크릿 값이 없고 자리표시자만 있습니다.
- 로컬에서 `node --test` 단위 테스트 전수 실행과 `wrangler deploy --dry-run`·로컬 `wrangler dev` 스모크로만 검증했습니다.

---

## 5. 쿠키·세션·레이트리밋 요약

| 항목 | 값 | 비고 |
|---|---|---|
| OTP 길이 | 8자 (`A-Z` 중 `I·L·O` 제외 + `2-9`) | `FIXED.OTP_LENGTH` 단일 정의, 거부 샘플링 |
| OTP TTL | 300초 | 저장소 `exp` 서버 재검증 + 만료 레코드 삭제 |
| OTP 1회성 | 성공 즉시 삭제 + `otp_used` 표식(600초) | **DO 단일 쓰기 원자적 처리**(폴백: isolate 뮤텍스 + claim 논스) |
| 세션 토큰 | 32바이트 난수 → 64 hex | KV에는 SHA-256 해시만 |
| 세션 TTL | 7200초 고정 | 연장 없음 |
| 쿠키 | `__Host-pickle_session`; `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=7200` | `Domain` 미설정 |
| IP 실패 한도 | 10분당 5회 (`IP_MAX_FAILS`, `IP_WINDOW_SECONDS`) | **선예약 후 평가** — 6번째 요청부터 429 (`Retry-After`) |
| 전역 실패 한도 | 10분당 50회 (`GLOBAL_MAX_FAILS`, `GLOBAL_WINDOW_SECONDS`) | 모든 IP 429 |
| ADMIN 실패 한도 | 10분당 20회 (`ADMIN_MAX_FAILS`) | `/auth/issue` 무차별 대입 완화 (성공 시 예약 환급) |
| 성공 시 | 해당 IP 실패 버킷 초기화 + 전역 예약 1건 환급 | 이전 실패는 유지 |
| 413 등 취소 시 | 예약 슬롯만 환급 | 실패로 집계하지 않음 |

> **선예약(reservation) 모델**: 한도 확인과 증가가 한 원자적 단계에서 이뤄집니다(DO 단일 스레드 또는 뮤텍스).
> 검증 전에 슬롯을 예약하므로 병렬 오답 10건이 와도 정확히 5건만 401로 평가되고 5건은 429로 차단됩니다.

---

## 5-1. 동시성·단일 쓰기 보장 구조 (Durable Object, 무료 티어)

```
Worker isolate A ─┐
Worker isolate B ─┼─► env.AUTH_COORDINATOR.idFromName('pickle-auth-v1') ─► AuthCoordinator DO 1개
Worker isolate C ─┘        (교차 isolate·교차 콜로 요청도 전부 같은 객체로 라우팅)
                                │  _serialized(): 모든 op를 promise 체인으로 직렬 처리
                                │  state.storage (SQLite 백엔드, 강한 일관성)
                                ▼
                    otp:<hash> / otp_used:<hash> / rl:ip:<hash> / rl:global / rl:admin:<hash>
```

- **무료 티어 사용 가능**: `wrangler.toml`의 `[[migrations]]`에 `new_sqlite_classes = ["AuthCoordinator"]`를 선언하면
  SQLite 저장 백엔드 Durable Object로 생성되며 Cloudflare Workers **무료 플랜에 포함**됩니다(별도 유료 플랜 불필요).
  `[[durable_objects.bindings]]`가 `AUTH_COORDINATOR` ↔ `AuthCoordinator`를 연결하고, 배포 시 마이그레이션이 자동 적용됩니다.
- **단일 쓰기 보장**: 같은 `idFromName('pickle-auth-v1')`의 요청은 항상 같은 객체 인스턴스로 가고, Cloudflare는 그 객체를
  동시에 두 곳에서 실행하지 않습니다. 객체 내부에서는 `_serialized()` 체인이 모든 연산을 순차 실행하므로
  `get → 검증 → put/delete` 사이에 다른 요청이 끼어들 수 없습니다.
- **ops**: `/otp/issue`, `/otp/consume`, `/redeem/reserve`, `/redeem/release`, `/admin/reserve`, `/admin/release`.
  `limits.js`의 순수 예약 알고리즘을 DO와 KV 폴백이 **공유**하므로 두 경로의 동작이 동일합니다.
- **미바인딩 시 정책**: `wrangler.toml`에 `REQUIRE_COORDINATOR = "1"`이 설정되어 있어, 운영 배포에서 바인딩이 누락되면
  KV로 조용히 내려가지 않고 **503 `service_unavailable`로 fail-closed** 합니다. 로컬 단위 테스트만 바인딩 없이
  KV 폴백(키별 isolate 뮤텍스)을 사용하며, 이 경우의 한계는 §10에 명시했습니다.
- **DO 저장소 TTL**: Durable Object SQLite 저장소에는 KV식 키별 TTL이 없으므로 레코드에 `exp`를 저장하고
  읽기/쓰기 시 만료를 재검증해 삭제·덮어쓰기 합니다(만료 키는 접근 시 지연 정리).

---

## 6. 로컬 테스트

Node.js 20 이상(테스트 환경: v22.12)만 있으면 됩니다. 외부 의존성·네트워크·Cloudflare 자격증명 불필요.

```bash
cd pickle-room-auth-worker
npm test
```

테스트 파일 구성 (`node --test test/*.test.js`, 총 **111건**: config-docs 10 · coordinator 9 · csrf-headers 15 · otp 24 · proxy 20 · ratelimit 13 · secrets-audit 8 · session 12):

- `test/otp.test.js` — OTP 형식/문자셋/고유성/균일 분포, 정규화, SHA-256 해시만 저장, TTL 300,
  만료·1회용·동시 재사용, 일관된 401, `ADMIN_SECRET` 상수 시간 비교 구조, 발급 API 인증 우회 시도,
  `IP_HASH_SALT` 미설정 fail-closed(503)·솔트 실제 반영 검증, 스트림 바이트 상한(413) 검증
- `test/session.test.js` — 쿠키 속성, 토큰 해시만 저장, 세션 조회, 2시간 고정 만료(연장 없음),
  만료·위조 쿠키 거절, 로그아웃 즉시 폐기·재사용 차단, CSRF로 막힌 로그아웃은 세션 유지
- `test/ratelimit.test.js` — IP 5회 실패 잠금, 윈도 리셋, 성공 시 IP 카운터 초기화, 전역 임계치,
  독립 버킷, `X-Forwarded-For` 스푸핑 무력, 오형식 요청 카운트, 관리자 발급 실패 제한,
  **병렬 오답 10건 → 정확히 5×401 + 5×429**(IP·전역·관리자), 관리자 예약 환급
- `test/coordinator.test.js` — **Durable Object 경로**: `AuthCoordinator` export/`wrangler.toml` DO·마이그레이션 배선,
  DO에 OTP 저장·KV에 세션 저장 분리, **병렬 오답 10건 → 5×401 + 5×429**(비동기 저장 지연으로 인터리빙 강제),
  동시 6건 소비 시 정확히 1×200, **두 isolate가 같은 DO를 공유할 때 교차 isolate 이중 소비 차단**,
  DO 만료·윈도 리셋, 관리자 병렬 제한, `REQUIRE_COORDINATOR=1` 미바인딩 시 503, DO op 검증(404/400)
- `test/proxy.test.js` — 인증 필수, 고정 업스트림 URL, 쿼리 화이트리스트, 오픈 프록시 차단(404),
  응답 필드 세탁, ETag/304, 업스트림 오류 일반화, `status.json` 고정 경로·크기 제한, 405
- `test/csrf-headers.test.js` — 보안 헤더 전 응답 적용, HTML/JS 정적 보안 감사, Origin/Referer/`null` 차단,
  CORS 프리플라이트, Content-Type 강제, XSS 이스케이프·JSON 응답, Origin 화이트리스트 검증
- `test/secrets-audit.test.js` — 감사 로그 필드 화이트리스트, 코드·토큰·시크릿·원본 IP·댓글 본문 비노출,
  업스트림 오류 본문 비전달, 내부 오류 500 일반화, 소스 내 하드코딩 자격증명·고정 솔트 부재, 503 일반화
- `test/config-docs.test.js` — `wrangler.toml`(DO 바인딩·`new_sqlite_classes`·`REQUIRE_COORDINATOR`)·`.dev.vars.example`
  (`IP_HASH_SALT` 필수) 무비밀 확인, README 문서화 점검, 개인정보·이메일 부재, 소스 내 웹 스토리지 미사용,
  라우터 고정 경로 확인, `OTP_LENGTH` 단일 정의 확인

---

## 7. 배포 가이드 (**bykosh 승인 후에만 실행**)

> ⚠️ 아래 명령은 실제 Cloudflare 계정과 시크릿을 변경합니다. **승인 전에는 실행하지 않습니다.**

### 7-1. 사전 준비
1. Cloudflare 계정(무료 플랜)과 `bykosh.com` 존(커스텀 도메인 사용 시).
2. 로컬에서 Cloudflare 로그인: `npx wrangler login`
3. KV 네임스페이스 생성:
   ```bash
   npx wrangler kv namespace create AUTH_KV
   # 출력된 id를 wrangler.toml의 <REPLACE_WITH_AUTH_KV_NAMESPACE_ID>에 기입
   ```
   (로컬 개발용 `preview_id`는 `npx wrangler kv namespace create AUTH_KV --preview` 로 생성)
4. Durable Object는 **수동 생성 불필요** — `wrangler.toml`의 `[[migrations]]`(`new_sqlite_classes = ["AuthCoordinator"]`)가
   첫 배포(`npx wrangler deploy`) 시 자동 생성합니다. 무료 플랜에서 SQLite 백엔드로 동작합니다.
5. Fine-grained PAT 생성 — **저장소는 `bunsinkomo/pickle-chat` 하나만**, 권한은 최소:
   - **Issues: Read and write** (댓글 조회/작성)
   - **Contents: Read-only** (`status.json` 읽기용 — `GET /api/status`를 쓰지 않을 거면 생략 가능)
   - 그 외 권한(Administration, Actions, Secrets 등)은 **일절 부여하지 않음**
   - 만료일은 짧게(예: 90일) 두고 교체 주기를 정함

### 7-2. 시크릿 등록 — **필수 3종** (값은 파일·커밋·로그에 남기지 않음)
```bash
npx wrangler secret put GITHUB_TOKEN     # 프롬프트에 위 Fine-grained PAT 붙여넣기
npx wrangler secret put ADMIN_SECRET     # 32바이트 이상 랜덤: 예) openssl rand -hex 32 결과
npx wrangler secret put IP_HASH_SALT     # 필수: 예) openssl rand -hex 32 결과 (미설정 시 503 fail-closed)
```

### 7-3. (권장) 커스텀 도메인 `auth.bykosh.com`
`bykosh.com` 페이지에서 fetch할 때 `SameSite=Strict` 쿠키가 전송되려면 **same-site(서브도메인)** 여야 합니다.
`wrangler.toml`의 `routes` 주석을 풀어 `{ pattern = "auth.bykosh.com", custom_domain = true }`를 사용하세요.
(`*.workers.dev`에서도 게이트웨이 페이지 단독 동작은 가능하지만, `bykosh.com`에서의 쿠키 전송은 커스텀 도메인 필요)

### 7-4. 배포 및 확인
```bash
npx wrangler deploy
curl -sS https://auth.bykosh.com/health
# 1) 발급 → 2) 소비 → 3) 세션 확인 → 4) 로그아웃 순으로 수동 스모크 테스트
curl -sS -X POST https://auth.bykosh.com/auth/issue -H "Authorization: Bearer $ADMIN_SECRET" -H "Content-Type: application/json" -d '{}'
curl -sS -X POST https://auth.bykosh.com/auth/redeem -H "Origin: https://bykosh.com" -H "Content-Type: application/json" -d '{"code":"<8자리>"}' -i
curl -sS https://auth.bykosh.com/auth/session -H "Cookie: __Host-pickle_session=<쿠키값>"
curl -sS -X POST https://auth.bykosh.com/auth/logout -H "Origin: https://bykosh.com" -H "Cookie: __Host-pickle_session=<쿠키값>" -H "Content-Type: application/json" -d '{}' -i
```
배포 후 점검: 응답 헤더에 `Cache-Control: no-store`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`,
`X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`가 있는지, `Set-Cookie`에 `HttpOnly; Secure; SameSite=Strict; Path=/`가 있는지 확인.
`npx wrangler tail`으로 감사 로그에 `code`/토큰/원본 IP가 찍히지 않는지 확인.
`npx wrangler deploy --dry-run`으로 배포 전 번들·바인딩(`AUTH_KV`, `AUTH_COORDINATOR`)을 확인할 수 있습니다.

---

## 8. 배포 시크릿·설정 체크리스트 (**`GITHUB_TOKEN`, `ADMIN_SECRET`, `IP_HASH_SALT` 필수**)

- [ ] `wrangler.toml`에 시크릿 값이 없다 (`[vars]`에는 `ALLOWED_ORIGINS`·`REQUIRE_COORDINATOR`만).
- [ ] `.dev.vars`가 git에 커밋되지 않았다 (`.gitignore` 항목 확인).
- [ ] `npx wrangler kv namespace create AUTH_KV` 실행 후 `wrangler.toml`의 id/preview_id 교체.
- [ ] Fine-grained PAT 범위: 저장소 `bunsinkomo/pickle-chat`만, 권한 `Issues: Read and write` (+ `Contents: Read-only`).
- [ ] `npx wrangler secret put GITHUB_TOKEN` 등록 완료 (값은 채팅·문서·이슈에 남기지 않음).
- [ ] `npx wrangler secret put ADMIN_SECRET` 등록 완료 (32바이트 이상 랜덤, 발급 CLI에서만 사용).
- [ ] `npx wrangler secret put IP_HASH_SALT` 등록 완료 (**필수** — 8자 이상 랜덤, 미설정 시 전 요청 503).
- [ ] `wrangler.toml`에 `[[durable_objects.bindings]]`(`AUTH_COORDINATOR` → `AuthCoordinator`)와
      `[[migrations]] new_sqlite_classes = ["AuthCoordinator"]`가 있다.
- [ ] `REQUIRE_COORDINATOR = "1"`이 `[vars]`에 있다 (DO 바인딩 누락 시 fail-closed).
- [ ] `ALLOWED_ORIGINS`에 운영 도메인(`https://bykosh.com`, `https://www.bykosh.com`)만 포함.
- [ ] 커스텀 도메인 `auth.bykosh.com` 연결(쿠키 SameSite=Strict 동작을 위해 권장).
- [ ] 배포 후 7-4 스모크 테스트 + 헤더 확인 + `wrangler tail` 감사 로그 확인.
- [ ] `pickle-room` 본판 연동은 **별도 승인 후** 별도 PR로.

---

## 9. 실배포·시크릿 중단선 (이번 작업에서 하지 않은 것)

- ❌ `wrangler deploy` 등 실제 Cloudflare 배포 — **미실행**
- ❌ `wrangler secret put` / KV 네임스페이스 생성 / DO 배포·생성 — **미실행** (`--dry-run`·로컬 dev만)
- ❌ `bykosh.com/pickle-room/` 본판(`pickle-room/index.html`) 수정·전환 — **무변경**
- ❌ `minwon24-guide` `main` 브랜치 직접 수정 — **무변경** (새 브랜치의 `pickle-room-auth-worker/` 디렉터리만 Draft PR)
- ✅ 로컬 단위 테스트 전수 실행 — **전부 PASS**
- ✅ `npx wrangler@4 deploy --dry-run` — **PASS** (실제 배포 아님)
- ✅ 로컬 `npx wrangler@4 dev` 스모크 — **PASS** (실제 배포 아님)

---

## 10. 알려진 한계 / 다음 단계

1. **동시성 보장 범위**:
   - **기본(운영) 모드 — Durable Object `AuthCoordinator`**: OTP 1회 소비와 레이트리밋 예약이 단일 객체에서
     직렬 처리되므로 교차 isolate·교차 콜로에서도 원자적입니다. DO 저장소는 SQLite 백엔드(무료 티어)이며 강한 일관성을 제공합니다.
   - **KV 폴백(바인딩 미설정 — 로컬 테스트 전용)**: Cloudflare KV는 원자적 CAS/increment를 제공하지 않고 전파 지연이 있어,
     isolate 키별 뮤텍스 + 선예약 + `otp_claim` 논스 되읽기로 방어하지만 서로 다른 isolate·콜로에 거의 동시에 도착하는
     요청까지 수학적으로 100% 배제하지는 못합니다. `wrangler.toml`의 `REQUIRE_COORDINATOR = "1"`이 이런 상태의 운영 배포를
     503으로 차단합니다.
   - DO 저장소에는 키별 TTL이 없어 만료된 `rl:*` 키가 접근 전까지 남을 수 있습니다(값의 `exp` 재검증으로 오판은 없고,
     같은 키가 다시 쓰이면 덮어써집니다). 필요하면 알람 기반 정리를 추가할 수 있습니다.
2. **OTP 공간**: 31^8 ≈ 8.5×10¹¹(약 39.6비트)에 전역 10분 50회 실패 제한을 조합해 실질적 무차별 대입은 불가능한 수준입니다.
   더 강하게 하려면 길이를 10자리로 늘리면 됩니다(`src/config.js`의 `FIXED.OTP_LENGTH` 단일 상수 — 변경 시 테스트도 갱신).
   참고로 전역 실패 잠금은 요구사항에 따른 방어이므로, 다수 IP에서 고의로 실패를 유발해 10분간 정상 코드 소비를 지연시키는
   DoS는 이론적으로 가능합니다(잠금은 10분 뒤 자동 해제, OTP는 5분 만료). 필요 시 `GLOBAL_MAX_FAILS`를 운영 환경에서 조정하세요.
3. **본판 연동 미실시**: `pickle-room/index.html`은 여전히 PAT를 입력받아 `api.github.com`을 직접 호출합니다.
   다음 단계(별도 승인)에서 "OTP 세션 모드"를 추가하고:
   - 토큰 입력 UI·`localStorage` 저장 제거, `fetch(..., { credentials: 'include' })`로 Worker API 호출
   - `connect-src`에 `https://auth.bykosh.com` 추가
   - 첨부 업로드/이슈 #1 아카이브/주식토론(Issue #2) 등 현재 본판 기능 중 Worker 화이트리스트 밖 기능의 처리 방침 결정
   이 필요합니다.
4. **`__Host-` 쿠키와 도메인**: Worker를 `auth.bykosh.com` 같은 커스텀 도메인에 올려야
   `bykosh.com` 페이지에서 `SameSite=Strict` 쿠키가 전송됩니다. `*.workers.dev` 단독 배포는 게이트웨이 페이지 전용으로 보세요.
5. **`CF-Connecting-IP`와 IP 버킷**: Cloudflare 엣지는 모든 인바운드 요청에 `CF-Connecting-IP`를 설정하며 클라이언트가
   위조·제거할 수 없습니다. 헤더가 없거나 형식이 잘못된 경우(로컬 개발 등)에만 `0.0.0.0` 공용 감사·레이트리밋 버킷으로 떨어지는데,
   이 상태에서는 해당 요청들이 버킷을 공유하므로 운영 환경에서는 항상 엣지가 헤더를 채운다는 전제에 의존합니다.
