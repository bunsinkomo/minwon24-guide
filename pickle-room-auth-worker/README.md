# pickle-room-auth-worker

`bykosh.com/pickle-room/`을 **외부/피시방 PC**에서 열 때, GitHub PAT(Personal Access Token)를
브라우저에 절대 넣지 않고 **일회용 코드(OTP, 8자리)** 로 인증해 쓸 수 있게 하는
**Cloudflare Worker + KV (무료)** 인증 프록시입니다.

- **기존 `bykosh.com/pickle-room/` 본판과 `minwon24-guide` `main`은 이 디렉터리 밖에서 전혀 수정하지 않았습니다.**
- **실제 Cloudflare 배포·Secret 등록·본판 전환은 bykosh 승인 후에만 진행합니다.** (아래 「실배포·시크릿 중단선」 참고)
- 브라우저는 GitHub 토큰을 본 적도, 저장한 적도 없습니다. GitHub 토큰은 Worker Secret `GITHUB_TOKEN`으로만
  보관되고, Worker가 고정된 GitHub API 주소로만 서버 간 요청에 실어 보냅니다.

---

## 1. 아키텍처

```
[관리자(서버/CLI)] --(Bearer ADMIN_SECRET)--> POST /auth/issue
                                                │  8자리 OTP 생성(crypto.getRandomValues, 거부 샘플링)
                                                │  KV에는 SHA-256 해시만 저장, TTL 300초
                                                ▼
[외부/피시방 PC 브라우저] --(JSON {code})--> POST /auth/redeem
                                                │  IP·전역 레이트리밋 확인
                                                │  해시 일치 → KV에서 즉시 삭제(1회용) + used 표식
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
| `src/index.js` | Worker 엔트리포인트. 고정 라우트만 존재, 공통 보안 헤더·CORS 적용, 예외 시 일반화된 500 |
| `src/config.js` | 고정 보안 상수(OTP 8자리·TTL 300초·세션 7200초·쿠키 이름·허용 repo/issue/경로)와 Origin 화이트리스트 |
| `src/crypto.js` | Web Crypto 유틸: OTP 생성(거부 샘플링), SHA-256, 상수 시간 비교, 세션 토큰, HTML 이스케이프 |
| `src/http.js` | JSON 응답, 보안 헤더, CORS, Origin/Referer CSRF 검사, Content-Type 검증, 크기 제한 JSON 파서, 쿠키·IP 해시 |
| `src/auth.js` | `/auth/issue`, `/auth/redeem`, `/auth/session`, `/auth/logout`, 레이트리밋, OTP 1회 소비(격리 내 뮤텍스 + KV 삭제·표식) |
| `src/proxy.js` | 화이트리스트 GitHub 프록시: 댓글 조회/작성, `status.json` 읽기, 응답 필드 세탁(sanitize) |
| `src/audit.js` | 감사 로그(허용 필드만: 시각·액션·IP SHA-256 해시 등) — 코드/토큰/시크릿/본문 기록 금지 |
| `src/client.js` | 최소 게이트웨이 페이지(HTML/CSS/JS 문자열) — CSP `self`만, DOM `textContent`만 사용 |
| `wrangler.toml` | Worker 이름·엔트리·KV 바인딩(`AUTH_KV`)·`ALLOWED_ORIGINS` 예시. **시크릿 값 없음** |
| `.dev.vars.example` | 로컬 개발용 환경변수 자리표시자 예시. 실제 `.dev.vars`는 git-ignore |
| `test/*.test.js` | `node --test` 기반 로컬/보안 단위 테스트 7개 파일 (외부 의존성 0) |
| `package.json` | ESM, `npm test` = `node --test test/`, 런타임 의존성 없음 |

---

## 3. API 명세

모든 응답에는 공통으로 `Cache-Control: no-store`, `Pragma: no-cache`, `Content-Security-Policy`,
`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
`Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy`가 붙습니다.

| Method | Path | 인증 | 요청 | 성공 응답 | 실패 응답 |
|---|---|---|---|---|---|
| `POST` | `/auth/issue` | `Authorization: Bearer <ADMIN_SECRET>` (상수 시간 비교). **브라우저 Origin/Referer가 있으면 403** | JSON `{}` 또는 빈 본문 | `200 { ok, code, expires_at, expires_in: 300 }` | `401 unauthorized` (원인 불구분), `403`, `415`, `429`, `503 server_misconfigured` |
| `POST` | `/auth/redeem` | 없음(OTP 자체) + 허용 Origin 필수 + `Content-Type: application/json` | `{ "code": "8자리" }` | `200 { ok, authenticated: true, expires_at, expires_in: 7200 }` + `Set-Cookie: __Host-pickle_session=…; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=7200` | `401 { ok:false, error:"unauthorized" }` (없음/만료/오형식 모두 동일), `403` CSRF, `415`, `429 rate_limited` + `Retry-After` |
| `GET` | `/auth/session` | 세션 쿠키(선택) | — | `200 { ok, authenticated, expires_at?, expires_in? }` (민감 정보 없음) | `403` (허용되지 않은 Origin/Referer가 있을 때) |
| `POST` | `/auth/logout` | 세션 쿠키(있으면 삭제) + 허용 Origin 필수 | JSON `{}` | `200 { ok, authenticated:false }` + `Set-Cookie: …; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT` | `403`, `415` |
| `GET` | `/api/issue/comments` | 세션 쿠키 | 쿼리: `page`(1~100), `per_page`(1~100), `since`(ISO-8601) **만 허용** | `200 { ok, count, comments:[…], last_page? }` + `ETag`(있으면). `If-None-Match` 조건부 요청 시 `304` | `400 invalid_query`, `401`, `403`, `503 upstream_rate_limited`(+`Retry-After`), `502 upstream_error` |
| `POST` | `/api/issue/comments` | 세션 쿠키 + 허용 Origin 필수 + JSON | `{ "body": "…" }` **키 1개만**, 1~65,000자 | `201 { ok, comment }` (허용 필드만 세탁) | `400 invalid_body/invalid_comment`, `401`, `403`, `413`, `415`, `502` |
| `GET` | `/api/status` | 세션 쿠키 | — | `200 { ok, status, sha, fetched_at }` (`bunsinkomo/pickle-chat` `main`의 `status.json`, 최대 512KB) | `401`, `403`, `502`, `503` |
| `GET` | `/`, `/app.js`, `/app.css` | 없음 | — | 최소 게이트웨이 페이지(OTP 입력 → 댓글 열람/작성 → 로그아웃) | `405` |
| `GET` | `/health` | 없음 | — | `200 { ok:true }` | — |

그 외 모든 경로는 **404**이며, 업스트림(GitHub)을 호출하지 않습니다. 허용 경로에 다른 메서드는 **405** + `Allow` 헤더입니다.

### OTP 발급 예시 (관리자 서버/CLI)

```bash
curl -sS -X POST https://auth.bykosh.com/auth/issue \
  -H "Authorization: Bearer $ADMIN_SECRET" \
  -H "Content-Type: application/json" \
  -d '{}'
# -> {"ok":true,"code":"K7M2QX9P","expires_at":"2026-12-28T08:35:00.000Z","expires_in":300}
```

- `code`는 **이 응답에서 단 한 번만** 반환됩니다. KV에는 `otp:<SHA-256(code)>` 해시만 저장되고 평문은 어디에도 남지 않습니다.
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

### ② 일회용 코드(OTP) 발급/소비
- **8자리 영숫자**, 혼동 문자 `0/O/1/I/L` 제외(`ABCDEFGHJKMNPQRSTUVWXYZ23456789`, 31문자 = 약 8.5×10¹¹ 조합).
- `crypto.getRandomValues` + **거부 샘플링**(`256 % 31 = 8` → 248 미만 바이트만 사용)으로 모듈로 편향 제거.
- KV 저장: **`otp:<SHA-256(code)>` 해시만**, TTL **300초(5분)**.
- 검증 성공 시 **세션 발급 전에** `KV.delete(otp:…)` + `otp_used:<hash>` 표식(TTL 600초) 기록 → 같은 코드 재사용 불가.
- 동시 재사용 방어: Worker isolate 내 **OTP 해시별 비동기 뮤텍스**로 동시 요청을 직렬화하고,
  교차 isolate 대비 `otp_claim:<hash>` 논스 쓰기-되읽기 검사를 추가했습니다.
- `POST /auth/issue`는 `ADMIN_SECRET` Bearer + **상수 시간 비교**:
  양쪽을 SHA-256(32바이트)으로 해시한 뒤 **고정 32회 XOR 누적 비교**(조기 종료 없음, 입력 길이 누설 없음).
- `POST /auth/redeem`은 **IP 레이트리밋(10분당 5회 실패 → 6번째부터 429, 유효 코드도 차단)** 과
  **전역 레이트리밋(10분당 50회 실패 → 전체 일시 잠금)** 을 적용합니다.
- 실패 응답은 존재/만료/형식 오류를 구분하지 않는 **일관된 `401 {"ok":false,"error":"unauthorized"}`**, 잠금은 **`429 {"ok":false,"error":"rate_limited"}` + `Retry-After`** 입니다.

### ③ 세션 관리
- `crypto.getRandomValues` **32바이트 난수 세션 토큰**(64 hex) → KV에는 **`sess:<SHA-256(token)>` 해시만** 저장.
- 쿠키: **`__Host-pickle_session`** — `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=7200`, `Domain` 미설정.
- **만료 2시간(7200초) 고정**. `/auth/session`·`/api/*` 조회는 만료를 연장하지 않으며 KV에 쓰지 않습니다(슬라이딩 만료 없음).
- `POST /auth/logout`은 KV의 세션 키를 즉시 삭제하고 `Max-Age=0` 쿠키로 만료합니다. 이후 이전 쿠키 재사용은 401입니다.
- `GET /auth/session`은 `{ ok, authenticated, expires_at?, expires_in? }`만 반환합니다(토큰·해시·IP 등 미반환).
- `localStorage`/`sessionStorage` 는 서버·클라이언트 코드 어디에서도 사용하지 않습니다.

### ④ 오픈 프록시 차단 & 보안 헤더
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
  클라이언트는 `innerHTML` 없이 `textContent`로만 렌더링합니다.
- 감사 로그(`src/audit.js`): `ts`, `action`, `ip_hash`(IP + salt의 SHA-256 64hex), `route`, `status`, `reason`, `method`만 기록.
  OTP 코드·세션 토큰·GitHub PAT·ADMIN_SECRET 평문·댓글 본문·원본 IP는 절대 기록하지 않습니다.

### ⑤ 실배포·시크릿 중단선
- 이 작업에서는 **Cloudflare 배포, Secret 등록, `pickle-room` 본판 전환을 실행하지 않았습니다.**
- `wrangler.toml`과 `.dev.vars.example`에는 시크릿 값이 없고 자리표시자만 있습니다.
- 로컬에서 `node --test` 단위 테스트 전수 실행으로만 검증했습니다.

---

## 5. 쿠키·세션·레이트리밋 요약

| 항목 | 값 | 비고 |
|---|---|---|
| OTP 길이 | 8자 (`A-Z` 중 `I·L·O` 제외 + `2-9`) | 거부 샘플링 |
| OTP TTL | 300초 | KV `expirationTtl: 300` + 레코드 `exp` 서버 재검증 |
| OTP 1회성 | 성공 즉시 KV 삭제 + `otp_used` 표식(600초) + isolate 뮤텍스 + claim 논스 | 실패 시에도 코드는 소모되지 않음 |
| 세션 토큰 | 32바이트 난수 → 64 hex | KV에는 SHA-256 해시만 |
| 세션 TTL | 7200초 고정 | 연장 없음 |
| 쿠키 | `__Host-pickle_session`; `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=7200` | `Domain` 미설정 |
| IP 실패 한도 | 10분당 5회 (`IP_MAX_FAILS`, `IP_WINDOW_SECONDS`) | 6번째 요청부터 429 (`Retry-After`) |
| 전역 실패 한도 | 10분당 50회 (`GLOBAL_MAX_FAILS`, `GLOBAL_WINDOW_SECONDS`) | 모든 IP 429 |
| ADMIN 실패 한도 | 10분당 20회 (`ADMIN_MAX_FAILS`) | `/auth/issue` 무차별 대입 완화 |
| 성공 시 | 해당 IP 실패 카운터만 초기화 | 전역 카운터는 유지 |

> 참고: Cloudflare KV는 원자적 CAS/incr를 제공하지 않습니다. 동일 isolate 동시성은 뮤텍스로 막았고,
> 교차 isolate·교차 콜로에 대한 한계는 아래 「알려진 한계」에 적었습니다.

---

## 6. 로컬 테스트

Node.js 20 이상(테스트 환경: v22.12)만 있으면 됩니다. 외부 의존성·네트워크·Cloudflare 자격증명 불필요.

```bash
cd pickle-room-auth-worker
npm test
```

테스트 파일 구성 (`node --test test/*.test.js`):

- `test/otp.test.js` — OTP 형식/문자셋/고유성/균일 분포, 정규화, SHA-256 해시만 저장, TTL 300,
  만료·1회용·동시 재사용, 일관된 401, `ADMIN_SECRET` 상수 시간 비교 구조, 발급 API 인증 우회 시도
- `test/session.test.js` — 쿠키 속성, 토큰 해시만 저장, 세션 조회, 2시간 고정 만료(연장 없음),
  만료·위조 쿠키 거절, 로그아웃 즉시 폐기·재사용 차단, CSRF로 막힌 로그아웃은 세션 유지
- `test/ratelimit.test.js` — IP 5회 실패 잠금, 윈도 리셋, 성공 시 IP 카운터 초기화, 전역 임계치,
  독립 버킷, `X-Forwarded-For` 스푸핑 무력, 오형식 요청 카운트, 관리자 발급 실패 제한
- `test/proxy.test.js` — 인증 필수, 고정 업스트림 URL, 쿼리 화이트리스트, 오픈 프록시 차단(404),
  응답 필드 세탁, ETag/304, 업스트림 오류 일반화, `status.json` 고정 경로·크기 제한, 405
- `test/csrf-headers.test.js` — 보안 헤더 전 응답 적용, HTML/JS 정적 보안 감사, Origin/Referer/`null` 차단,
  CORS 프리플라이트, Content-Type 강제, XSS 이스케이프·JSON 응답, Origin 화이트리스트 검증
- `test/secrets-audit.test.js` — 감사 로그 필드 화이트리스트, 코드·토큰·시크릿·원본 IP·댓글 본문 비노출,
  업스트림 오류 본문 비전달, 내부 오류 500 일반화, 소스 내 하드코딩 자격증명 부재
- `test/config-docs.test.js` — `wrangler.toml`/`.dev.vars.example` 무비밀 확인, README 문서화 점검,
  개인정보·이메일 부재, 소스 내 웹 스토리지 미사용, 라우터 고정 경로 확인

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
4. Fine-grained PAT 생성 — **저장소는 `bunsinkomo/pickle-chat` 하나만**, 권한은 최소:
   - **Issues: Read and write** (댓글 조회/작성)
   - **Contents: Read-only** (`status.json` 읽기용 — `GET /api/status`를 쓰지 않을 거면 생략 가능)
   - 그 외 권한(Administration, Actions, Secrets 등)은 **일절 부여하지 않음**
   - 만료일은 짧게(예: 90일) 두고 교체 주기를 정함

### 7-2. 시크릿 등록 (값은 파일·커밋·로그에 남기지 않음)
```bash
npx wrangler secret put GITHUB_TOKEN     # 프롬프트에 위 Fine-grained PAT 붙여넣기
npx wrangler secret put ADMIN_SECRET     # 32바이트 이상 랜덤: 예) openssl rand -hex 32 결과
# 권장(선택): npx wrangler secret put IP_HASH_SALT   # 감사 로그 IP 해시 소금값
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

---

## 8. `ADMIN_SECRET` / `GITHUB_TOKEN` 등록 체크리스트

- [ ] `wrangler.toml`에 시크릿 값이 없다 (`[vars]`에는 `ALLOWED_ORIGINS`만).
- [ ] `.dev.vars`가 git에 커밋되지 않았다 (`.gitignore` 항목 확인).
- [ ] `npx wrangler kv namespace create AUTH_KV` 실행 후 `wrangler.toml`의 id/preview_id 교체.
- [ ] Fine-grained PAT 범위: 저장소 `bunsinkomo/pickle-chat`만, 권한 `Issues: Read and write` (+ `Contents: Read-only`).
- [ ] `npx wrangler secret put GITHUB_TOKEN` 등록 완료 (값은 채팅·문서·이슈에 남기지 않음).
- [ ] `npx wrangler secret put ADMIN_SECRET` 등록 완료 (32바이트 이상 랜덤, 발급 CLI에서만 사용).
- [ ] (권장) `npx wrangler secret put IP_HASH_SALT` 등록.
- [ ] `ALLOWED_ORIGINS`에 운영 도메인(`https://bykosh.com`, `https://www.bykosh.com`)만 포함.
- [ ] 커스텀 도메인 `auth.bykosh.com` 연결(쿠키 SameSite=Strict 동작을 위해 권장).
- [ ] 배포 후 7-4 스모크 테스트 + 헤더 확인 + `wrangler tail` 감사 로그 확인.
- [ ] `pickle-room` 본판 연동은 **별도 승인 후** 별도 PR로.

---

## 9. 실배포·시크릿 중단선 (이번 작업에서 하지 않은 것)

- ❌ `wrangler deploy` 등 실제 Cloudflare 배포 — **미실행**
- ❌ `wrangler secret put` / KV 네임스페이스 생성 — **미실행**
- ❌ `bykosh.com/pickle-room/` 본판(`pickle-room/index.html`) 수정·전환 — **무변경**
- ❌ `minwon24-guide` `main` 브랜치 직접 수정 — **무변경** (새 브랜치의 `pickle-room-auth-worker/` 디렉터리만 Draft PR)
- ✅ 로컬 단위 테스트 전수 실행 — **전부 PASS**

---

## 10. 알려진 한계 / 다음 단계

1. **KV의 최종 일관성**: Cloudflare KV는 원자적 CAS/increment를 제공하지 않습니다.
   - OTP 1회성: isolate 내 뮤텍스 + 성공 즉시 삭제 + `otp_used` 표식 + `otp_claim` 논스 되읽기로 방어했지만,
     서로 다른 콜로에 거의 동시에 도착하는 두 요청까지 수학적으로 100% 배제하지는 못합니다.
     완전한 원자성이 필요하면 Durable Object(무료 플랜 제한 확인)로 소비 연산을 단일 객체에 위임하는 업그레이드를 권장합니다.
   - 레이트리밋 카운터: 읽기-수정-쓰기 방식이라 동시 다발 실패 시 약간 과소 집계될 수 있습니다.
     Cloudflare의 Rate Limiting 바인딩(유료/플랜 확인) 또는 Durable Object로 정확도를 높일 수 있습니다.
2. **OTP 공간**: 31^8 ≈ 8.5×10¹¹(약 39.6비트)에 전역 10분 50회 실패 제한을 조합해 실질적 무차별 대입은 불가능한 수준입니다.
   더 강하게 하려면 길이를 10자리로 늘리면 됩니다(`src/config.js`의 `OTP_LENGTH`는 고정 상수 — 변경 시 테스트도 갱신).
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
