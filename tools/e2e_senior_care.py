#!/usr/bin/env python3
"""senior-care v1.1 — Playwright 375px 모바일 E2E (기존 시나리오 + v1.1 피드백 전수).

실행: python3 tools/e2e_senior_care.py
종료 코드 0 = 전부 통과, 1 = 실패.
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
from urllib.parse import quote
from zoneinfo import ZoneInfo

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
KST = ZoneInfo("Asia/Seoul")
CHARS = set("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")

# 워크스페이스에 받아 둔 chromium 공유 라이브러리(sysroot)가 있으면 먼저 찾게 한다.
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


def wait_until(fn, timeout=4000, desc="condition"):
    end = time.time() + timeout / 1000.0
    last = None
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception as e:  # noqa: BLE001
            last = e
        time.sleep(0.05)
    raise AssertionError(f"timeout: {desc} (last={last})")


def today_kst():
    return datetime.datetime.now(KST).date()


def ymd(d):
    return d.strftime("%Y-%m-%d")


def new_page(ctx, errs, reqs):
    page = ctx.new_page()
    page.on("console", lambda m: errs.append(m.text[:120]) if m.type == "error" else None)
    page.on("pageerror", lambda e, err=errs: err.append("pageerror: " + str(e)[:160]))
    page.on("request", lambda r, rq=reqs: rq.append(r.url))
    return page


def telemetry(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('seniorCareTelemetry.v1') || '[]')")


def last_event(page, name):
    evs = [e for e in telemetry(page) if e.get("event") == name]
    return evs[-1] if evs else None


def shared_state(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('seniorCareProto.v1') || '{}')")


def read_invite_code(page):
    txt = page.locator("#inviteCode").inner_text().strip()
    m = re.fullmatch(r"([A-Z0-9]{4}) ([A-Z0-9]{4})", txt)
    ok(bool(m), f"초대 코드가 'XXXX XXXX' 형식으로 보임: {txt!r}")
    code = m.group(1) + m.group(2)
    ok(len(code) == 8 and all(c in CHARS for c in code), "초대 코드 8자리 · 헷갈리는 글자(0/O/1/I) 제외")
    return code


def fill_schedule_form(page, hospital="", dept="", time_str=None, prep=None):
    page.fill("#fHospital", hospital)
    page.fill("#fDept", dept)
    if time_str is not None:
        page.fill("#fTime", time_str)
    if prep is not None:
        page.fill("#fPrep", prep)


def set_custom_date(page, date_ymd):
    page.click('#dateSeg [data-datekind="custom"]')
    page.eval_on_selector(
        "#fDate",
        "(el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); }",
        date_ymd,
    )


def check_telemetry_integrity(evs, forbidden):
    names = {"senior_invite_create", "senior_invite_connect", "senior_schedule_add", "senior_ack"}
    allowed = {"result", "day_bucket", "is_demo"}
    raw = json.dumps(evs, ensure_ascii=False)
    ok(len(evs) > 0, "계측 버퍼에 기록이 있음")
    for e in evs:
        ok(set(e.keys()) == {"event", "params", "at"}, f"계측 항목 스키마 {e.get('event')}")
        ok(e["event"] in names, f"허용된 이벤트명만 기록: {e['event']}")
        ok(set(e["params"].keys()) <= allowed, f"허용 파라미터만 기록({e['event']}): {list(e['params'].keys())}")
        if "day_bucket" in e["params"]:
            ok(e["params"]["day_bucket"] in {"today", "tomorrow", "later"}, "day_bucket 값 today|tomorrow|later")
        if "is_demo" in e["params"]:
            ok(isinstance(e["params"]["is_demo"], bool), "is_demo 는 불리언")
        if "result" in e["params"]:
            ok(bool(re.fullmatch(r"[a-z_]{1,32}", e["params"]["result"])), f"result 형식 {e['params']['result']}")
    for word in forbidden:
        ok(word not in raw, f"계측 버퍼에 개인정보 없음: {word!r}")


def main():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{port}"
    base = origin + "/senior-care/"
    errors = []

    def context(browser):
        return browser.new_context(
            viewport={"width": 375, "height": 800},
            is_mobile=True,
            has_touch=True,
            locale="ko-KR",
            timezone_id="Asia/Seoul",
        )

    def assert_clean(errs, reqs, tag):
        ok(not errs, f"[{tag}] 콘솔·페이지 에러 없음: {errs[:2]}")
        ext = [u for u in reqs if not u.startswith(origin) and not u.startswith("data:")]
        ok(not ext, f"[{tag}] 외부 요청 없음: {ext[:2]}")

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--disable-dev-shm-usage"])

        # ────────────────────────────────────────────────────────────
        print("\n[A] 메인 시나리오 — 연결 · 보안 차단 · 칩 · 등록 · 어르신 화면 · 확인/되돌리기 · 자녀 화면")
        ctx = context(browser)
        errs, reqs = [], []
        page = new_page(ctx, errs, reqs)
        page.goto(base, wait_until="load")
        page.wait_for_timeout(300)

        head = page.evaluate("""() => ({
          csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '',
          robots: document.querySelector('meta[name="robots"]')?.content || '',
          scripts: [...document.scripts].map(s => s.src),
          gtag: typeof window.gtag,
          hasTelemetry: typeof window.__seniorCareTelemetry,
          evNames: window.__seniorCareTelemetry?.events || [],
          allowed: window.__seniorCareTelemetry?.allowedParams || [],
        })""")
        ok("connect-src 'self'" in head["csp"], "CSP connect-src 'self' 유지")
        ok("noindex" in head["robots"] and "nofollow" in head["robots"], "robots noindex, nofollow 유지")
        ok(head["scripts"] == [base + "app.js"], "외부 스크립트·GA 없음(app.js 하나만)")
        ok(head["gtag"] == "undefined", "gtag 미적재")
        ok(head["hasTelemetry"] == "object", "window.__seniorCareTelemetry 헬퍼 존재")
        ok(head["evNames"] == ["senior_invite_create", "senior_invite_connect", "senior_schedule_add", "senior_ack"],
           "계측 이벤트 4종 정의")
        ok(head["allowed"] == ["result", "day_bucket", "is_demo"], "계측 허용 파라미터 3종 정의")

        code = read_invite_code(page)
        timer_txt = page.locator("#timer").inner_text()
        ok(re.fullmatch(r"\d{2}:\d{2}", timer_txt) is not None, f"10분 타이머 표시: {timer_txt}")
        ok(page.locator("#codeHint").inner_text().strip() == "영문·숫자 8자리 (대소문자 구분 없음)",
           "초대 코드 아래 안내 문구 추가")
        ev0 = last_event(page, "senior_invite_create")
        ok(ev0 is not None and ev0["params"].get("result") == "created" and ev0["params"].get("is_demo") is False,
           "로드 시 senior_invite_create(is_demo:false) 기록")

        # 시연용 「코드 채우기」 버튼 제거 → 초대 코드를 직접 입력해 어르신으로 시작
        ok(page.locator("#fillCodeBtn").count() == 0, "시연용 「코드 채우기」 버튼 제거")
        page.fill("#codeInput", code)
        page.click("#connectSeniorBtn")
        page.wait_for_selector("#screen-senior:not([hidden])")
        ev = last_event(page, "senior_invite_connect")
        ok(ev is not None and ev["params"] == {"result": "ok", "is_demo": False},
           "senior_invite_connect(result:ok)")

        # 일정 없음 화면
        ok(page.locator("#seniorEmpty").is_visible(), "일정 없을 때 빈 안내 표시")
        ok(page.locator("#seniorEmpty .empty-big").inner_text().strip() == "오늘은 병원 일정이 없어요. 편히 쉬세요",
           "일정 없음 안내 문구 정확")
        ok(not page.locator("#seniorNext").is_visible(), "다음 예정 일정 없으면 다음 일정 줄 숨김")

        # 실사용 상태 어르신 화면 — 데모 UI 접힘
        ok(page.locator("#demoToggleBtn").is_visible(), "어르신 화면에 작은 「연결 설정」 버튼")
        ok(not page.locator("#modeSwitch").is_visible(), "어르신 화면에서 화면 전환 버튼 접힘")
        ok(not page.locator("#reconnectBtn").is_visible(), "어르신 화면에서 초대 코드 화면 버튼 접힘")
        page.click("#demoToggleBtn")
        ok(page.locator("#modeSwitch").is_visible() and page.locator("#reconnectBtn").is_visible(),
           "「연결 설정」 열면 화면 전환·초대 코드 화면 나타남")
        ok(page.get_attribute("#demoToggleBtn", "aria-expanded") == "true", "aria-expanded=true")
        page.click("#modeChildBtn")
        page.wait_for_selector("#screen-child:not([hidden])")

        # 자녀 화면 기본
        ok(page.get_attribute("#fHospital", "placeholder") == "예: OO대학교병원 / △△내과의원",
           "병원명 placeholder 범용 예시로 변경")
        ok("진단명·복약·처방 정보는 입력하지 마세요" in page.locator(".privacy-note").inner_text(),
           "민감 의료정보 금지 안내 유지")
        ok(page.get_attribute("#fPrep", "maxlength") == "30", "준비물 입력 maxlength=30")
        ok(page.locator("#prepCount").inner_text() == "0/30", "준비물 글자 수 카운터 0/30")
        chips = page.locator("#prepQuick [data-prep-chip]")
        ok(chips.count() == 4, "빠른 선택 칩 4개")
        ok([chips.nth(i).inner_text() for i in range(4)] == ["신분증", "진료의뢰서", "아침 금식", "안경"],
           "칩 라벨: 신분증·진료의뢰서·아침 금식·안경")

        # 보안 차단 ① 민감 의료 키워드
        fill_schedule_form(page, hospital="OO대학교병원", dept="내과", prep="혈압약 복용")
        page.click("#addScheduleBtn")
        msg = page.locator("#scheduleMsg").inner_text()
        ok("진단명·복약·처방 정보는 입력할 수 없어요" in msg, "민감 의료 키워드 차단 유지")
        ok(page.locator("#scheduleCount").inner_text() == "0", "차단 시 등록 안 됨(민감 키워드)")
        ok(page.get_attribute("#fPrep", "aria-invalid") == "true", "차단 필드 aria-invalid 표시")

        # 보안 차단 ② 주민등록번호
        for label, hosp, dept, prep in [
            ("주민번호 6-7 하이픈", "OO대학교병원", "내과", "주민번호 900101-1234567"),
            ("주민번호 13자리 연속", "OO병원 9001011234567", "", ""),
            ("주민번호 공백 하이픈", "OO대학교병원", "내과", "900101 - 1234567"),
        ]:
            fill_schedule_form(page, hospital=hosp, dept=dept, prep=prep)
            page.click("#addScheduleBtn")
            msg = page.locator("#scheduleMsg").inner_text()
            ok("주민등록번호" in msg and "입력할 수 없어요" in msg, f"{label} 차단 경고")
            ok(page.locator("#scheduleCount").inner_text() == "0", f"{label} 차단 시 등록 안 됨")

        # 보안 차단 ③ 전화번호
        for label, hosp, dept, prep in [
            ("010 하이픈", "OO대학교병원", "내과", "010-1234-5678"),
            ("010 미포함 하이픈", "OO대학교병원", "내과", "01012345678"),
            ("02 지역번호", "OO대학교병원", "02-123-4567", ""),
            ("031 하이픈", "OO대학교병원 031-123-4567", "", ""),
        ]:
            fill_schedule_form(page, hospital=hosp, dept=dept, prep=prep)
            page.click("#addScheduleBtn")
            msg = page.locator("#scheduleMsg").inner_text()
            ok("전화번호" in msg and "입력할 수 없어요" in msg, f"전화번호({label}) 차단 경고")
            ok(page.locator("#scheduleCount").inner_text() == "0", f"전화번호({label}) 차단 시 등록 안 됨")

        # 준비물 30자 제한 — 키보드 입력 maxlength
        page.fill("#fHospital", "OO대학교병원")
        page.fill("#fDept", "")
        page.fill("#fPrep", "")
        page.click("#fPrep")
        page.keyboard.type("가" * 35)
        ok(len(page.input_value("#fPrep")) == 30, "준비물 키보드 입력은 30자에서 멈춤")
        ok(page.locator("#prepCount").inner_text() == "30/30", "카운터 30/30 표시")
        # 프로그램으로 30자 초과 주입 시 JS 검증 차단
        page.eval_on_selector(
            "#fPrep",
            "(el) => { el.value = '나'.repeat(32); el.dispatchEvent(new Event('input', {bubbles:true})); }",
        )
        page.click("#addScheduleBtn")
        msg = page.locator("#scheduleMsg").inner_text()
        ok("준비물은 30자까지 적을 수 있어요" in msg, "30자 초과 주입 시 JS 검증 차단")
        ok(page.locator("#scheduleCount").inner_text() == "0", "30자 초과 차단 시 등록 안 됨")
        page.fill("#fPrep", "")
        ok(page.locator("#prepCount").inner_text() == "0/30", "초기화 후 카운터 0/30")

        # 빠른 선택 칩 — 1탭 추가 · 중복 방지 · 30자 한도
        chip = lambda name: page.locator(f'#prepQuick [data-prep-chip="{name}"]')  # noqa: E731
        chip("신분증").click()
        ok(page.input_value("#fPrep") == "신분증", "칩 「신분증」 1탭 추가")
        ok(chip("신분증").get_attribute("aria-pressed") == "true", "추가된 칩 aria-pressed=true")
        ok(page.locator("#prepCount").inner_text() == "3/30", "칩 추가 후 카운터 3/30")
        chip("진료의뢰서").click()
        ok(page.input_value("#fPrep") == "신분증 · 진료의뢰서", "칩 이어 붙임( · 구분)")
        chip("신분증").click()
        ok(page.input_value("#fPrep") == "신분증 · 진료의뢰서", "이미 있는 칩 다시 눌러도 중복 없음")
        chip("아침 금식").click()
        chip("안경").click()
        ok(page.input_value("#fPrep") == "신분증 · 진료의뢰서 · 아침 금식 · 안경", "칩 4개 조합")
        ok(page.locator("#prepCount").inner_text() == "24/30", "칩 4개 카운터 24/30")
        # 30자 한도 초과 칩
        page.eval_on_selector(
            "#fPrep",
            "(el) => { el.value = '가'.repeat(28); el.dispatchEvent(new Event('input', {bubbles:true})); }",
        )
        ok(page.locator("#prepCount").inner_text() == "28/30", "28/30 상태")
        chip("안경").click()
        ok(page.input_value("#fPrep") == "가" * 28, "30자 초과하는 칩 추가는 막힘")
        ok(page.locator("#prepLimitMsg").is_visible() and "30자" in page.locator("#prepLimitMsg").inner_text(),
           "30자 한도 안내 표시")
        page.fill("#fPrep", "")
        ok(not page.locator("#prepLimitMsg").is_visible(), "입력 고치면 한도 안내 사라짐")

        # 정상 등록 ① 오늘 14:00
        fill_schedule_form(page, hospital="OO대학교병원", dept="내과", time_str="14:00", prep="")
        chip("신분증").click()
        chip("아침 금식").click()
        ok(page.input_value("#fPrep") == "신분증 · 아침 금식", "오늘 일정 준비물 칩으로 입력")
        page.click("#addScheduleBtn")
        wait_until(lambda: "일정을 등록했어요" in page.locator("#scheduleMsg").inner_text(), desc="오늘 일정 등록 메시지")
        ok(page.locator("#scheduleCount").inner_text() == "1", "일정 1건 등록")
        ev = last_event(page, "senior_schedule_add")
        ok(ev["params"] == {"result": "ok", "day_bucket": "today", "is_demo": True},
           "senior_schedule_add(result:ok, day_bucket:today, is_demo:true)")
        card_today = page.locator("#childList .child-card").filter(has_text="OO대학교병원")
        ok(card_today.locator(".child-time").inner_text() == "오후 2시", "자녀 카드 시간 12시간제 한글(오후 2시)")
        ok(card_today.locator(".child-status.is-wait").count() == 1, "미확인 상태 표시")
        ok(card_today.locator(".child-advice").inner_text().strip() == "아직 확인 전이에요. 저녁에 한 번 전화해 보세요",
           "미확인 일정 자녀 화면 안내 카피 정확")
        ok(page.input_value("#fPrep") == "" and page.locator("#prepCount").inner_text() == "0/30",
           "등록 후 준비물 입력·카운터 초기화")

        # 정상 등록 ② 내일 09:30
        page.click('#dateSeg [data-datekind="tomorrow"]')
        fill_schedule_form(page, hospital="행복한내과의원", dept="정형외과", time_str="09:30", prep="신분증")
        page.click("#addScheduleBtn")
        wait_until(lambda: page.locator("#scheduleCount").inner_text() == "2", desc="내일 일정 등록")
        ev = last_event(page, "senior_schedule_add")
        ok(ev["params"]["day_bucket"] == "tomorrow", "내일 일정 day_bucket:tomorrow")
        card_tmrw = page.locator("#childList .child-card").filter(has_text="행복한내과의원")
        ok(card_tmrw.locator(".child-time").inner_text() == "오전 9시 30분", "자녀 카드 시간 오전 9시 30분")

        # 정상 등록 ③ 예정(+5일) 10:00
        future = today_kst() + datetime.timedelta(days=5)
        set_custom_date(page, ymd(future))
        fill_schedule_form(page, hospital="미래병원", dept="", time_str="10:00", prep="")
        page.click("#addScheduleBtn")
        wait_until(lambda: page.locator("#scheduleCount").inner_text() == "3", desc="예정 일정 등록")
        ev = last_event(page, "senior_schedule_add")
        ok(ev["params"]["day_bucket"] == "later", "예정 일정 day_bucket:later")

        # 자녀 화면 → 어르신 화면
        page.click("#modeSeniorBtn")
        page.wait_for_selector("#screen-senior:not([hidden])")
        cards = page.locator("#seniorList .senior-card")
        ok(cards.count() == 2, "어르신 화면에는 오늘·내일 2건만 표시")
        s_today = cards.filter(has_text="OO대학교병원")
        s_tmrw = cards.filter(has_text="행복한내과의원")
        ok(s_today.locator(".senior-action").inner_text().strip() == "오늘 오후 2시, OO대학교병원 가시는 날이에요",
           "어르신 카드 첫 줄 행동 문장(오늘)")
        ok(s_tmrw.locator(".senior-action").inner_text().strip() == "내일 오전 9시 30분, 행복한내과의원 가시는 날이에요",
           "어르신 카드 첫 줄 행동 문장(내일)")
        ok(s_today.locator(".senior-prep").inner_text().strip() == "챙길 것: 신분증 · 아침 금식",
           "준비물 고정 접두어 「챙길 것:」")
        ok("내과" in s_today.locator(".senior-dept").inner_text(), "진료과 표시")
        senior_txt = page.locator("#screen-senior").inner_text()
        ok("14:00" not in senior_txt and "09:30" not in senior_txt, "어르신 화면에 24시간제 표기 없음")
        ok(page.locator("#demoToggleBtn").is_visible() and not page.locator("#modeSwitch").is_visible(),
           "어르신 화면 전환 후 데모 UI 다시 접힘")
        ok(page.locator("#seniorList .senior-card").first.locator(".senior-action").count() == 1,
           "카드 첫 요소가 행동 문장")

        # 「확인했어요」 → 전달 완료 + 5초 되돌리기
        s_today.locator("[data-ack]").click()
        wait_until(lambda: s_today.locator(".ack-done").count() == 1, desc="확인 완료 상태")
        ok(s_today.locator(".ack-done").inner_text().strip().replace("✓", "").strip() == "자녀에게 전달 완료",
           "확인 후 「자녀에게 전달 완료」 크게 표시")
        ok(s_today.locator(".undo-btn").is_visible() and s_today.locator(".undo-btn").inner_text().strip() == "방금 누름 되돌리기",
           "클릭 직후 「방금 누름 되돌리기」 버튼 표시")
        ev = last_event(page, "senior_ack")
        ok(ev["params"] == {"result": "acked", "day_bucket": "today", "is_demo": True},
           "senior_ack(result:acked, day_bucket:today, is_demo:true)")
        ok(shared_state(page)["schedules"][0].get("ackedAt") or any(s.get("ackedAt") for s in shared_state(page)["schedules"]),
           "ackedAt 저장됨")
        # 되돌리기
        s_today.locator(".undo-btn").click()
        wait_until(lambda: s_today.locator("[data-ack]").count() == 1, desc="되돌리기 후 미확인 복귀")
        ok(s_today.locator(".ack-done").count() == 0, "되돌리면 전달 완료 표시 사라짐")
        ok(not any(s.get("ackedAt") for s in shared_state(page)["schedules"]), "되돌리면 ackedAt null 복귀")
        ev = last_event(page, "senior_ack")
        ok(ev["params"] == {"result": "undone", "day_bucket": "today", "is_demo": True},
           "senior_ack(result:undone) 기록")
        # 다시 확인 → 5초 뒤 되돌리기 버튼 사라짐
        s_today.locator("[data-ack]").click()
        wait_until(lambda: s_today.locator(".undo-btn").count() == 1, desc="다시 확인")
        t0 = time.time()
        wait_until(lambda: s_today.locator(".undo-btn").count() == 0, timeout=7000, desc="5초 뒤 되돌리기 버튼 제거")
        elapsed = time.time() - t0
        ok(4.3 <= elapsed <= 6.4, f"되돌리기 버튼이 약 5초 뒤 사라짐({elapsed:.1f}s)")
        ok(s_today.locator(".ack-done").inner_text().strip().replace("✓", "").strip() == "자녀에게 전달 완료",
           "되돌리기 사라진 뒤에도 전달 완료 유지")

        # 자녀 화면 확인 시각 · 미확인 안내
        page.click("#demoToggleBtn")
        page.click("#modeChildBtn")
        page.wait_for_selector("#screen-child:not([hidden])")
        c_today = page.locator("#childList .child-card").filter(has_text="OO대학교병원")
        c_tmrw = page.locator("#childList .child-card").filter(has_text="행복한내과의원")
        st = c_today.locator(".status-time").inner_text().strip()
        ok(re.fullmatch(r"오늘 (오전|오후) \d{1,2}:\d{2} 확인", st) is not None, f"자녀 화면 확인 시각 '오늘 오후 2:13 확인' 형식: {st!r}")
        now = datetime.datetime.now(KST)
        ampm = "오전" if now.hour < 12 else "오후"
        h12 = now.hour % 12 or 12
        ok(st.startswith(f"오늘 {ampm} {h12}:"), "확인 시각이 현재 시각(오늘·오전/오후)과 맞음")
        ok(c_today.locator(".child-advice").count() == 0, "확인된 일정에는 미확인 안내 없음")
        ok(c_tmrw.locator(".child-advice").inner_text().strip() == "아직 확인 전이에요. 저녁에 한 번 전화해 보세요",
           "미확인 일정에는 전화 안내 카피 유지")

        # 0.5.5-rc5: 지도 길찾기 링크 — 데모 모드에서도 병원명으로 카카오맵·네이버지도 열기
        k_link = c_today.locator(".child-map-link.is-kakao")
        n_link = c_today.locator(".child-map-link.is-naver")
        q_today = quote("OO대학교병원", safe="-_.!~*'()")
        q_tmrw = quote("행복한내과의원", safe="-_.!~*'()")
        ok(k_link.count() == 1 and n_link.count() == 1, "자녀 카드 카카오맵·네이버지도 링크 표시(데모)")
        ok(k_link.get_attribute("href") == "https://map.kakao.com/link/search/" + q_today,
           f"카카오맵 https 링크 + 병원명 인코딩: {k_link.get_attribute('href')}")
        ok(n_link.get_attribute("href") == "https://map.naver.com/p/search/" + q_today,
           f"네이버지도 https 링크 + 병원명 인코딩: {n_link.get_attribute('href')}")
        ok(k_link.get_attribute("target") == "_blank" and n_link.get_attribute("target") == "_blank", "지도 링크 새 창 열기")
        ok((k_link.get_attribute("rel") or "") == "noopener noreferrer"
           and (n_link.get_attribute("rel") or "") == "noopener noreferrer", "지도 링크 rel=noopener noreferrer")
        ok("새 창" in (k_link.get_attribute("aria-label") or "") and "OO대학교병원" in (k_link.get_attribute("aria-label") or ""),
           "지도 링크 접근성 이름에 병원명·새 창 안내")
        kbox = k_link.bounding_box()
        nbox = n_link.bounding_box()
        ok(kbox and kbox["height"] >= 44 and nbox and nbox["height"] >= 44,
           f"지도 링크 터치 타깃 44px 이상({kbox['height'] if kbox else None}/{nbox['height'] if nbox else None}px)")
        ok(c_tmrw.locator(".child-map-link.is-kakao").get_attribute("href")
           == "https://map.kakao.com/link/search/" + q_tmrw, "일정마다 그 병원명으로 링크 생성")
        ok(c_today.evaluate("el => el.querySelector('.child-map').getAttribute('role') === 'group'"),
           "지도 링크 묶음 role=group")

        # 0.5.5-rc5: 데모 일정에 departedAt 이 있으면 「가는 중 · HH:MM」 우선 표시 + 확인 시각 보조 줄
        now_dep = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        page.evaluate("""(iso) => {
          const s = JSON.parse(localStorage.getItem('seniorCareProto.v1'));
          s.schedules.forEach(x => { if (x.hospital === 'OO대학교병원') x.departedAt = iso; });
          const raw = JSON.stringify(s);
          localStorage.setItem('seniorCareProto.v1', raw);
          window.dispatchEvent(new StorageEvent('storage', { key: 'seniorCareProto.v1', newValue: raw }));
        }""", now_dep)
        wait_until(lambda: c_today.locator(".child-status.is-departed").count() == 1, desc="데모 「가는 중」 배지")
        ok(c_today.locator(".status-text").inner_text().strip() == "가는 중", "departedAt 있으면 「가는 중」 배지 우선")
        dep_time = c_today.locator(".status-time").inner_text().strip()
        ok(re.fullmatch(r"· 오늘 (오전|오후) \d{1,2}:\d{2}", dep_time) is not None, f"「가는 중」 시각 표기: {dep_time!r}")
        ok(c_today.locator(".child-status.is-acked").count() == 0, "「가는 중」이 「확인 완료」보다 우선(데모)")
        sub = c_today.locator(".child-status-sub").inner_text().strip()
        ok(re.fullmatch(r"확인 완료 · 오늘 (오전|오후) \d{1,2}:\d{2} 확인", sub) is not None,
           f"확인 시각 보조 줄 유지: {sub!r}")
        ok(c_today.locator(".child-advice.is-departed").count() == 1
           and "가시는 중" in c_today.locator(".child-advice").inner_text(), "「가는 중」 안내 문구(데모)")
        ok(c_tmrw.locator(".child-status.is-acked").count() == 0 and c_tmrw.locator(".child-status.is-departed").count() == 0,
           "departedAt 없는 다른 일정은 그대로 미확인 상태")
        # 원래 상태(확인 완료만)로 되돌려 다음 단계에 영향 없게 한다
        page.evaluate("""() => {
          const s = JSON.parse(localStorage.getItem('seniorCareProto.v1'));
          s.schedules.forEach(x => { delete x.departedAt; });
          const raw = JSON.stringify(s);
          localStorage.setItem('seniorCareProto.v1', raw);
          window.dispatchEvent(new StorageEvent('storage', { key: 'seniorCareProto.v1', newValue: raw }));
        }""")
        wait_until(lambda: c_today.locator(".child-status.is-acked").count() == 1, desc="데모 확인 완료 배지 복귀")
        ok(c_today.locator(".child-status-sub").count() == 0, "가는 중 해제 시 보조 줄 제거")

        # 자녀 화면에서 어르신 화면으로 → 초대 코드 이탈 확인 단계
        page.click("#modeSeniorBtn")
        page.wait_for_selector("#screen-senior:not([hidden])")
        page.click("#demoToggleBtn")
        page.click("#reconnectBtn")
        ok(page.locator("#reconnectConfirm").is_visible(), "어르신 화면에서 초대 코드 화면 클릭 시 확인 단계 표시")
        ok("초대 코드 화면으로 나갈까요?" in page.locator("#reconnectConfirmText").inner_text(),
           "이탈 확인 문구 표시")
        ok(page.locator("#screen-senior").is_visible(), "확인 전에는 화면을 벗어나지 않음")
        page.click("#reconnectCancelBtn")
        ok(not page.locator("#reconnectConfirm").is_visible() and page.locator("#screen-senior").is_visible(),
           "취소 시 어르신 화면 유지")
        page.click("#reconnectBtn")
        page.click("#reconnectYesBtn")
        page.wait_for_selector("#screen-connect:not([hidden])")
        ok(not page.locator("#demoToggleBtn").is_visible(), "나가기 확인 시 연결 화면으로 복귀")

        check_telemetry_integrity(telemetry(page), [
            "OO대학교병원", "행복한내과의원", "미래병원", "내과", "정형외과", "신분증", "아침 금식",
            "900101", "1234567", "010-1234-5678", "01012345678", "02-123-4567", "031-123-4567",
        ])
        assert_clean(errs, reqs, "A")
        ctx.close()

        # ────────────────────────────────────────────────────────────
        print("\n[B] 직접 입력(비데모) · is_demo:false · 5회 오입력 잠금")
        ctx = context(browser)
        errs, reqs = [], []
        page = new_page(ctx, errs, reqs)
        page.goto(base, wait_until="load")
        page.wait_for_timeout(300)
        code_b = read_invite_code(page)
        ok(last_event(page, "senior_invite_create")["params"] == {"result": "created", "is_demo": False},
           "초기 invite_create is_demo:false")
        # 소문자로 입력해도 대소문자 구분 없이 연결
        page.fill("#codeInput", code_b.lower())
        ok(page.input_value("#codeInput") == code_b, "소문자 입력이 대문자로 정규화(대소문자 구분 없음)")
        page.click("#connectChildBtn")
        page.wait_for_selector("#screen-child:not([hidden])")
        ev = last_event(page, "senior_invite_connect")
        ok(ev["params"] == {"result": "ok", "is_demo": False}, "직접 입력 연결은 is_demo:false")
        fill_schedule_form(page, hospital="직접병원", dept="가정의학과", time_str="16:05", prep="신분증")
        page.click("#addScheduleBtn")
        wait_until(lambda: page.locator("#scheduleCount").inner_text() == "1", desc="직접 등록")
        ev = last_event(page, "senior_schedule_add")
        ok(ev["params"] == {"result": "ok", "day_bucket": "today", "is_demo": False},
           "직접 입력 등록은 is_demo:false")
        ok(page.locator("#childList .child-card .child-time").inner_text() == "오후 4시 5분", "시간 표기 오후 4시 5분")
        # 자녀 화면의 초대 코드 화면 버튼은 기존처럼 한 번에 나감
        ok(page.locator("#reconnectBtn").is_visible() and not page.locator("#demoToggleBtn").is_visible(),
           "자녀 화면은 기존 데모 UI 그대로")
        page.click("#reconnectBtn")
        page.wait_for_selector("#screen-connect:not([hidden])")
        ok(True, "자녀 화면에서 초대 코드 화면 한 번에 복귀")
        # 5회 오입력 잠금
        for i in range(5):
            page.fill("#codeInput", "ZZZZ9999")
            page.click("#connectChildBtn")
            page.wait_for_timeout(80)
        ok(page.locator("#attemptsLeft").inner_text().strip() == "입력 잠금 중", "5회 오입력 후 잠금 표시")
        ok("5회 잘못 입력했어요" in page.locator("#connectMsg").inner_text(), "잠금 경고 메시지")
        ok(page.locator("#codeInput").is_disabled() and page.locator("#connectSeniorBtn").is_disabled(),
           "잠금 중 입력·시작 버튼 비활성화")
        mism = [e for e in telemetry(page) if e["event"] == "senior_invite_connect" and e["params"].get("result") == "mismatch"]
        ok(len(mism) == 5 and all(e["params"].get("is_demo") is False for e in mism), "오입력 5회 mismatch 기록")
        assert_clean(errs, reqs, "B")
        ctx.close()

        # ────────────────────────────────────────────────────────────
        print("\n[C] 일정 없는 날 — 안내 문구 + 다음 예정 일정 1줄")
        ctx = context(browser)
        errs, reqs = [], []
        page = new_page(ctx, errs, reqs)
        page.goto(base, wait_until="load")
        page.wait_for_timeout(200)
        page.fill("#codeInput", read_invite_code(page))
        page.click("#connectChildBtn")
        page.wait_for_selector("#screen-child:not([hidden])")
        future_c = today_kst() + datetime.timedelta(days=6)
        set_custom_date(page, ymd(future_c))
        fill_schedule_form(page, hospital="미래병원", dept="", time_str="10:00", prep="")
        page.click("#addScheduleBtn")
        wait_until(lambda: page.locator("#scheduleCount").inner_text() == "1", desc="예정 일정 등록")
        page.click("#modeSeniorBtn")
        page.wait_for_selector("#screen-senior:not([hidden])")
        ok(page.locator("#seniorEmpty").is_visible(), "오늘·내일 일정 없으면 빈 안내 표시")
        ok(page.locator("#seniorEmpty .empty-big").inner_text().strip() == "오늘은 병원 일정이 없어요. 편히 쉬세요",
           "안내 문구 「오늘은 병원 일정이 없어요. 편히 쉬세요」")
        nxt = page.locator("#seniorNext")
        ok(nxt.is_visible(), "다음 예정 일정 1줄 표시")
        d = future_c
        wd = ["월", "화", "수", "목", "금", "토", "일"][d.weekday()]
        expect_next = f"다음 예정 일정은 {d.month}월 {d.day}일 {wd}요일 오전 10시, 미래병원이에요."
        ok(nxt.inner_text().strip() == expect_next, f"다음 예정 일정 한 줄 정확: {nxt.inner_text().strip()!r}")
        ok(not page.locator("#seniorList").is_visible(), "카드 목록은 숨김")
        assert_clean(errs, reqs, "C")
        ctx.close()

        # ────────────────────────────────────────────────────────────
        print("\n[D] 두 탭 실시간 동기화 (어르신 탭 ↔ 자녀 탭)")
        ctx = context(browser)
        errs, reqs = [], []
        p1 = new_page(ctx, errs, reqs)
        p2 = new_page(ctx, errs, reqs)
        p1.goto(base, wait_until="load")
        p1.wait_for_timeout(200)
        code_d = read_invite_code(p1)
        p1.fill("#codeInput", code_d)
        p1.click("#connectSeniorBtn")
        p1.wait_for_selector("#screen-senior:not([hidden])")
        p2.goto(base, wait_until="load")
        p2.wait_for_timeout(200)
        ok(p2.locator("#inviteCode").inner_text().strip() == code_d[:4] + " " + code_d[4:], "두 번째 탭도 같은 초대 코드 공유")
        p2.fill("#codeInput", code_d)
        p2.click("#connectChildBtn")
        p2.wait_for_selector("#screen-child:not([hidden])")
        fill_schedule_form(p2, hospital="두탭병원", dept="", time_str="11:00", prep="신분증")
        p2.click("#addScheduleBtn")
        wait_until(lambda: p2.locator("#scheduleCount").inner_text() == "1", desc="자녀 탭 등록")
        wait_until(lambda: p1.locator("#seniorList .senior-card").count() == 1, desc="어르신 탭 실시간 반영")
        ok(p1.locator(".senior-action").inner_text().strip() == "오늘 오전 11시, 두탭병원 가시는 날이에요",
           "어르신 탭에 새 일정 카드 즉시 표시")
        p1.locator(".senior-card [data-ack]").click()
        wait_until(lambda: p2.locator("#childList .child-status.is-acked").count() == 1, desc="자녀 탭 확인 반영")
        ok(re.fullmatch(r"오늘 (오전|오후) \d{1,2}:\d{2} 확인", p2.locator(".status-time").inner_text().strip()) is not None,
           "자녀 탭에 확인 시각 실시간 표시")
        ok(p2.locator(".child-advice").count() == 0, "확인되면 미확인 안내 사라짐")
        assert_clean(errs, reqs, "D")
        ctx.close()

        # ────────────────────────────────────────────────────────────
        print("\n[E] 10분 만료 — 만료 연결 차단 · 새 코드 발급")
        ctx = context(browser)
        errs, reqs = [], []
        page = new_page(ctx, errs, reqs)
        page.goto(base, wait_until="load")
        page.wait_for_timeout(200)
        code_e = read_invite_code(page)
        n_create = len([e for e in telemetry(page) if e["event"] == "senior_invite_create"])
        # 저장소 초대 코드를 만료 상태로 바꾸고 storage 이벤트로 반영
        page.evaluate("""() => {
          const s = JSON.parse(localStorage.getItem('seniorCareProto.v1'));
          s.invite.expiresAt = Date.now() - 1000;
          const raw = JSON.stringify(s);
          localStorage.setItem('seniorCareProto.v1', raw);
          window.dispatchEvent(new StorageEvent('storage', { key: 'seniorCareProto.v1', newValue: raw }));
        }""")
        wait_until(lambda: "만료" in page.locator("#codeStatus").inner_text(), desc="만료 표시")
        ok("코드가 만료됐어요" in page.locator("#codeStatus").inner_text(), "만료 코드 상태 문구")
        ok(page.locator("#fillCodeBtn").count() == 0, "시연용 코드 채우기 버튼 제거(만료 상태)")
        page.fill("#codeInput", code_e)
        page.click("#connectSeniorBtn")
        ok("초대 코드가 만료됐어요" in page.locator("#connectMsg").inner_text(), "만료 코드 연결 차단")
        ok(last_event(page, "senior_invite_connect")["params"] == {"result": "expired", "is_demo": False},
           "senior_invite_connect(result:expired)")
        page.click("#newCodeBtn")
        page.wait_for_timeout(150)
        code_e2 = read_invite_code(page)
        ok(code_e2 != code_e, "새 코드 받기로 코드 재발급")
        n_create2 = len([e for e in telemetry(page) if e["event"] == "senior_invite_create"])
        ok(n_create2 == n_create + 1, "senior_invite_create 재발급 기록")
        ok("10분 안에 입력해야 해요" in page.locator("#codeStatus").inner_text(), "새 코드 10분 타이머 재시작")
        assert_clean(errs, reqs, "E")
        ctx.close()

        browser.close()
    httpd.shutdown()
    print(f"\nE2E 결과: 통과 ({PASSED}개 확인)")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except AssertionError as e:
        print("\nE2E 실패:", e)
        sys.exit(1)
