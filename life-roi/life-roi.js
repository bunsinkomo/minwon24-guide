/* bykosh.com — 라이프 ROI 계산기 (/life-roi/)
   외부 API 없이 브라우저에서만 계산합니다. CSP가 엄격한 페이지에서도 돌도록 인라인 스크립트를 두지 않았습니다. */
(function () {
  'use strict';

  var WEEKS = 4.345;                 // 365 ÷ 7 ÷ 12 — 한 달 평균 주 수
  var RATE = { none: 0, tax33: 0.033, ins4: 0.097174 };
  var RATE_NAME = { none: '공제 없음', tax33: '3.3% 원천징수', ins4: '4대보험 9.7174% (2026년 근로자 부담)' };
  var state = { mode: 'hour', deduct: 'tax33', realWage: null };

  function el(id) { return document.getElementById(id); }
  function num(id) {
    var e = el(id);
    if (!e) return 0;
    var v = parseFloat(String(e.value).replace(/[,\s]/g, ''));
    return isFinite(v) ? v : 0;
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function won(v) { return Math.round(v || 0).toLocaleString('ko-KR') + '원'; }
  function hhmm(minutes) {
    var m = Math.max(0, Math.round(minutes));
    var h = Math.floor(m / 60), mm = m % 60;
    if (h === 0) return mm + '분';
    return mm === 0 ? h + '시간' : h + '시간 ' + mm + '분';
  }
  function txt(id, t) { var e = el(id); if (e) e.textContent = t; }
  function html(id, t) { var e = el(id); if (e) e.innerHTML = t; }

  /* GA4 — 입력값은 보내지 않고 계산기 이름만 남깁니다(2026-12-28). 입력 즉시 자동 계산 → 첫 입력·선택 뒤 첫 결과에 calc_start · calc_complete 각 1회 */
  var tracked = false, completed = false;
  function track(name, params) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params || {}); } catch (e) {}
  }
  function markStart() {
    if (tracked) return;
    tracked = true;
    track('calc_start', { form: 'life_roi_calculator' });
  }
  function finishOnce() {
    if (!tracked || completed) return;
    completed = true;
    track('calc_complete', { form: 'life_roi_calculator' });
  }
  document.addEventListener('input', markStart, true);
  document.addEventListener('change', markStart, true);
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!b) return;
    if (b.classList && b.classList.contains('tab')) return;      // 탭 전환은 계산 시작이 아님
    if (b.hasAttribute('data-result-copy')) return;
    markStart();
  }, true);

  /* ── 탭 ───────────────────────────────────────────── */
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));

  function showTab(name) {
    tabs.forEach(function (b) {
      var on = b.getAttribute('data-tab') === name;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.setAttribute('tabindex', on ? '0' : '-1');
    });
    ['wage', 'home', 'swap'].forEach(function (k) {
      var p = el('panel-' + k);
      if (!p) return;
      if (k === name) { p.removeAttribute('hidden'); } else { p.setAttribute('hidden', ''); }
    });
    var r = el('results');
    if (r) r.setAttribute('data-tab', name);
  }

  tabs.forEach(function (b, i) {
    b.addEventListener('click', function () {
      showTab(b.getAttribute('data-tab'));
      if (history && history.replaceState) history.replaceState(null, '', '#' + b.getAttribute('data-tab'));
    });
    b.addEventListener('keydown', function (e) {
      var k = e.key, next = null;
      if (k === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
      if (k === 'ArrowLeft') next = tabs[(i + tabs.length - 1) % tabs.length];
      if (k === 'Home') next = tabs[0];
      if (k === 'End') next = tabs[tabs.length - 1];
      if (!next) return;
      e.preventDefault();
      next.focus();
      showTab(next.getAttribute('data-tab'));
    });
  });

  /* ── 계산기 1 · 실질 시급 역산기 ─────────────────── */
  function calcWage() {
    var dayHours = clamp(num('wDayHours'), 0, 24);
    var days = clamp(num('wDays'), 0, 7);
    var hourly = state.mode === 'day'
      ? (dayHours > 0 ? num('wDaily') / dayHours : 0)
      : num('wHourly');
    var weekHours = dayHours * days;
    var night = clamp(num('wNight'), 0, weekHours);
    var commute = clamp(num('wCommute'), 0, 600);
    var transport = Math.max(0, num('wTransport'));
    var meal = Math.max(0, num('wMeal'));

    var base = hourly * weekHours;
    var nightPay = hourly * 0.5 * night;
    var holidayHours = weekHours >= 15 ? Math.min(weekHours, 40) / 40 * 8 : 0;
    var holidayPay = hourly * holidayHours;
    var weekGross = base + nightPay + holidayPay;
    var monthGross = weekGross * WEEKS;
    var rate = RATE[state.deduct];
    var deduct = monthGross * rate;
    var monthNet = monthGross - deduct;
    var monthDays = days * WEEKS;
    var monthSpend = (transport + meal) * monthDays;
    var left = monthNet - monthSpend;
    var commuteHours = commute / 60 * monthDays;
    var totalHours = (weekHours + commute / 60 * days) * WEEKS;
    var real = totalHours > 0 ? left / totalHours : 0;
    var noCommute = weekHours > 0 ? left / (weekHours * WEEKS) : 0;
    var opportunity = commuteHours * hourly;

    return {
      hourly: hourly, weekHours: weekHours, night: night, days: days,
      holidayHours: holidayHours, holidayPay: holidayPay, nightPay: nightPay,
      weekGross: weekGross, monthGross: monthGross, deduct: deduct, monthNet: monthNet,
      monthSpend: monthSpend, left: left, commuteHours: commuteHours,
      totalHours: totalHours, real: real, noCommute: noCommute, opportunity: opportunity
    };
  }

  function renderWage() {
    finishOnce();
    var r = calcWage();
    state.realWage = r.real;

    txt('wReal', Math.round(r.real).toLocaleString('ko-KR'));
    var diff = r.hourly - r.real;
    var pct = r.hourly > 0 ? diff / r.hourly * 100 : 0;
    html('wRealSub', '명목 시급 <b class="num">' + won(r.hourly) + '</b>보다 <b class="num">'
      + won(Math.abs(diff)) + '</b> ' + (diff >= 0 ? '적습니다' : '많습니다')
      + ' · <span class="num">' + Math.abs(pct).toFixed(1) + '%</span> 차이');

    var bar = el('wBar');
    if (bar) {
      var w = r.hourly > 0 ? clamp(r.real / r.hourly * 100, 0, 100) : 0;
      bar.style.width = w.toFixed(1) + '%';
    }
    txt('wBarLabel', '명목 100% 중 실질 ' + Math.round(r.hourly > 0 ? r.real / r.hourly * 100 : 0) + '%');

    txt('wGross', won(r.monthGross));
    txt('wDeduct', '−' + won(r.deduct));
    txt('wDeductName', RATE_NAME[state.deduct]);
    txt('wNet', won(r.monthNet));
    txt('wSpend', '−' + won(r.monthSpend));
    txt('wSpend2', '−' + won(r.monthSpend));
    txt('wLeft', won(r.left));
    txt('wLeft2', won(r.left));
    txt('wHours', r.totalHours.toFixed(1) + '시간');
    txt('wWeekHours', r.weekHours.toFixed(1) + '시간');
    txt('wHolidayHours', r.holidayHours.toFixed(1) + '시간');
    txt('wHoliday', won(r.holidayPay));
    txt('wNightPay', won(r.nightPay));
    txt('wCommuteHours', r.commuteHours.toFixed(1) + '시간');
    txt('wCommuteCost', won(r.opportunity));
    txt('wNoCommute', won(r.noCommute));

    var hint = el('wHint');
    if (hint) {
      var msgs = [];
      if (r.weekHours > 0 && r.weekHours < 15) {
        msgs.push('주 ' + r.weekHours.toFixed(1) + '시간은 주 15시간 미만이라 주휴수당이 붙지 않습니다.');
      } else if (r.weekHours >= 15) {
        msgs.push('주 ' + r.weekHours.toFixed(1) + '시간 · 주휴 인정 ' + r.holidayHours.toFixed(1) + '시간이 반영됐습니다.');
      }
      if (r.left < 0) msgs.push('지출이 세후 수입보다 큽니다. 입력값을 확인해 보세요.');
      hint.textContent = msgs.join(' ');
    }
  }

  /* ── 계산기 2 · 자취·원룸 정산기 ─────────────────── */
  function calcHome() {
    var rent = Math.max(0, num('hRent'));
    var maint = Math.max(0, num('hMaint'));
    var elec = Math.max(0, num('hElec'));
    var gas = Math.max(0, num('hGas'));
    var water = Math.max(0, num('hWater'));
    var net = Math.max(0, num('hNet'));
    var people = clamp(Math.round(num('hPeople')) || 1, 1, 20);
    var share = clamp(num('hShare'), 0, 100);
    var stay = clamp(num('hStay'), 1, 31);
    var income = Math.max(0, num('hIncome'));

    var total = rent + maint + elec + gas + water + net;
    var fixed = rent + maint + net;
    var variable = elec + gas + water;
    var my = total * share / 100;
    var perDay = my / stay;
    var fixedPct = total > 0 ? fixed / total * 100 : 0;
    var burden = income > 0 ? my / income * 100 : null;

    return {
      total: total, fixed: fixed, variable: variable, my: my, perDay: perDay,
      perPerson: total / people, fixedPct: fixedPct, varPct: 100 - fixedPct,
      stay: stay, share: share, people: people, burden: burden, income: income
    };
  }

  function renderHome() {
    finishOnce();
    var r = calcHome();
    txt('hPerDayBig', Math.round(r.perDay).toLocaleString('ko-KR'));
    html('hPerDaySub', '월 <b class="num">' + won(r.my) + '</b> · 연 <b class="num">' + won(r.my * 12)
      + '</b> · 체류 ' + r.stay + '일 · 내 부담 '
      + (Math.round(r.share) === 100 ? '100%' : Math.round(r.share) + '%'));
    txt('hMy', won(r.my));
    txt('hTotal', won(r.total));
    txt('hPerPerson', won(r.perPerson));
    txt('hPerPersonLabel', '1인당 (' + r.people + '명)');
    txt('hFixedBig', r.fixedPct.toFixed(1) + '%');
    txt('hFixed', won(r.fixed) + ' · ' + r.fixedPct.toFixed(0) + '%');
    txt('hVar', won(r.variable) + ' · ' + r.varPct.toFixed(0) + '%');
    var bf = el('hBarFixed'), bv = el('hBarVar');
    if (bf) bf.style.width = r.fixedPct.toFixed(1) + '%';
    if (bv) bv.style.width = r.varPct.toFixed(1) + '%';

    var el2 = el('hBurden'), note = el('hBurdenNote');
    if (el2 && note) {
      if (r.burden === null) {
        el2.textContent = '—';
        note.textContent = '월 소득(세후)을 넣으면 주거비 부담률이 나옵니다. 흔히 말하는 30% 선과 비교해 보세요.';
        el2.className = 'v';
      } else {
        el2.textContent = r.burden.toFixed(1) + '%';
        var cls = r.burden <= 30 ? 'good' : (r.burden <= 40 ? 'warn' : 'bad');
        el2.className = 'v ' + cls;
        note.textContent = r.burden <= 30
          ? '세후 소득의 30% 이하입니다. 흔히 권하는 선 안에 있습니다.'
          : (r.burden <= 40
            ? '30%를 넘었습니다. 고정비를 먼저 손대면 하루 비용이 가장 크게 줄어듭니다.'
            : '40%를 넘었습니다. 월세·관리비 같은 고정비를 낮추는 쪽이 사용량을 아끼는 것보다 효과가 큽니다.');
      }
    }
  }

  /* ── 계산기 3 · 시간 vs 돈 손익 비교기 ────────────── */
  function calcSwap() {
    var wage = Math.max(0, num('sWage'));
    var directMin = clamp(num('sDirectMin'), 0, 1440);
    var directExtra = Math.max(0, num('sDirectExtra'));
    var outCost = Math.max(0, num('sOutCost'));
    var outMin = clamp(num('sOutMin'), 0, 1440);

    var directTotal = directMin / 60 * wage + directExtra;
    var outTotal = outCost + outMin / 60 * wage;
    var saved = directTotal - outTotal;           // +면 맡기는 쪽이 이득
    var timeSaved = directMin - outMin;           // +면 맡기면 시간이 줄어듦
    var gap = outCost - directExtra;
    var breakEven = (directMin - outMin) > 0 ? gap / ((directMin - outMin) / 60) : null;

    return {
      wage: wage, directMin: directMin, outMin: outMin, directTotal: directTotal,
      outTotal: outTotal, saved: saved, timeSaved: timeSaved, breakEven: breakEven
    };
  }

  function renderSwap() {
    finishOnce();
    var r = calcSwap();
    var v = el('sVerdict'), sub = el('sVerdictSub');
    if (v && sub) {
      if (r.directTotal === 0 && r.outTotal === 0) {
        v.textContent = '입력 대기';
        v.className = 'verdict';
        sub.textContent = '두 방법의 시간과 비용을 넣으면 어느 쪽이 얼마나 이득인지 계산합니다.';
      } else if (Math.abs(r.saved) < 1) {
        v.textContent = '차이 없음';
        v.className = 'verdict';
        sub.textContent = '두 방법의 총비용이 사실상 같습니다. 시간이 덜 드는 쪽을 고르세요.';
      } else if (r.saved > 0) {
        v.textContent = '맡기는 쪽이 ' + won(r.saved) + ' 이득';
        v.className = 'verdict win';
        sub.textContent = '직접 처리 ' + won(r.directTotal) + ' vs 맡기기 ' + won(r.outTotal)
          + ' · 시간은 ' + hhmm(Math.max(0, r.timeSaved)) + (r.timeSaved < 0 ? ' 더 듭니다' : ' 줄어듭니다');
      } else {
        v.textContent = '직접 하는 쪽이 ' + won(-r.saved) + ' 이득';
        v.className = 'verdict win';
        sub.textContent = '직접 처리 ' + won(r.directTotal) + ' vs 맡기기 ' + won(r.outTotal)
          + ' · 시간은 ' + hhmm(Math.max(0, -r.timeSaved)) + (r.timeSaved > 0 ? ' 더 듭니다' : ' 줄어듭니다');
      }
    }
    txt('sDirect', won(r.directTotal));
    txt('sOut', won(r.outTotal));
    txt('sSaved', (r.saved >= 0 ? '맡기기 ' : '직접 ') + won(Math.abs(r.saved)));
    txt('sTimeSaved', (r.timeSaved >= 0 ? '' : '+') + hhmm(Math.abs(r.timeSaved)));
    txt('sWageUsed', won(r.wage) + '/시간');
    txt('sBreak', r.breakEven === null ? '비교 불가' : won(r.breakEven) + '/시간');
    var note = el('sBreakNote');
    if (note) {
      if (r.breakEven === null) {
        note.textContent = '맡기는 데 시간이 더 들면 손익분기 시급을 계산할 수 없습니다. 이때는 총비용만 비교하세요.';
      } else if (r.wage > r.breakEven) {
        note.textContent = '내 시간가치가 손익분기보다 높으니, 시간을 아끼는 쪽이 유리합니다.';
      } else {
        note.textContent = '내 시간가치가 손익분기보다 낮으니, 직접 하는 쪽이 유리합니다.';
      }
    }
  }

  /* ── 입력 연결 ───────────────────────────────────── */
  function recalcAll() { renderWage(); renderHome(); renderSwap(); }

  Array.prototype.forEach.call(document.querySelectorAll('input[type="number"]'), function (inp) {
    inp.addEventListener('input', recalcAll);
    inp.addEventListener('change', recalcAll);
  });

  // 시급/일당 전환
  Array.prototype.forEach.call(document.querySelectorAll('[data-wage-mode]'), function (btn) {
    btn.addEventListener('click', function () {
      state.mode = btn.getAttribute('data-wage-mode');
      Array.prototype.forEach.call(document.querySelectorAll('[data-wage-mode]'), function (b) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      var panel = el('panel-wage');
      if (panel) panel.setAttribute('data-mode', state.mode);
      recalcAll();
    });
  });

  // 공제 방식
  Array.prototype.forEach.call(document.querySelectorAll('[data-deduct]'), function (btn) {
    btn.addEventListener('click', function () {
      state.deduct = btn.getAttribute('data-deduct');
      Array.prototype.forEach.call(document.querySelectorAll('[data-deduct]'), function (b) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      renderWage();
    });
  });

  // 최저임금 채우기
  Array.prototype.forEach.call(document.querySelectorAll('[data-fill-wage]'), function (chip) {
    chip.addEventListener('click', function () {
      var val = chip.getAttribute('data-fill-wage');
      state.mode = 'hour';
      Array.prototype.forEach.call(document.querySelectorAll('[data-wage-mode]'), function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-wage-mode') === 'hour' ? 'true' : 'false');
      });
      var panel = el('panel-wage');
      if (panel) panel.setAttribute('data-mode', 'hour');
      var input = el('wHourly');
      if (input) input.value = val;
      recalcAll();
    });
  });

  // 계산기 1 실질 시급 → 계산기 3 기준 시급
  var apply = el('sApply');
  if (apply) {
    apply.addEventListener('click', function () {
      var input = el('sWage');
      if (input) input.value = String(Math.round(state.realWage || 0));
      renderSwap();
      txt('sApplied', '계산기 1의 실질 시급 ' + won(state.realWage || 0) + '을 넣었습니다.');
    });
  }

  // 계산 버튼: 결과로 이동 + 강조
  Array.prototype.forEach.call(document.querySelectorAll('[data-calc]'), function (btn) {
    btn.addEventListener('click', function () {
      recalcAll();
      var target = el(btn.getAttribute('data-calc'));
      if (target) {
        target.classList.remove('flash');
        void target.offsetWidth;
        target.classList.add('flash');
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  // 처음 화면
  var hash = (location.hash || '').replace('#', '');
  showTab(hash === 'home' || hash === 'swap' ? hash : 'wage');
  recalcAll();
})();
