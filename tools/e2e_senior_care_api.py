#!/usr/bin/env python3
"""senior-care v1.2 — Workers API 실연동 Playwright E2E (Mock API).

실행: python3 tools/e2e_senior_care_api.py
종료 코드 0 = 전부 통과, 1 = 실패.

브라우저에서 https://hospitalday-api.bykosh.workers.dev/** 요청을 page.route 로 가로채
Worker(feat/p0-claim) 계약과 같은 응답을 돌려주며, 실사용 모드(?api=1)의
  · POST /api/invites → POST /api/invites/claim(3~5초 폴링) → 자동 연결
  · POST /api/invites/connect (어르신 참여)
  · GET/POST/DELETE /api/schedules, 3~5초 폴링 · visibilitychange 즉시 동기화
  · POST /api/schedules/:id/ack {acked:true/false} · 409 undo_window_expired
  · POST /api/pair/unpair (자녀) / 어르신 로컬 연결 해제
  · 오류 코드(rate_limited/locked/expired/role_mismatch/blocked/unauthorized/claim_expired/claim_not_found)
  · 「코드 채우기」로 데모 모드 전환 시 API 호출 0건
을 검증한다. 실서버에는 어떤 요청도 나가지 않는다(모두 route 에서 응답).
"""
import datetime
import http.server
import json
import os
import re
import socketserver
import sys
import threading
import time
from urllib.parse import quote, urlparse
from zoneinfo import ZoneInfo

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
KST = ZoneInfo("Asia/Seoul")
API_HOST = "https://hospitalday-api.bykosh.workers.dev"
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

for cand in (
    os.path.join(os.path.dirname(ROOT), "tmp", "sysroot", "usr/lib/x86_64-linux-gnu"),
    os.path.join(os.path.dirname(os.path.dirname(ROOT)), "tmp", "sysroot", "usr/lib/x86_64-linux-gnu"),
    os.path.join(os.path.dirname(os.path.dirname(ROOT)), ".libs", "usr/lib/x86_64-linux-gnu"),
):
    if os.path.isdir(cand):
        os.environ["LD_LIBRARY_PATH"] = cand + ":" + os.environ.get("LD_LIBRARY_PATH", "")
        break

from playwright.sync_api import sync_playwright  # noqa: E402


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass


PASSED = 0


def ok(cond, msg):
    global PASSED
    if not cond:
        raise AssertionError(msg)
    PASSED += 1
    print("  ✓", msg)


_ACTIVE_PAGES = []


def wait_until(fn, timeout=4000, desc="condition"):
    """조건 대기. 진행 중인 페이지를 짧게 펌프해 폴링 fetch · route 핸들러가 진행되게 한다."""
    end = time.time() + timeout / 1000.0
    last = None
    while time.time() < end:
        for pg in list(_ACTIVE_PAGES):
            try:
                pg.wait_for_timeout(50)
            except Exception:  # noqa: BLE001
                try:
                    _ACTIVE_PAGES.remove(pg)
                except ValueError:
                    pass
        if not _ACTIVE_PAGES:
            time.sleep(0.05)
        try:
            v = fn()
            if v:
                return v
        except Exception as e:  # noqa: BLE001
            last = e
    raise AssertionError(f"timeout: {desc} (last={last})")


def today_kst():
    return datetime.datetime.now(KST).date()


def ymd(d):
    return d.strftime("%Y-%m-%d")


def kst_iso(d, hh, mm):
    dt = datetime.datetime(d.year, d.month, d.day, hh, mm, tzinfo=KST).astimezone(datetime.timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def utc_now_iso():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def new_page(ctx, errs, reqs, page_errors=None):
    page = ctx.new_page()
    page.on("console", lambda m: errs.append(m.text[:160]) if m.type == "error" else None)
    page.on("pageerror", lambda e: (errs.append("pageerror: " + str(e)[:200]),
                                    page_errors.append(str(e)) if page_errors is not None else None))
    page.on("request", lambda r: reqs.append(r.url))
    _ACTIVE_PAGES.append(page)
    return page


def fill_schedule_form(page, hospital="", dept="", time_str=None, prep=None):
    page.fill("#fHospital", hospital)
    page.fill("#fDept", dept)
    if time_str is not None:
        page.fill("#fTime", time_str)
    if prep is not None:
        page.fill("#fPrep", prep)


def read_invite_code_from_text(txt):
    m = re.fullmatch(r"([A-Z0-9]{4}) ([A-Z0-9]{4})", txt.strip())
    return m.group(1) + m.group(2) if m else None


class MockApi:
    """Worker(Cloudflare Workers + D1) API 계약을 흉내 내는 인메모리 목."""

    def __init__(self):
        self.requests = []
        self.invites = {}      # code -> dict
        self.secrets = {}      # claimSecret -> code
        self.tokens = {}       # token -> {"pairId", "role"}
        self.pairs = {}        # pairId -> {"schedules": [...]}
        self.seq = 0
        self.code_seq = 0
        self.next_create_error = None
        self.next_connect_error = None
        self.next_claim_error = None
        self.next_schedule_error = None
        self.next_ack_error = None
        self.next_unpair_error = None
        self.no_expose_next = False
        self.force_unauthorized = False
        self.paused = False

    # ── helpers ──────────────────────────────────────────────
    def attach(self, context):
        context.route(API_HOST + "/**", self.handle)

    def _make_code(self):
        # 8자리 · 혼동 글자(0/O/1/I) 제외
        n = self.code_seq
        self.code_seq += 1
        return "".join(CODE_ALPHABET[(n * 5 + i * 7 + 3) % len(CODE_ALPHABET)] for i in range(8))

    def _make_token(self, role, n):
        ch = "a" if role == "senior" else "c"
        return (ch * 63) + format(n % 16, "x")

    def _json(self, route, status, payload, headers=None):
        h = {"Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*"}
        if not self.no_expose_next:
            h["Access-Control-Expose-Headers"] = "Retry-After, X-Attempts-Left"
        self.no_expose_next = False
        if headers:
            h.update(headers)
        route.fulfill(status=status, headers=h, body=json.dumps(payload, ensure_ascii=False))

    def _error(self, route, status, error, message, headers=None):
        self._json(route, status, {"ok": False, "error": error, "message": message}, headers)

    def _take_error(self, route, slot):
        err = getattr(self, slot)
        if not err:
            return False
        setattr(self, slot, None)
        if err.get("no_expose"):
            self.no_expose_next = True
        self._error(route, err["status"], err["error"], err.get("message", ""), err.get("headers"))
        return True

    def _token(self, request):
        raw = request.headers.get("authorization") or ""
        m = re.match(r"^Bearer\s+(\S+)$", raw.strip(), re.I)
        return m.group(1) if m else None

    def calls(self, method=None, path=None, path_prefix=None):
        out = []
        for r in self.requests:
            if method and r["method"] != method:
                continue
            if path and r["path"] != path:
                continue
            if path_prefix and not r["path"].startswith(path_prefix):
                continue
            out.append(r)
        return out

    # ── route handler ────────────────────────────────────────
    def handle(self, route, request):
        path = urlparse(request.url).path
        method = request.method
        body = None
        if request.post_data:
            try:
                body = json.loads(request.post_data)
            except Exception:  # noqa: BLE001
                body = request.post_data
        self.requests.append({
            "method": method, "path": path, "body": body,
            "auth": request.headers.get("authorization") or "",
            "t": time.time(),
        })
        if method == "OPTIONS":
            return route.fulfill(status=204, headers={
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type, Authorization",
            })
        if self.paused:
            return route.abort()

        if path == "/api/health" and method == "GET":
            return self._json(route, 200, {"ok": True, "service": "hospitalday-api", "time": utc_now_iso()})

        # POST /api/invites
        if path == "/api/invites" and method == "POST":
            if self._take_error(route, "next_create_error"):
                return
            created_by = body.get("createdBy", "child") if isinstance(body, dict) else "child"
            self.seq += 1
            code = self._make_code()
            secret = format(0xABC000 + self.seq, "064x")
            exp = (datetime.datetime.now(datetime.timezone.utc)
                   + datetime.timedelta(seconds=600)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
            self.invites[code] = {
                "claimSecret": secret, "createdBy": created_by,
                "expiresAt": exp, "pairId": None, "claimed": False,
            }
            self.secrets[secret] = code
            return self._json(route, 201, {
                "ok": True, "code": code, "expiresAt": exp, "expiresInSec": 600, "claimSecret": secret,
            })

        # POST /api/invites/claim
        if path == "/api/invites/claim" and method == "POST":
            if self._take_error(route, "next_claim_error"):
                return
            secret = body.get("claimSecret") if isinstance(body, dict) else None
            code = self.secrets.get(secret)
            if not code:
                return self._error(route, 404, "claim_not_found",
                                   "이미 연결을 마쳤거나 찾을 수 없는 연결 정보예요. 새 초대 코드를 만들어 주세요.")
            inv = self.invites[code]
            if inv["claimed"]:
                return self._error(route, 404, "claim_not_found",
                                   "이미 연결을 마쳤거나 찾을 수 없는 연결 정보예요. 새 초대 코드를 만들어 주세요.")
            if not inv["pairId"]:
                return self._json(route, 200, {"ok": True, "status": "pending"})
            token = self._make_token(inv["createdBy"], self.seq + 1)
            self.tokens[token] = {"pairId": inv["pairId"], "role": inv["createdBy"]}
            inv["claimed"] = True
            return self._json(route, 200, {
                "ok": True, "status": "paired", "pairId": inv["pairId"],
                "role": inv["createdBy"], "token": token,
            })

        # POST /api/invites/connect
        if path == "/api/invites/connect" and method == "POST":
            if self._take_error(route, "next_connect_error"):
                return
            code = body.get("code") if isinstance(body, dict) else None
            role = body.get("role") if isinstance(body, dict) else None
            inv = self.invites.get(code)
            if not inv or inv["pairId"]:
                return self._error(route, 410, "expired",
                                   "초대 코드가 만료됐거나 맞지 않아요. 4번 더 입력할 수 있어요.",
                                   {"X-Attempts-Left": "4"})
            if inv["createdBy"] == role:
                return self._error(route, 400, "role_mismatch",
                                   "초대를 만든 사람과 다른 역할로 연결해 주세요. 4번 더 시도할 수 있어요.",
                                   {"X-Attempts-Left": "4"})
            pair_id = "pair-%d" % (len(self.pairs) + 1)
            self.pairs[pair_id] = {"schedules": []}
            inv["pairId"] = pair_id
            token = self._make_token(role, self.seq + 2)
            self.tokens[token] = {"pairId": pair_id, "role": role}
            return self._json(route, 200, {"ok": True, "pairId": pair_id, "role": role, "token": token})

        # /api/schedules
        if path == "/api/schedules" and method == "GET":
            token = self._token(request)
            if self.force_unauthorized or token not in self.tokens:
                return self._error(route, 401, "unauthorized", "다시 연결해 주세요.")
            info = self.tokens[token]
            pair = self.pairs[info["pairId"]]
            return self._json(route, 200, {"ok": True, "role": info["role"], "schedules": pair["schedules"]})

        if path == "/api/schedules" and method == "POST":
            token = self._token(request)
            if token not in self.tokens:
                return self._error(route, 401, "unauthorized", "다시 연결해 주세요.")
            info = self.tokens[token]
            if info["role"] != "child":
                return self._error(route, 403, "forbidden", "일정 등록은 자녀 토큰으로만 할 수 있어요.")
            if self._take_error(route, "next_schedule_error"):
                return
            pair = self.pairs[info["pairId"]]
            self.seq += 1
            sched = {
                "id": "sched-%d" % self.seq,
                "hospital": body.get("hospital"),
                "department": body.get("department") or None,
                "visitAt": body.get("visitAt"),
                "prep": body.get("prep") or None,
                "acked": False,
                "ackedAt": None,
                "departedAt": None,
                "createdAt": utc_now_iso(),
            }
            pair["schedules"].append(sched)
            return self._json(route, 201, {"ok": True, "schedule": sched})

        m = re.match(r"^/api/schedules/([^/]+)(/ack|/depart)?$", path)
        if m and method == "DELETE" and not m.group(2):
            token = self._token(request)
            if token not in self.tokens:
                return self._error(route, 401, "unauthorized", "다시 연결해 주세요.")
            info = self.tokens[token]
            if info["role"] != "child":
                return self._error(route, 403, "forbidden", "일정 삭제는 자녀 토큰으로만 할 수 있어요.")
            pair = self.pairs[info["pairId"]]
            before = len(pair["schedules"])
            pair["schedules"] = [s for s in pair["schedules"] if s["id"] != m.group(1)]
            if len(pair["schedules"]) == before:
                return self._error(route, 404, "not_found", "일정을 찾을 수 없어요.")
            return self._json(route, 200, {"ok": True, "deletedId": m.group(1)})

        if m and m.group(2) == "/ack" and method == "POST":
            token = self._token(request)
            if token not in self.tokens:
                return self._error(route, 401, "unauthorized", "다시 연결해 주세요.")
            info = self.tokens[token]
            if info["role"] != "senior":
                return self._error(route, 403, "forbidden", "확인 표시는 어르신 토큰으로만 할 수 있어요.")
            if self._take_error(route, "next_ack_error"):
                return
            pair = self.pairs[info["pairId"]]
            sched = next((s for s in pair["schedules"] if s["id"] == m.group(1)), None)
            if not sched:
                return self._error(route, 404, "not_found", "일정을 찾을 수 없어요.")
            want = True if not isinstance(body, dict) or "acked" not in body else bool(body["acked"])
            if want:
                if not sched["acked"]:
                    sched["acked"] = True
                    sched["ackedAt"] = utc_now_iso()
            else:
                if sched["acked"]:
                    if sched["ackedAt"]:
                        dt = datetime.datetime.fromisoformat(sched["ackedAt"].replace("Z", "+00:00"))
                        if (datetime.datetime.now(datetime.timezone.utc) - dt).total_seconds() > 5:
                            return self._error(route, 409, "undo_window_expired", "5초가 지나서 되돌릴 수 없어요.")
                    sched["acked"] = False
                    sched["ackedAt"] = None
            return self._json(route, 200, {"ok": True, "schedule": dict(sched)})

        # /api/schedules/:id/depart — 0.5.5-rc5 계약(어르신 전용 · KST 당일 · 멱등 · 5초 Undo)
        if m and m.group(2) == "/depart" and method in ("POST", "DELETE"):
            token = self._token(request)
            if token not in self.tokens:
                return self._error(route, 401, "unauthorized", "다시 연결해 주세요.")
            info = self.tokens[token]
            if info["role"] != "senior":
                return self._error(route, 403, "forbidden", "출발 표시는 어르신 토큰으로만 할 수 있어요.")
            pair = self.pairs[info["pairId"]]
            sched = next((s for s in pair["schedules"] if s["id"] == m.group(1)), None)
            if not sched:
                return self._error(route, 404, "not_found", "일정을 찾을 수 없어요.")
            if method == "DELETE":
                if not sched.get("departedAt"):
                    return self._json(route, 200, {"ok": True, "schedule": dict(sched)})
                dt = datetime.datetime.fromisoformat(sched["departedAt"].replace("Z", "+00:00"))
                if (datetime.datetime.now(datetime.timezone.utc) - dt).total_seconds() > 5:
                    return self._error(route, 409, "undo_window_expired", "5초가 지나서 되돌릴 수 없어요.")
                sched["departedAt"] = None
                return self._json(route, 200, {"ok": True, "schedule": dict(sched)})
            if sched.get("departedAt"):
                return self._json(route, 200, {"ok": True, "schedule": dict(sched)})
            visit = datetime.datetime.fromisoformat(sched["visitAt"].replace("Z", "+00:00")).astimezone(KST)
            now_kst = datetime.datetime.now(KST)
            if visit.date() != now_kst.date():
                return self._error(route, 409, "not_today", "출발 표시는 병원 가는 당일에만 할 수 있어요.")
            sched["departedAt"] = utc_now_iso()
            return self._json(route, 200, {"ok": True, "schedule": dict(sched)})
        if path == "/api/pair/unpair" and method == "POST":
            token = self._token(request)
            if token not in self.tokens:
                return self._error(route, 401, "unauthorized", "다시 연결해 주세요.")
            if self._take_error(route, "next_unpair_error"):
                return
            info = self.tokens[token]
            if info["role"] != "child":
                return self._error(route, 403, "forbidden", "연결 해지는 자녀 토큰으로만 할 수 있어요.")
            pair_id = info["pairId"]
            if pair_id in self.pairs:
                self.pairs[pair_id]["schedules"] = []
            for t in [t for t, v in self.tokens.items() if v["pairId"] == pair_id]:
                self.tokens.pop(t, None)
            return self._json(route, 200, {"ok": True, "unpaired": True})

        return self._error(route, 404, "not_found", "요청한 주소를 찾을 수 없어요.")


def assert_no_pageerror(page_errors, tag):
    ok(not page_errors, f"[{tag}] 페이지 예외(pageerror) 없음: {page_errors[:2]}")


def main():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{port}"
    base = origin + "/senior-care/"
    live_url = base + "?api=1"

    def context(browser, mock):
        ctx = browser.new_context(
            viewport={"width": 375, "height": 800},
            is_mobile=True,
            has_touch=True,
            locale="ko-KR",
            timezone_id="Asia/Seoul",
        )
        mock.attach(ctx)
        return ctx

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--disable-dev-shm-usage"])

        # ════════════════════════════════════════════════════════
        print("\n[A] 실사용 전 과정 — 초대 생성 → claim 폴링 → 연결 → 일정 등록·동기화 → 확인/되돌리기 → 삭제 → 연결 해제")
        mock = MockApi()
        page_errors = []
        ctx_a = context(browser, mock)
        errs_a, reqs_a = [], []
        page_a = new_page(ctx_a, errs_a, reqs_a, page_errors)
        page_a.goto(live_url, wait_until="load")

        # 초대 생성 POST /api/invites
        wait_until(lambda: len(mock.calls("POST", "/api/invites")) >= 1, timeout=4000, desc="POST /api/invites 호출")
        inv_req = mock.calls("POST", "/api/invites")[0]
        ok(inv_req["body"] == {"createdBy": "child", "isDemo": False},
           f"초대 생성 요청 본문 {{createdBy:'child', isDemo:false}}: {inv_req['body']}")
        wait_until(lambda: read_invite_code_from_text(page_a.locator("#inviteCode").inner_text()) is not None,
                   timeout=3000, desc="서버 초대 코드 표시")
        code_a = read_invite_code_from_text(page_a.locator("#inviteCode").inner_text())
        ok(code_a == self_code(mock, 0), f"서버가 발급한 8자리 코드 표시: {code_a}")
        ok(page_a.locator("#codeStatus").inner_text().strip() == "10분 안에 입력해야 해요.",
           "실사용 모드 코드 상태 문구")
        ok(page_a.locator("#attemptsLeft").inner_text().strip() == "남은 입력 기회 5번",
           "실사용 모드 남은 입력 기회 표시")
        head = page_a.evaluate("""() => ({
          csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '',
          scripts: [...document.scripts].map(s => s.src),
          gtag: typeof window.gtag,
        })""")
        ok("connect-src 'self' https://hospitalday-api.bykosh.workers.dev" in head["csp"],
           "CSP connect-src에 Workers API 도메인 추가")
        ok(head["scripts"] == [base + "app.js"], "스크립트는 app.js 하나만(외부 스크립트·GA 없음)")
        ok(head["gtag"] == "undefined", "gtag 미적재")
        stored = page_a.evaluate("() => JSON.parse(localStorage.getItem('seniorCareApi.v1') || 'null')")
        ok(stored and stored.get("invite") and stored["invite"].get("claimSecret") == self_secret(mock, 0),
           "claimSecret을 seniorCareApi.v1에 보관")
        ok(stored.get("token") is None, "연결 전에는 토큰 없음")

        # claim 1차 폴링 (pending)
        wait_until(lambda: len(mock.calls("POST", "/api/invites/claim")) >= 1, timeout=6000,
                   desc="POST /api/invites/claim 1차 폴링(3~5초)")
        claim_reqs = mock.calls("POST", "/api/invites/claim")
        ok(claim_reqs[0]["body"] == {"claimSecret": self_secret(mock, 0)},
           "claim 요청 본문 {claimSecret}")
        ok(3000 <= (claim_reqs[0]["t"] - inv_req["t"]) * 1000 <= 6000,
           "claim 폴링 간격 3~5초 (%.1fs)" % (claim_reqs[0]["t"] - inv_req["t"]))
        ok(page_a.locator("#screen-connect").is_visible(),
           "pending 응답이면 연결 화면 유지")
        wait_until(lambda: len(mock.calls("POST", "/api/invites/claim")) >= 2, timeout=6000,
                   desc="claim 2차 폴링")
        claims = mock.calls("POST", "/api/invites/claim")
        gap = (claims[1]["t"] - claims[0]["t"])
        ok(3.0 <= gap <= 5.8, f"claim 폴링 간격 유지(%.1fs)" % gap)

        # 어르신 기기(B)에서 코드 입력 → POST /api/invites/connect
        ctx_b = context(browser, mock)
        errs_b, reqs_b = [], []
        page_b = new_page(ctx_b, errs_b, reqs_b, page_errors)
        page_b.goto(live_url, wait_until="load")
        wait_until(lambda: read_invite_code_from_text(page_b.locator("#inviteCode").inner_text()) is not None,
                   timeout=3000, desc="B 초대 코드 준비")
        page_b.fill("#codeInput", code_a.lower())
        ok(page_b.input_value("#codeInput") == code_a, "소문자 입력 → 대문자 정규화")
        page_b.click("#connectSeniorBtn")
        wait_until(lambda: page_b.locator("#screen-senior:not([hidden])").count() == 1,
                   timeout=4000, desc="B 어르신 화면 전환")
        conn_reqs = mock.calls("POST", "/api/invites/connect")
        ok(len(conn_reqs) == 1 and conn_reqs[0]["body"] == {"code": code_a, "role": "senior", "isDemo": False},
           f"연결 요청 본문 {{code, role:'senior', isDemo:false}}: {conn_reqs[0]['body'] if conn_reqs else None}")
        stored_b = page_b.evaluate("() => JSON.parse(localStorage.getItem('seniorCareApi.v1') || 'null')")
        ok(stored_b.get("role") == "senior" and stored_b.get("token", "").startswith("a" * 16),
           "어르신 토큰·역할을 seniorCareApi.v1에 저장")
        ok(stored_b.get("invite") is None, "연결 후 대기 초대 정보 정리")
        wait_until(lambda: len(mock.calls("GET", "/api/schedules")) >= 1, timeout=3000, desc="B GET /api/schedules")
        ok(mock.calls("GET", "/api/schedules")[0]["auth"].startswith("Bearer aaaa"),
           "GET /api/schedules Authorization: Bearer <어르신 토큰>")

        # 생성 기기(A)가 claim 폴링으로 paired 수신 → 자동 연결
        wait_until(lambda: page_a.locator("#screen-child:not([hidden])").count() == 1,
                   timeout=10000, desc="A claim paired → 자녀 화면 자동 연결")
        stored_a = page_a.evaluate("() => JSON.parse(localStorage.getItem('seniorCareApi.v1') || 'null')")
        ok(stored_a.get("role") == "child" and stored_a.get("token", "").startswith("cccc"),
           "생성 기기 토큰·역할(자녀)을 claim 응답으로 저장")
        ok(stored_a.get("invite") is None, "paired 후 claimSecret 정리")
        paired_calls = [c for c in mock.calls("POST", "/api/invites/claim")
                        if c["body"] == {"claimSecret": self_secret(mock, 0)}]
        ok(len(paired_calls) >= 2, "claim 폴링으로 paired 수신(2회 이상 요청)")
        # paired 이후에는 같은 claimSecret 폴링을 중단한다
        n_paired_secret = len(paired_calls)
        page_a.wait_for_timeout(4500)
        n_after = len([c for c in mock.calls("POST", "/api/invites/claim")
                       if c["body"] == {"claimSecret": self_secret(mock, 0)}])
        ok(n_after == n_paired_secret, "paired 수신 후 claimSecret 폴링 중단")

        # 자녀(A) 일정 등록 → POST /api/schedules
        today = today_kst()
        fill_schedule_form(page_a, hospital="OO대학교병원", dept="내과", time_str="14:00", prep="")
        page_a.click('#prepQuick [data-prep-chip="신분증"]')
        page_a.click('#prepQuick [data-prep-chip="아침 금식"]')
        ok(page_a.input_value("#fPrep") == "신분증 · 아침 금식", "준비물 칩 조합 유지")
        page_a.click("#addScheduleBtn")
        wait_until(lambda: len(mock.calls("POST", "/api/schedules")) >= 1, timeout=4000, desc="POST /api/schedules")
        sreq = mock.calls("POST", "/api/schedules")[0]
        ok(sreq["auth"].startswith("Bearer cccc"), "일정 등록 Authorization: Bearer <자녀 토큰>")
        ok(sreq["body"].get("hospital") == "OO대학교병원" and sreq["body"].get("department") == "내과",
           "dept → department 매핑 · 병원명 전송")
        ok(sreq["body"].get("prep") == "신분증 · 아침 금식", "준비물 전송")
        ok(sreq["body"].get("isDemo") is False, "일정 등록 isDemo:false")
        exp_iso = kst_iso(today, 14, 0)
        ok(sreq["body"].get("visitAt") == exp_iso,
           f"date+time → ISO visitAt(KST 14:00 = {exp_iso}): {sreq['body'].get('visitAt')}")
        wait_until(lambda: page_a.locator("#scheduleCount").inner_text() == "1", timeout=3000, desc="자녀 목록 1건")
        card_a = page_a.locator("#childList .child-card").filter(has_text="OO대학교병원")
        ok(card_a.locator(".child-time").inner_text() == "오후 2시", "자녀 카드 시간 12시간제 표기")
        ok(card_a.locator(".child-status.is-wait").count() == 1, "등록 직후 미확인 상태")
        ok("일정을 등록했어요" in page_a.locator("#scheduleMsg").inner_text(), "등록 성공 안내")
        ok(page_a.input_value("#fHospital") == "" and page_a.locator("#prepCount").inner_text() == "0/30",
           "등록 후 폼 초기화")
        sched_id = "sched-%d" % (mock.seq)

        # 어르신(B) 화면에 3~5초 폴링으로 반영
        wait_until(lambda: page_b.locator("#seniorList .senior-card").count() == 1, timeout=6500,
                   desc="B 폴링으로 일정 반영")
        card_b = page_b.locator("#seniorList .senior-card").filter(has_text="OO대학교병원")
        ok(card_b.locator(".senior-action").inner_text().strip() == "오늘 오후 2시, OO대학교병원 가시는 날이에요",
           "어르신 카드 행동 문장 표시")
        ok(card_b.locator(".senior-prep").inner_text().strip() == "챙길 것: 신분증 · 아침 금식",
           "어르신 카드 준비물 표시")

        # visibilitychange 즉시 동기화 — 서버에 새 일정이 생겼을 때 탭 복귀 즉시 반영
        tomorrow = today + datetime.timedelta(days=1)
        mock.pairs["pair-1"]["schedules"].append({
            "id": "sched-vis", "hospital": "행복한내과의원", "department": "정형외과",
            "visitAt": kst_iso(tomorrow, 9, 30), "prep": "신분증", "acked": False,
            "ackedAt": None, "createdAt": utc_now_iso(),
        })
        before_gets = len(mock.calls("GET", "/api/schedules"))
        t_disp = time.time()
        page_b.evaluate("""() => {
          try { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); } catch (e) {}
          document.dispatchEvent(new Event('visibilitychange'));
        }""")
        wait_until(lambda: page_b.locator("#seniorList .senior-card").count() == 2, timeout=1800,
                   desc="visibilitychange 즉시 동기화")
        elapsed = time.time() - t_disp
        ok(elapsed < 1.6, f"visibilitychange 후 1.6초 이내 즉시 동기화({elapsed:.2f}s)")
        ok(len(mock.calls("GET", "/api/schedules")) > before_gets, "visibilitychange가 GET /api/schedules 유발")

        # 어르신 확인 → POST /api/schedules/:id/ack {acked:true}
        card_b = page_b.locator("#seniorList .senior-card").filter(has_text="OO대학교병원")
        card_b.locator("[data-ack]").click()
        wait_until(lambda: len(mock.calls("POST", "/api/schedules/" + sched_id + "/ack")) >= 1,
                   timeout=3000, desc="ack true 요청")
        ack_req = mock.calls("POST", "/api/schedules/" + sched_id + "/ack")[0]
        ok(ack_req["auth"].startswith("Bearer aaaa"), "ack Authorization: Bearer <어르신 토큰>")
        ok(ack_req["body"].get("acked") is True and ack_req["body"].get("isDemo") is False,
           "ack 요청 {acked:true, isDemo:false}")
        wait_until(lambda: card_b.locator(".ack-done").count() == 1, timeout=3000, desc="확인 완료 표시")
        ok(card_b.locator(".ack-done").inner_text().strip().replace("✓", "").strip() == "자녀에게 전달 완료",
           "확인 후 「자녀에게 전달 완료」 표시")
        ok(card_b.locator(".undo-btn").is_visible(), "5초 되돌리기 버튼 표시")

        # 되돌리기 → POST /api/schedules/:id/ack {acked:false}
        card_b.locator(".undo-btn").click()
        wait_until(lambda: len(mock.calls("POST", "/api/schedules/" + sched_id + "/ack")) >= 2,
                   timeout=3000, desc="ack false 요청")
        undo_req = mock.calls("POST", "/api/schedules/" + sched_id + "/ack")[1]
        ok(undo_req["body"].get("acked") is False and undo_req["body"].get("isDemo") is False,
           "되돌리기 요청 {acked:false, isDemo:false}")
        wait_until(lambda: card_b.locator("[data-ack]").count() == 1, timeout=3000, desc="되돌리기 후 미확인 복귀")
        ok(card_b.locator(".ack-done").count() == 0, "되돌리면 전달 완료 표시 사라짐")

        # 다시 확인 → 409 undo_window_expired 응답 매핑
        card_b.locator("[data-ack]").click()
        wait_until(lambda: card_b.locator(".ack-done").count() == 1, timeout=3000, desc="다시 확인")
        mock.next_ack_error = {"status": 409, "error": "undo_window_expired", "message": "5초가 지나서 되돌릴 수 없어요."}
        card_b.locator(".undo-btn").click()
        wait_until(lambda: "5초가 지나서 되돌릴 수 없어요" in page_b.locator("#seniorMsg").inner_text(),
                   timeout=3000, desc="409 undo_window_expired 안내")
        ok(page_b.locator("#seniorMsg").is_visible(), "어르신 화면 오류 안내(#seniorMsg) 표시")
        wait_until(lambda: card_b.locator(".ack-done").count() == 1, timeout=5000, desc="409 후 서버 상태 재동기화")
        ok(card_b.locator(".undo-btn").count() == 0, "되돌리기 창이 닫혀 되돌리기 버튼 제거")

        # 자녀(A) 폴링으로 확인 완료 반영
        wait_until(lambda: page_a.locator("#childList .child-card").filter(has_text="OO대학교병원")
                   .locator(".child-status.is-acked").count() == 1, timeout=6500, desc="자녀 화면 확인 완료 반영")
        ccard = page_a.locator("#childList .child-card").filter(has_text="OO대학교병원")
        ok(ccard.locator(".status-text").inner_text().strip() == "확인 완료", "자녀 카드 「확인 완료」")
        ok(re.fullmatch(r"오늘 (오전|오후) \d{1,2}:\d{2} 확인", ccard.locator(".status-time").inner_text().strip()) is not None,
           "자녀 카드 확인 시각 표기")
        ok(ccard.locator(".child-advice").count() == 0, "확인 완료 시 미확인 안내 제거")

        # 0.5.5-rc5: 카카오맵·네이버지도 길찾기 링크 (API 키 불필요, 새 창 noopener noreferrer)
        kakao_a = ccard.locator(".child-map-link.is-kakao")
        naver_a = ccard.locator(".child-map-link.is-naver")
        ok(kakao_a.count() == 1 and naver_a.count() == 1, "자녀 카드에 카카오맵·네이버지도 링크 2종")
        q_hosp = quote("OO대학교병원", safe="-_.!~*'()")
        ok(kakao_a.get_attribute("href") == "https://map.kakao.com/link/search/" + q_hosp,
           f"카카오맵 링크(병원명 URL 인코딩): {kakao_a.get_attribute('href')}")
        ok(naver_a.get_attribute("href") == "https://map.naver.com/p/search/" + q_hosp,
           f"네이버지도 링크(병원명 URL 인코딩): {naver_a.get_attribute('href')}")
        ok(kakao_a.get_attribute("target") == "_blank" and naver_a.get_attribute("target") == "_blank",
           "지도 링크 새 창(target=_blank)")
        ok("noopener" in (kakao_a.get_attribute("rel") or "") and "noreferrer" in (kakao_a.get_attribute("rel") or ""),
           "지도 링크 rel=\"noopener noreferrer\"")
        ok(kakao_a.inner_text().strip() == "카카오맵" and naver_a.inner_text().strip() == "네이버지도",
           "지도 링크 문구 카카오맵·네이버지도")
        kbox = kakao_a.bounding_box()
        ok(kbox and kbox["height"] >= 44, f"지도 링크 터치 타깃 44px 이상({kbox['height'] if kbox else None}px)")

        # 0.5.5-rc5: 서버 GET 응답의 departedAt → 「가는 중 · HH:MM」 우선 표시 + 확인 시각 보조 줄 (3~5초 폴링 자동 반영)
        srv_sched = next(s for s in mock.pairs["pair-1"]["schedules"] if s["id"] == sched_id)
        ok(srv_sched.get("departedAt") is None, "등록 직후 서버 일정 departedAt null")
        srv_sched["departedAt"] = utc_now_iso()
        wait_until(lambda: page_a.locator("#childList .child-card").filter(has_text="OO대학교병원")
                   .locator(".child-status.is-departed").count() == 1, timeout=6500,
                   desc="폴링으로 자녀 카드 「가는 중」 배지 반영")
        ccard = page_a.locator("#childList .child-card").filter(has_text="OO대학교병원")
        ok(ccard.locator(".status-text").inner_text().strip() == "가는 중", "departedAt 있으면 상태 배지 「가는 중」 우선")
        dep_time = ccard.locator(".status-time").inner_text().strip()
        ok(re.fullmatch(r"· 오늘 (오전|오후) \d{1,2}:\d{2}", dep_time) is not None,
           f"「가는 중」 옆 시각 표기 '· 오늘 오후 h:mm': {dep_time!r}")
        ok(ccard.locator(".child-status.is-acked").count() == 0, "「가는 중」이 「확인 완료」보다 우선")
        sub = ccard.locator(".child-status-sub").inner_text().strip()
        ok(re.fullmatch(r"확인 완료 · 오늘 (오전|오후) \d{1,2}:\d{2} 확인", sub) is not None,
           f"확인 시각은 보조 줄 「확인 완료 · … 확인」: {sub!r}")
        ok(ccard.locator(".child-advice.is-departed").count() == 1
           and "가시는 중" in ccard.locator(".child-advice").inner_text(), "「가는 중」 안내 문구")
        ok(page_a.evaluate("() => [...document.querySelectorAll('#childList .child-map-link')].every(a => a.offsetWidth > 0 && a.offsetHeight >= 44)"),
           "지도 링크 표시·터치 타깃 유지")
        # departedAt 이 사라지면 기존 「확인 완료」 배지로 돌아간다
        srv_sched["departedAt"] = None
        wait_until(lambda: page_a.locator("#childList .child-card").filter(has_text="OO대학교병원")
                   .locator(".child-status.is-acked").count() == 1, timeout=6500,
                   desc="departedAt 제거 → 확인 완료 배지 복귀")
        ok(page_a.locator("#childList .child-card").filter(has_text="OO대학교병원")
           .locator(".child-status-sub").count() == 0, "가는 중이 아니면 보조 줄 없음")

        # 자녀(A) 일정 삭제 → DELETE /api/schedules/:id
        ccard.locator(".del-btn").click()
        wait_until(lambda: len(mock.calls("DELETE", "/api/schedules/" + sched_id)) >= 1,
                   timeout=3000, desc="DELETE /api/schedules/:id")
        del_req = mock.calls("DELETE", "/api/schedules/" + sched_id)[0]
        ok(del_req["auth"].startswith("Bearer cccc"), "삭제 Authorization: Bearer <자녀 토큰>")
        wait_until(lambda: "일정을 삭제했어요" in page_a.locator("#scheduleMsg").inner_text(),
                   timeout=3000, desc="삭제 성공 안내")
        ok(page_a.locator("#childList .child-card").filter(has_text="OO대학교병원").count() == 0,
           "삭제한 일정이 자녀 목록에서 제거")
        # 다음 폴링에서 서버에 남은 sched-vis가 반영된다
        wait_until(lambda: page_a.locator("#childList .child-card").filter(has_text="행복한내과의원").count() == 1,
                   timeout=6500, desc="폴링으로 서버의 다른 일정 반영")
        ok(page_a.locator("#scheduleCount").inner_text() == "1", "폴링 동기화 후 일정 1건 유지")

        # 자녀(A) 연결 해제 → POST /api/pair/unpair
        before_unpair_inv = len(mock.calls("POST", "/api/invites"))
        page_a.click("#reconnectBtn")
        wait_until(lambda: len(mock.calls("POST", "/api/pair/unpair")) >= 1, timeout=3000, desc="POST /api/pair/unpair")
        unpair_req = mock.calls("POST", "/api/pair/unpair")[0]
        ok(unpair_req["auth"].startswith("Bearer cccc"), "unpair Authorization: Bearer <자녀 토큰>")
        wait_until(lambda: page_a.locator("#screen-connect:not([hidden])").count() == 1,
                   timeout=4000, desc="연결 해제 후 연결 화면 복귀")
        ok("연결을 해제했어요" in page_a.locator("#connectMsg").inner_text(), "연결 해제 안내 문구")
        stored_a2 = page_a.evaluate("() => JSON.parse(localStorage.getItem('seniorCareApi.v1') || 'null')")
        ok(stored_a2.get("token") is None and stored_a2.get("invite") is not None,
           "자녀 로컬 세션 정리 + 새 초대 생성")
        wait_until(lambda: len(mock.calls("POST", "/api/invites")) == before_unpair_inv + 1,
                   timeout=3000, desc="해제 후 새 초대 생성")
        ok(page_a.locator("#inviteCode").inner_text().strip() != "---- ----", "새 초대 코드 표시")
        ok(len(mock.pairs["pair-1"]["schedules"]) == 0, "서버 페어 일정 파기 확인(목)")
        ok("a" * 16 not in "".join(mock.tokens.keys()), "페어 토큰 파기 확인(목)")

        # 페어가 사라진 어르신(B)은 다음 GET에서 401 unauthorized → 연결 화면 복귀
        wait_until(lambda: page_b.locator("#screen-connect:not([hidden])").count() == 1,
                   timeout=6500, desc="B 401 unauthorized → 연결 화면")
        ok("연결이 끊겼어요" in page_b.locator("#connectMsg").inner_text(), "unauthorized 사용자 안내")
        stored_b2 = page_b.evaluate("() => JSON.parse(localStorage.getItem('seniorCareApi.v1') || 'null')")
        ok(stored_b2.get("token") is None, "unauthorized 시 어르신 로컬 토큰 정리")

        # 실사용 모드 요청은 모두 API 도메인으로만 나갔는지
        ext = [u for u in reqs_a + reqs_b
               if not u.startswith(origin) and not u.startswith(API_HOST) and not u.startswith("data:")]
        ok(not ext, f"외부 요청은 Workers API 도메인만: {ext[:2]}")
        demo_checked = [r for r in mock.requests
                        if r["method"] == "POST" and isinstance(r["body"], dict)
                        and (r["path"] in ("/api/invites", "/api/invites/connect", "/api/schedules")
                             or r["path"].endswith("/ack"))]
        ok(len(demo_checked) >= 4 and all(r["body"].get("isDemo") is False for r in demo_checked),
           "실사용 요청 본문은 모두 isDemo:false")
        assert_no_pageerror(page_errors, "A")
        ctx_a.close()
        ctx_b.close()

        # ════════════════════════════════════════════════════════
        print("\n[B] 오류 코드 매핑 — role_mismatch · expired · locked(Retry-After) · rate_limited · claim_expired · claim_not_found · blocked")
        mock_b = MockApi()
        page_errors = []
        ctx_c = context(browser, mock_b)
        errs_c, reqs_c = [], []
        page_c = new_page(ctx_c, errs_c, reqs_c, page_errors)
        page_c.goto(live_url, wait_until="load")
        wait_until(lambda: read_invite_code_from_text(page_c.locator("#inviteCode").inner_text()) is not None,
                   timeout=4000, desc="C 초대 코드")
        code_c = read_invite_code_from_text(page_c.locator("#inviteCode").inner_text())

        # ① role_mismatch — X-Attempts-Left를 CORS로 노출하지 않아도 메시지의 "N번 더"로 남은 횟수 처리
        mock_b.next_connect_error = {
            "status": 400, "error": "role_mismatch",
            "message": "초대를 만든 사람과 다른 역할로 연결해 주세요. 4번 더 시도할 수 있어요.",
            "headers": {"X-Attempts-Left": "4"}, "no_expose": True,
        }
        page_c.fill("#codeInput", code_c)
        page_c.click("#connectChildBtn")
        wait_until(lambda: "다른 역할" in page_c.locator("#connectMsg").inner_text(), timeout=3000, desc="role_mismatch 안내")
        ok("4번 더 시도할 수 있어요" in page_c.locator("#connectMsg").inner_text(), "role_mismatch 한국어 안내")
        ok(page_c.locator("#attemptsLeft").inner_text().strip() == "남은 입력 기회 4번",
           "X-Attempts-Left(4) 반영 — 헤더 비노출 시 서버 메시지로 폴백")
        ok(page_c.input_value("#codeInput") == "", "실패 후 코드 입력 초기화")

        # ② expired (410) + X-Attempts-Left
        mock_b.next_connect_error = {
            "status": 410, "error": "expired",
            "message": "초대 코드가 만료됐거나 맞지 않아요. 3번 더 입력할 수 있어요.",
            "headers": {"X-Attempts-Left": "3"},
        }
        page_c.fill("#codeInput", "ZZZZ9999")
        page_c.click("#connectSeniorBtn")
        wait_until(lambda: "만료" in page_c.locator("#connectMsg").inner_text(), timeout=3000, desc="expired 안내")
        ok("3번 더 입력할 수 있어요" in page_c.locator("#connectMsg").inner_text(), "expired 남은 횟수 안내")
        ok(page_c.locator("#attemptsLeft").inner_text().strip() == "남은 입력 기회 3번", "expired 남은 입력 기회 3번")

        # ③ locked (429) + Retry-After(2초) → 잠금 표시 후 자동 해제
        mock_b.next_connect_error = {
            "status": 429, "error": "locked",
            "message": "5번 잘못 입력해서 잠시 입력이 잠겼어요. 잠시 후 새 코드로 다시 시도해 주세요.",
            "headers": {"Retry-After": "2", "X-Attempts-Left": "0"},
        }
        page_c.fill("#codeInput", "ZZZZ9999")
        page_c.click("#connectSeniorBtn")
        wait_until(lambda: page_c.locator("#attemptsLeft").inner_text().strip() == "입력 잠금 중",
                   timeout=3000, desc="locked 표시")
        ok("2초 동안 입력이 잠깁니다" in page_c.locator("#connectMsg").inner_text(), "Retry-After(2초) 반영 안내")
        ok(page_c.locator("#codeInput").is_disabled() and page_c.locator("#connectSeniorBtn").is_disabled()
           and page_c.locator("#newCodeBtn").is_disabled(),
           "잠금 중 입력·버튼 비활성화")
        ok(page_c.locator("#fillCodeBtn").count() == 0, "시연용 「코드 채우기」 버튼 제거됨")
        wait_until(lambda: page_c.locator("#attemptsLeft").inner_text().strip() == "남은 입력 기회 5번",
                   timeout=4000, desc="잠금 자동 해제")
        ok("잠금이 풀렸어요" in page_c.locator("#connectMsg").inner_text(), "잠금 해제 안내")
        ok(not page_c.locator("#codeInput").is_disabled(), "잠금 해제 후 입력 활성화")

        # ④ 초대 생성 rate_limited (429) + Retry-After(45초)
        mock_b.next_create_error = {
            "status": 429, "error": "rate_limited",
            "message": "잠시 초대 코드를 너무 많이 만들었어요. 잠시 후 다시 시도해 주세요.",
            "headers": {"Retry-After": "45"},
        }
        page_c.click("#newCodeBtn")
        wait_until(lambda: "45초 후 다시 시도해 주세요" in page_c.locator("#connectMsg").inner_text(),
                   timeout=3000, desc="rate_limited Retry-After 안내")
        ok("너무 많았어요" in page_c.locator("#connectMsg").inner_text(), "rate_limited 한국어 안내")

        # ⑤ 새 코드 받기 성공 후 claim_expired(410) → 초대 정리 + 안내
        before_claims = len(mock_b.calls("POST", "/api/invites/claim"))
        page_c.click("#newCodeBtn")
        wait_until(lambda: len(mock_b.calls("POST", "/api/invites")) >= 3, timeout=3000, desc="새 코드 생성 요청")
        wait_until(lambda: len(mock_b.calls("POST", "/api/invites/claim")) > before_claims, timeout=6000,
                   desc="새 초대 claim 폴링")
        mock_b.next_claim_error = {
            "status": 410, "error": "claim_expired", "message": "연결 시간이 지났어요. 새 초대 코드를 만들어 주세요.",
        }
        wait_until(lambda: "연결 시간이 지났어요" in page_c.locator("#connectMsg").inner_text(),
                   timeout=6500, desc="claim_expired 안내")
        ok(page_c.locator("#inviteCode").inner_text().strip() == "---- ----", "claim_expired 후 초대 코드 정리")
        stored_c = page_c.evaluate("() => JSON.parse(localStorage.getItem('seniorCareApi.v1') || 'null')")
        ok(stored_c.get("invite") is None, "claim_expired 후 claimSecret 제거")
        ok(mock_b.calls("POST", "/api/invites/claim")[-1]["body"].get("claimSecret") is not None,
           "claim 요청에 claimSecret 포함")

        # ⑥ claim_not_found(404)
        page_c.click("#newCodeBtn")
        wait_until(lambda: len(mock_b.calls("POST", "/api/invites")) >= 4, timeout=3000, desc="재발급 요청")
        claims_now = len(mock_b.calls("POST", "/api/invites/claim"))
        mock_b.next_claim_error = {
            "status": 404, "error": "claim_not_found",
            "message": "이미 연결을 마쳤거나 찾을 수 없는 연결 정보예요. 새 초대 코드를 만들어 주세요.",
        }
        wait_until(lambda: "찾을 수 없는 연결 정보" in page_c.locator("#connectMsg").inner_text(),
                   timeout=6500, desc="claim_not_found 안내")
        ok(page_c.locator("#inviteCode").inner_text().strip() == "---- ----", "claim_not_found 후 초대 코드 정리")

        # ⑦ blocked (400) — 클라이언트 검사를 통과하지만 서버가 민감 키워드로 거절하는 경우
        #    (초대를 만든 역할 senior, 코드로 child 연결)
        mock_b.seq += 1
        code_s = "HJKLMNPQ"
        secret_s = format(0xDEF000 + mock_b.seq, "064x")
        exp_s = (datetime.datetime.now(datetime.timezone.utc)
                 + datetime.timedelta(seconds=600)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        mock_b.invites[code_s] = {"claimSecret": secret_s, "createdBy": "senior",
                                  "expiresAt": exp_s, "pairId": None, "claimed": False}
        mock_b.secrets[secret_s] = code_s
        page_c.fill("#codeInput", code_s)
        page_c.click("#connectChildBtn")
        wait_until(lambda: page_c.locator("#screen-child:not([hidden])").count() == 1,
                   timeout=4000, desc="C 자녀 화면 연결")
        mock_b.next_schedule_error = {
            "status": 400, "error": "blocked",
            "message": "진단·처방·복약 같은 의료정보나 주민등록번호·전화번호는 입력할 수 없어요. 병원명·시간·준비물만 적어 주세요.",
        }
        fill_schedule_form(page_c, hospital="OO대학교병원", dept="내과", time_str="10:00", prep="아스피린 챙기기")
        page_c.click("#addScheduleBtn")
        wait_until(lambda: "입력할 수 없어요" in page_c.locator("#scheduleMsg").inner_text(),
                   timeout=3000, desc="blocked 안내")
        ok("의료정보" in page_c.locator("#scheduleMsg").inner_text(), "blocked 서버 안내 메시지 표시")
        ok(page_c.locator("#scheduleCount").inner_text() == "0", "blocked 시 등록 안 됨")
        ok(page_c.get_attribute("#fPrep", "aria-invalid") == "true", "blocked 시 입력 필드 표시")
        breq = mock_b.calls("POST", "/api/schedules")[-1]
        ok(breq["body"].get("isDemo") is False and breq["body"].get("prep") == "아스피린 챙기기",
           "blocked 요청에도 isDemo:false·준비물 전송")

        # ⑧ forbidden (403) — 어르신 토큰으로 일정 등록 시도는 UI상 불가하지만 메시지 매핑 확인용으로 직접 호출 검증은 생략
        assert_no_pageerror(page_errors, "B")
        ctx_c.close()

        # ════════════════════════════════════════════════════════
        print("\n[C] 어르신 로컬 연결 해제(자녀 unpair 미호출) · 새 초대 createdBy=senior · 「코드 채우기」→ 데모 모드(API 호출 0)")
        mock_c = MockApi()
        page_errors = []
        ctx_d = context(browser, mock_c)
        errs_d, reqs_d = [], []
        page_d = new_page(ctx_d, errs_d, reqs_d, page_errors)
        page_d.goto(live_url, wait_until="load")
        wait_until(lambda: len(mock_c.calls("POST", "/api/invites")) >= 1, timeout=4000, desc="D 초대 생성")
        code_d = self_code(mock_c, 0)
        wait_until(lambda: read_invite_code_from_text(page_d.locator("#inviteCode").inner_text()) == code_d,
                   timeout=3000, desc="D 코드 표시")
        # 초대를 만든 역할(child)과 다른 senior로 연결
        page_d.fill("#codeInput", code_d)
        page_d.click("#connectSeniorBtn")
        wait_until(lambda: page_d.locator("#screen-senior:not([hidden])").count() == 1, timeout=4000,
                   desc="D 어르신 화면")
        ok(page_d.locator("#demoToggleBtn").is_visible() and not page_d.locator("#reconnectBtn").is_visible(),
           "어르신 화면은 「연결 설정」 뒤에 연결 해제 버튼")
        page_d.click("#demoToggleBtn")
        page_d.click("#reconnectBtn")
        ok(page_d.locator("#reconnectConfirm").is_visible(), "어르신 연결 해제 한 번 더 확인")
        page_d.click("#reconnectYesBtn")
        wait_until(lambda: page_d.locator("#screen-connect:not([hidden])").count() == 1, timeout=4000,
                   desc="D 연결 화면 복귀")
        ok(len(mock_c.calls("POST", "/api/pair/unpair")) == 0, "어르신은 pair/unpair를 호출하지 않고 로컬만 해제")
        wait_until(lambda: len(mock_c.calls("POST", "/api/invites")) >= 2, timeout=3000, desc="어르신 새 초대 생성")
        inv_reqs_d = mock_c.calls("POST", "/api/invites")
        ok(inv_reqs_d[-1]["body"] == {"createdBy": "senior", "isDemo": False},
           "어르신 해제 후 새 초대는 createdBy:senior")
        ok("연결을 해제했어요" in page_d.locator("#connectMsg").inner_text(), "어르신 연결 해제 안내")
        stored_d = page_d.evaluate("() => JSON.parse(localStorage.getItem('seniorCareApi.v1') || 'null')")
        ok(stored_d.get("token") is None and stored_d.get("role") is None, "어르신 로컬 토큰·역할 정리")

        # 시연용 「코드 채우기」 버튼은 화면에서 제거됨 — 내부 확인 모드는 ?demo=1 로만 진입(API 호출 0)
        ok(page_d.locator("#fillCodeBtn").count() == 0, "「코드 채우기」 버튼 제거")
        api_calls_before = len(mock_c.requests)
        page_d.goto(base + "?demo=1", wait_until="load")
        demo_code = read_invite_code_from_text(page_d.locator("#inviteCode").inner_text())
        ok(bool(demo_code), "?demo=1 로컬 확인 모드 초대 코드 표시")
        page_d.fill("#codeInput", demo_code)
        page_d.click("#connectSeniorBtn")
        wait_until(lambda: page_d.locator("#screen-senior:not([hidden])").count() == 1, timeout=3000,
                   desc="데모 어르신 화면")
        # 데모 모드에서 자녀 화면 전환 + 일정 등록(로컬)
        page_d.click("#demoToggleBtn")
        page_d.click("#modeChildBtn")
        wait_until(lambda: page_d.locator("#screen-child:not([hidden])").count() == 1, timeout=3000,
                   desc="데모 자녀 화면")
        fill_schedule_form(page_d, hospital="데모병원", dept="내과", time_str="11:00", prep="신분증")
        page_d.click("#addScheduleBtn")
        wait_until(lambda: page_d.locator("#scheduleCount").inner_text() == "1", timeout=3000, desc="데모 일정 등록")
        ok(len(mock_c.requests) == api_calls_before,
           f"데모 모드에서는 API 호출 0건(요청 {len(mock_c.requests) - api_calls_before}건)")
        tele = page_d.evaluate("() => JSON.parse(localStorage.getItem('seniorCareTelemetry.v1') || '[]')")
        ev = [e for e in tele if e.get("event") == "senior_schedule_add"][-1]
        ok(ev["params"].get("is_demo") is True, "데모 일정 등록 계측 is_demo:true")
        shared_d = page_d.evaluate("() => JSON.parse(localStorage.getItem('seniorCareProto.v1') || '{}')")
        ok(len(shared_d.get("schedules", [])) == 1 and shared_d["schedules"][0]["hospital"] == "데모병원",
           "데모 일정은 기존 localStorage(seniorCareProto.v1)에 저장")
        assert_no_pageerror(page_errors, "C")
        ctx_d.close()

        browser.close()
    httpd.shutdown()
    print(f"\nAPI E2E 결과: 통과 ({PASSED}개 확인)")
    return 0


def self_code(mock, idx):
    """목이 발급한 idx번째 초대 코드."""
    codes = [c for c, r in sorted(mock.invites.items(), key=lambda kv: kv[1]["claimSecret"])]
    return codes[idx]


def self_secret(mock, idx):
    secrets = sorted(mock.secrets.keys())
    return secrets[idx]


if __name__ == "__main__":
    try:
        sys.exit(main())
    except AssertionError as e:
        print("\nAPI E2E 실패:", e)
        sys.exit(1)
