/* 주휴수당 계산기 화면 로직 (D6)
   계산은 calc-core.js(window.JuhyuCalc)가 하고, 이 파일은 화면·모드 전환·GA4 계측만 맡습니다.
   계측 원칙: 급여 입력값은 이벤트·URL로 보내지 않습니다. 구매 확인 없이 purchase를 보내지 않습니다. */
(function () {
  'use strict';

  var C = window.JuhyuCalc;
  if (!C) return;

  function $(id) { return document.getElementById(id); }

  var el = {};
  ['hourly', 'dayHours', 'days', 'weekHours', 'total4', 'night', 'weekcalc', 'avgcalc', 'calcBtn',
    'topBadge', 'chipWage', 'chipIns', 'wageChips', 'rbYear', 'receiptTitle', 'netMonth', 'netWeekLabel',
    'grossMonth', 'deductMonth', 'basisLine', 'contractWeek', 'absenceExtra',
    'holidayStatus', 'holidayWeek', 'holidayMonth', 'holidayHours', 'holidayFormula', 'realWage', 'holidayGain',
    'baseHoursTag', 'basePay', 'nightPay', 'nightTag', 'holidayPay', 'grossWeek', 'grossMonth2', 'grossYear', 'nightFormula',
    'cmpNoneDeduct', 'cmpNoneNet', 'cmp33Deduct', 'cmp33Net', 'cmpInsDeduct', 'cmpInsNet', 'cmpNote', 'overtimeNote',
    'insSub', 'insDetail', 'assumeList', 'baseDate', 'baseDateHint', 'night-hint',
    'results', 'calcSimple', 'calcShift', 'shiftList', 'shiftSum', 'shiftMsg', 'shiftResults',
    'shiftBig', 'shiftSub', 'shiftBasis', 'shiftTable', 'shiftWarn', 'shiftBaseTag', 'shiftBaseWeek',
    'shiftBaseMonth', 'shiftNet33', 'sheetCta'
  ].forEach(function (id) { el[id] = $(id); });

  var calcMode = 'simple';   // 'simple' | 'shift'
  var mode = 'days';         // 간편 계산의 하위 모드: days | week | avg4
  var deduct = 'tax33';
  var size = 'ge5';
  var absence = 'none';
  var wageTouched = false;
  var contractTouched = false;
  var revealed = { simple: false, shift: false };
  var started = false;       // calc_start 1회
  var lastComplete = '';     // calc_complete 중복 방지용 입력 지문(전송하지 않음)

  var SHIFT_EXAMPLE = [
    { start: '14:00', end: '18:00', brk: 0, nextDay: false },
    { start: '14:00', end: '18:00', brk: 0, nextDay: false },
    { start: '14:00', end: '18:00', brk: 0, nextDay: false },
    { start: '14:00', end: '18:00', brk: 0, nextDay: false },
    { start: '14:00', end: '18:00', brk: 0, nextDay: false },
    { start: '', end: '', brk: 0, nextDay: false },
    { start: '', end: '', brk: 0, nextDay: false }
  ];

  /* ── 공통 ─────────────────────────────────────────────── */
  function won(n) {
    if (!isFinite(n)) n = 0;
    return Math.round(n).toLocaleString('ko-KR');
  }
  function wonNeg(n) { return won(n) + '원'; }
  function hrs(n) { return (Math.round(n * 10) / 10).toLocaleString('ko-KR'); }
  function num(input, fallback) {
    if (!input) return fallback || 0;
    var v = parseFloat(String(input.value).replace(/,/g, ''));
    if (isNaN(v) || v < 0) return fallback || 0;
    return v;
  }
  function pc(n, digits) { return (n * 100).toFixed(digits == null ? 2 : digits) + '%'; }
  function pct4(n) { return (n * 100).toFixed(4).replace(/0+$/, '').replace(/\.$/, '') + '%'; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }

  /* GA4 — 입력값은 보내지 않고 모드만 남깁니다. */
  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (e) { /* 계측 실패는 계산에 영향을 주지 않습니다 */ }
  }
  function modeKey() {
    return calcMode === 'shift' ? 'shift' : 'simple_' + mode;
  }
  function calcStart() {
    if (started) return;
    started = true;
    track('calc_start', { calc_mode: modeKey(), form: 'juhyu_calculator' });
  }
  function calcComplete() {
    calcStart();
    var sig = signature();
    if (sig === lastComplete) return;
    lastComplete = sig;
    track('calc_complete', { calc_mode: modeKey(), form: 'juhyu_calculator' });
  }
  function signature() {
    if (calcMode === 'shift') {
      return 'shift|' + shiftRows().map(function (r) {
        return [r.start, r.end, r.brk, r.nextDay ? 1 : 0].join('/');
      }).join(';') + '|' + hourlyValue();
    }
    return mode + '|' + [el.dayHours.value, el.days.value, el.weekHours.value, el.total4.value,
      el.night.value, el.contractWeek.value, size, absence, deduct, hourlyValue()].join('|');
  }

  /* ── 간편 계산 ────────────────────────────────────────── */
  function weekOf() {
    if (mode === 'days') return num(el.dayHours, 0) * num(el.days, 0);
    if (mode === 'week') return num(el.weekHours, 0);
    return num(el.total4, 0) / 4;
  }
  function weekLabel(w) {
    return (mode === 'avg4' ? '4주 평균 ' : '주 ') + hrs(w) + '시간';
  }
  function currentRate() {
    return C.rateFor(el.baseDate.value || C.todayKST());
  }
  function hourlyValue() {
    var rate = currentRate();
    return wageTouched ? num(el.hourly, rate.minWage) : rate.minWage;
  }

  function syncRateLabels(rate) {
    /* 2안 개편에서 상단 기준 배지(topBadge)를 걷어냈다 — 없으면 건너뛴다(없다고 계산이 멈추면 안 됨). */
    if (el.topBadge) el.topBadge.textContent = rate.year + '년 기준' + (rate.status === 'provisional' ? ' · 일부 확정 전' : '');
    el.chipWage.textContent = rate.year + ' 최저임금 ' + won(rate.minWage) + '원';
    el.chipIns.textContent = '4대보험 ' + pc(rate.insTotal);
    el.rbYear.textContent = rate.year + '년 기준' + (rate.status === 'provisional' ? ' · 일부 확정 전' : '');
    var p = rate.insParts;
    el.insDetail.innerHTML = '4대보험 근로자 부담(' + rate.year + '): 국민연금 ' + pct4(p.np) +
      ' · 건강보험 ' + pct4(p.hi) + ' · 장기요양 ' + pct4(p.ltc) + '(건강보험료의 ' + (rate.ins.ltc * 100).toFixed(2) + '%)' +
      ' · 고용보험 ' + pct4(p.ei) + ' = <b>' + pct4(rate.insTotal) + '</b>' +
      (rate.status === 'provisional' ? ' <span class="badge-est">일부 확정 전</span>' : '');
    el.baseDateHint.innerHTML = '그 날짜가 속한 해의 최저임금과 4대보험 요율을 적용합니다. 지금은 <b>' + rate.year +
      '년 기준(최저임금 ' + won(rate.minWage) + '원 · 4대보험 ' + pc(rate.insTotal) + ')</b>입니다. 12월분 급여를 1월에 받는다면 12월 31일을 넣으세요.';
  }

  function buildWageChips() {
    var html = C.RATES.map(function (r) {
      return '<button type="button" class="chip" data-wage="' + r.minWage + '">' + r.year + ' 최저임금 ' +
        won(r.minWage) + '원' + (r.wageStatus === 'provisional' ? ' (확정 전)' : '') + '</button>';
    }).join('');
    html += '<button type="button" class="chip" data-wage="12000">12,000원</button>' +
      '<button type="button" class="chip" data-wage="15000">15,000원</button>';
    el.wageChips.innerHTML = html;
    Array.prototype.forEach.call(el.wageChips.querySelectorAll('[data-wage]'), function (b) {
      b.addEventListener('click', function () {
        wageTouched = true;
        calcStart();
        setWage(b.getAttribute('data-wage'));
        onInput();
      });
    });
  }

  function setWage(v) { el.hourly.value = Number(v || 0).toLocaleString('ko-KR'); }
  function formatWage() {
    var input = el.hourly;
    var raw = input.value;
    var caret = input.selectionStart === null ? raw.length : input.selectionStart;
    var digitsBefore = raw.slice(0, caret).replace(/[^0-9]/g, '').length;
    var digits = raw.replace(/[^0-9]/g, '').slice(0, 9);
    var formatted = digits ? Number(digits).toLocaleString('ko-KR') : '';
    input.value = formatted;
    var pos = 0, count = 0;
    while (pos < formatted.length && count < digitsBefore) {
      if (/[0-9]/.test(formatted.charAt(pos))) count++;
      pos++;
    }
    try { input.setSelectionRange(pos, pos); } catch (e) {}
  }

  function readState(rate) {
    return {
      hourly: wageTouched ? num(el.hourly, rate.minWage) : rate.minWage,
      week: weekOf(),
      contractWeek: num(el.contractWeek, 0),
      night: num(el.night, 0),
      absence: absence,
      size: size,
      dateKST: el.baseDate.value || C.todayKST()
    };
  }

  function renderSimple() {
    var rate = currentRate();
    syncRateLabels(rate);
    if (!wageTouched) setWage(rate.minWage);

    var s = readState(rate);
    var r = C.compute(s, rate);
    var W = r.week, H = r.hourly;

    var extra = el.absenceExtra;
    extra.hidden = absence !== 'yes';
    if (absence === 'yes' && !contractTouched) {
      el.contractWeek.value = Math.round(W * 10) / 10;
      r = C.compute(readState(rate), rate);
    }

    el.weekcalc.textContent = '주 ' + hrs(W) + '시간';
    if (el.avgcalc) el.avgcalc.textContent = '주 ' + hrs(W) + '시간';

    if (r.nightWasClamped) {
      el['night-hint'].innerHTML = '야간 시간은 주 근무시간을 넘을 수 없어 <b>' + hrs(W) + '시간</b>으로 계산했습니다.';
    } else if (!r.over5) {
      el['night-hint'].innerHTML = '5인 미만 사업장으로 설정되어 야간가산(0.5배)을 계산하지 않습니다. 밤 10시~아침 6시 근무시간은 기본급에 이미 포함되어 있습니다.';
    } else {
      el['night-hint'].innerHTML = '밤 10시~아침 6시에 일한 시간의 합계입니다. (예: 하루 3시간 야간 × 주 3일 = 9시간) 5인 이상 사업장만 0.5배 가산됩니다.';
    }

    var effectiveDeduct = deduct === 'tax33' ? r.d33 : deduct === 'ins4' ? r.dIns : 0;
    var rateForWeek = deduct === 'tax33' ? C.TAX33 : deduct === 'ins4' ? r.insRateApplied : 0;
    var netMonth = r.grossMonth - effectiveDeduct;
    var netWeek = r.grossWeek - Math.round(r.grossWeek * rateForWeek);

    el.receiptTitle.textContent = '월 예상 실수령액 · ' + deductLabel();
    el.netMonth.textContent = won(netMonth);
    el.netWeekLabel.textContent = '주급 기준 실수령액 ' + wonNeg(netWeek) + ' · 월 환산 4.345주';
    el.grossMonth.textContent = wonNeg(r.grossMonth);
    el.deductMonth.textContent = '−' + wonNeg(effectiveDeduct);
    el.basisLine.innerHTML = '적용 기준 ' + rate.from.replace(/-/g, '.') + '~' + rate.to.replace(/-/g, '.') +
      ' · 최저임금 ' + won(rate.minWage) + '원 · 4대보험 ' + pct4(rate.insTotal) +
      (rate.status === 'provisional' ? ' <b>(일부 확정 전)</b>' : '');

    if (r.holidayReason === 'ok') {
      el.holidayStatus.className = 'status yes';
      el.holidayStatus.textContent = '✓ 발생 — ' + weekLabel(W) + ' (15시간 이상)';
    } else if (r.holidayReason === 'absence') {
      el.holidayStatus.className = 'status no';
      el.holidayStatus.textContent = '✕ 미발생 — 결근이 있는 주';
    } else if (r.holidayReason === 'under15') {
      el.holidayStatus.className = 'status warn';
      el.holidayStatus.textContent = '✕ 미발생 — ' + weekLabel(W) + ' (15시간 미만)';
    } else {
      el.holidayStatus.className = 'status warn';
      el.holidayStatus.textContent = '근무시간을 입력해 주세요';
    }
    el.holidayWeek.textContent = wonNeg(r.holidayWeek);
    el.holidayMonth.textContent = wonNeg(Math.round(r.holidayWeek * C.WEEKS_PER_MONTH));
    el.holidayHours.textContent = hrs(r.holidayHours) + '시간';
    var capTag = $('capTag');
    capTag.hidden = !(r.holidayEligible && W > C.HOLIDAY_CAP);
    if (W > C.HOLIDAY_CAP) capTag.textContent = '주 40시간 상한 적용';

    if (r.holidayEligible) {
      el.holidayFormula.innerHTML =
        '<b>(' + (W > C.HOLIDAY_CAP ? 40 : hrs(W)) + ' ÷ 40) × 8 × ' + won(H) + '원 = ' + wonNeg(Math.round(r.holidayHours * H)) + '</b>' +
        '<br>주휴 인정시간 ' + hrs(r.holidayHours) + '시간 × 시급' +
        (mode === 'avg4'
          ? '<br>4주 합계 ' + hrs(num(el.total4, 0)) + '시간 ÷ 4 = ' + hrs(W) + '시간으로 판정했습니다.'
          : '<br>입력한 1주 근무시간을 4주 평균으로 보았습니다. 주마다 다르면 ‘4주 합계’ 입력을 쓰세요.');
    } else if (r.holidayReason === 'absence') {
      el.holidayFormula.innerHTML = '<b>결근이 있는 주는 주휴수당이 발생하지 않습니다.</b> 결근 전 계약 소정근로시간(' +
        hrs(r.contractWeek || W) + '시간) 기준으로 이번 주 주휴수당 ' + wonNeg(r.holidayLossWeek) + '(월 ' +
        wonNeg(r.holidayLossMonth) + ')이 사라집니다. 지각·조퇴는 개근으로 봅니다.' +
        ' 소정근로일을 모두 채우지 못한 주는 그 주만 0원이고, 다음 주 개근하면 다시 발생합니다.';
    } else if (r.holidayReason === 'under15') {
      el.holidayFormula.innerHTML = '<b>' + weekLabel(W) + '은 주 15시간 미만이라 주휴수당이 발생하지 않습니다.</b>' +
        ' 기준은 4주 평균 소정근로시간입니다. 한 주만 15시간을 넘겼다고 그 주에 바로 발생하지 않습니다.';
    } else {
      el.holidayFormula.innerHTML = '<b>근무시간을 입력해 주세요.</b> 주 15시간 이상이면 주휴수당이 발생합니다.';
    }

    el.realWage.textContent = wonNeg(r.realWage);
    el.holidayGain.textContent = wonNeg(Math.round(r.holidayWeek * C.WEEKS_PER_MONTH));

    el.baseHoursTag.textContent = hrs(W) + '시간 × 시급';
    el.basePay.textContent = wonNeg(r.baseWeek);
    el.nightPay.textContent = wonNeg(r.nightWeek);
    el.nightTag.textContent = r.over5 ? '0.5배' : '5인 미만 제외';
    el.holidayPay.textContent = wonNeg(r.holidayWeek);
    el.grossWeek.textContent = wonNeg(r.grossWeek);
    el.grossMonth2.textContent = wonNeg(r.grossMonth);
    el.grossYear.textContent = wonNeg(r.grossMonth * 12);

    if (r.nightHours > 0 && r.over5) {
      el.nightFormula.innerHTML = '야간가산 = <b>' + hrs(r.nightHours) + '시간 × ' + won(H) + '원 × 0.5 = ' +
        wonNeg(r.nightWeek) + '</b><br>야간수당은 5인 이상 사업장에만 의무입니다.';
    } else if (r.nightHours > 0) {
      el.nightFormula.innerHTML = '5인 미만 사업장이라 야간가산 <b>' + wonNeg(r.nightSkippedWeek) +
        '</b>을 넣지 않았습니다. 5인 이상 사업장이면 0.5배가 붙습니다.';
    } else {
      el.nightFormula.innerHTML = '야간 근무시간을 입력하면 22:00~06:00 구간에 <b>시급의 0.5배</b>가 더해집니다(5인 이상 사업장).';
    }

    var overtime = Math.max(0, Math.round((W - C.HOLIDAY_CAP) * 10) / 10);
    if (overtime > 0) {
      el.overtimeNote.hidden = false;
      el.overtimeNote.innerHTML = '주 40시간을 넘은 <b>' + hrs(overtime) + '시간</b>은 연장근로입니다. ' +
        (r.over5
          ? '5인 이상 사업장은 0.5배 가산 대상이지만 이 계산기의 세전 합계에는 연장수당을 넣지 않았습니다.'
          : '5인 미만 사업장은 연장 가산 의무가 없습니다.');
    } else {
      el.overtimeNote.hidden = true;
    }

    el.cmpNoneDeduct.textContent = '0원';
    el.cmpNoneNet.textContent = wonNeg(r.grossMonth);
    el.cmp33Deduct.textContent = '−' + wonNeg(r.d33);
    el.cmp33Net.textContent = wonNeg(r.grossMonth - r.d33);
    el.cmpInsDeduct.textContent = '−' + wonNeg(r.dIns);
    el.cmpInsNet.textContent = wonNeg(r.grossMonth - r.dIns);

    el.insSub.textContent = r.insStatus === 'full'
      ? '근로자 부담 ' + pc(rate.insTotal)
      : r.insStatus === 'no_ei'
        ? '국민·건강·요양 ' + pc(r.insRateApplied) + ' (고용보험 제외)'
        : r.insStatus === 'ei_only'
          ? '고용보험 ' + pc(rate.insParts.ei) + ' 적용 (월 80만 원↑)'
          : r.insStatus === 'check' ? '가입 여부 확인 필요' : '가입 제외 (60시간·80만 원 미만)';

    Array.prototype.forEach.call(document.querySelectorAll('.cmprow'), function (row) {
      row.classList.toggle('on', row.getAttribute('data-cmp') === deduct);
    });

    var tax22Hint = rate.year >= 2027 && r.grossMonth > 0
      ? ' (2027년 지급분 일반 인적용역은 2.2% 적용 시 공제 <b>' + wonNeg(r.d22) + '</b> · 실수령 <b>' + wonNeg(r.grossMonth - r.d22) + '</b>, 일부 업종은 3.3% 유지)'
      : '';
    var diff = r.dIns - r.d33;
    if (r.grossMonth <= 0) {
      el.cmpNote.textContent = '시급과 근무시간을 입력하면 3.3%와 4대보험 실수령액을 비교해 드립니다.';
    } else if (r.insStatus === 'ei_only') {
      el.cmpNote.innerHTML = '4주 평균 <b>' + hrs(W) + '시간</b>은 월 60시간 미만이라 국민연금·건강보험은 제외되지만, ' +
        '2027년부터 고용보험은 <b>월 보수 80만 원 이상</b>이면 적용되므로 고용보험(' + pc(rate.insParts.ei) + ' · 월 <b>' + wonNeg(r.dEi) + '</b>)만 공제했습니다.' +
        (r.baseInsStatus === 'check' ? ' (주 13.8~15시간 구간은 국민·건강 가입 여부도 급여명세서에서 확인하세요.)' : '') + tax22Hint;
    } else if (r.insStatus === 'no_ei') {
      el.cmpNote.innerHTML = '월 보수가 80만 원 미만이라 2027년 고용보험 기준(월 80만 원 이상)에서는 제외되고, 국민연금·건강보험·장기요양(' + pc(r.insRateApplied) + ')만 반영했습니다. ' +
        '같은 사업에서 3개월 이상 계속 일하거나 타 사업장 보수 합산 80만 원 이상이면 고용보험이 적용될 수 있습니다.' + tax22Hint;
    } else if (r.insStatus === 'none') {
      el.cmpNote.innerHTML = '4주 평균 <b>' + hrs(W) + '시간</b>(월 60시간 미만)' + (rate.year >= 2027 ? ' 및 월 보수 80만 원 미만' : '') +
        '이라 국민연금·건강보험·고용보험 가입 대상이 아닙니다. 그래서 4대보험 공제를 0원으로 계산했습니다. 산재보험은 전액 사업주 부담입니다. 같은 사업에서 3개월 이상 계속 일하면 고용보험은 적용될 수 있습니다.' + tax22Hint;
    } else if (r.insStatus === 'check') {
      el.cmpNote.innerHTML = '주 13.8~15시간 구간은 ‘주 15시간’ 기준과 ‘월 60시간’ 기준의 판정이 갈릴 수 있어 4대보험 공제를 0원으로 두었습니다. ' +
        '사업장이 4대보험에 가입시켰다면 월 <b>' + wonNeg(r.dInsIfJoined) + '</b>이 공제됩니다. 급여명세서의 4대보험 칸을 확인하세요.' + tax22Hint;
    } else {
      el.cmpNote.innerHTML = '같은 급여에서 <b>4대보험이 3.3%보다 월 ' + wonNeg(diff) + ' 더 공제</b>됩니다. ' +
        '실수령액만 보면 3.3%가 유리하지만, 4대보험은 건강보험·실업급여·퇴직금(1년 이상)·국민연금 적립이 함께 따라옵니다.' + tax22Hint;
    }

    var items = [];
    items.push('<li>주 40시간을 일하는 <b>통상근로자가 있는 사업장</b>을 기준으로 했습니다. 통상근로자가 주 40시간 미만이면 주휴 인정시간이 달라집니다.</li>');
    if (mode === 'avg4') {
      items.push('<li>4주 합계 ' + hrs(num(el.total4, 0)) + '시간을 4로 나눈 <b>' + hrs(W) + '시간</b>으로 주 15시간을 판정했습니다. 주휴수당은 그 주의 소정근로시간 기준이라 주마다 금액이 다를 수 있습니다.</li>');
    } else {
      items.push('<li>입력한 1주 근무시간을 <b>4주 평균으로 가정</b>했습니다. 격주·스케줄제처럼 주마다 다르면 ‘4주 합계’로 넣어 주세요.</li>');
    }
    items.push(r.absence
      ? '<li class="need">결근이 있는 주로 보고 주휴수당을 0원으로 계산했습니다.</li>'
      : '<li>이번 주는 개근한 것으로 보고 주휴수당을 계산했습니다.</li>');
    items.push(r.over5
      ? '<li>5인 이상 사업장으로 보고 야간가산 0.5배를 넣었습니다.</li>'
      : '<li>5인 미만 사업장으로 보고 야간·연장·휴일 가산을 뺐습니다.</li>');
    if (r.insStatus === 'full') {
      items.push('<li>4대보험은 근로자 부담 ' + pc(rate.insTotal) + '만 넣었습니다. 국민연금 기준소득월액 하한, 건강보험 보수월액 하한이 적용되면 실제 공제액이 조금 달라질 수 있습니다.</li>');
    } else if (r.insStatus === 'ei_only') {
      items.push('<li class="need">월 60시간 미만이지만 월 보수 80만 원 이상이라 2027년 고용보험(' + pc(rate.insParts.ei) + ')만 반영했습니다. 국민연금·건강보험은 0원으로 두었습니다.</li>');
    } else if (r.insStatus === 'no_ei') {
      items.push('<li class="need">월 보수 80만 원 미만이라 고용보험을 뺀 ' + pc(r.insRateApplied) + '만 반영했습니다. 3개월 이상 계속 근로 시 고용보험이 적용될 수 있습니다.</li>');
    } else if (r.insStatus === 'check') {
      items.push('<li class="need">주 13.8~15시간이라 4대보험 가입 여부를 확인해야 합니다. 가입되었다면 월 ' + wonNeg(r.dInsIfJoined) + '이 공제됩니다.</li>');
    } else {
      items.push('<li>주 15시간(월 60시간) 미만' + (rate.year >= 2027 ? ' 및 월 보수 80만 원 미만' : '') + '이라 4대보험 공제를 0원으로 계산했습니다. 3개월 이상 계속 근로하면 고용보험이 적용될 수 있습니다.</li>');
    }
    items.push('<li>근로소득세·지방소득세와 연장·휴일근로 가산은 넣지 않았습니다. 급여명세서와 다를 수 있습니다.</li>');
    items.push('<li>월 환산은 4.345주(208.56시간) 기준입니다. 최저임금 고시 월 환산액은 209시간 기준이라 주 40시간이면 약 4,541원 차이가 납니다.</li>');
    if (rate.status === 'provisional') {
      items.push('<li class="need">' + rate.year + '년 요율 중 일부는 확정 전 값입니다. ' + rate.note + '</li>');
    }
    if (rate.beyond) {
      items.push('<li class="need">' + rate.year + '년 이후 기준값이 아직 없어 마지막 기준표로 계산했습니다.</li>');
    }
    if (r.nightWasClamped) {
      items.push('<li class="need">야간 시간이 주 근무시간보다 커서 주 근무시간까지만 반영했습니다.</li>');
    }
    el.assumeList.innerHTML = items.join('');

    return r;
  }

  function deductLabel() {
    return deduct === 'tax33' ? '3.3% 원천징수' : deduct === 'ins4' ? '4대보험' : '공제 없음';
  }

  /* ── 요일별 교대 입력 ─────────────────────────────────── */
  function buildShiftRows() {
    var html = '';
    for (var i = 0; i < 7; i++) {
      var ex = SHIFT_EXAMPLE[i];
      html += '<div class="srow" data-day="' + i + '">' +
        '<div class="srow-head">' +
          '<span class="sday">' + C.DAY_NAMES[i] + '요일</span>' +
          (i > 0 ? '<button type="button" class="scopy" data-copy="' + i + '">전날 시간 복사</button>' : '') +
          '<span class="srow-sum"></span>' +
        '</div>' +
        '<div class="srow-grid">' +
          '<label class="sf sf-time"><span class="sf-lab">시작</span><input type="time" data-f="start" step="300" value="' + (ex.start || '') + '" aria-label="' + C.DAY_NAMES[i] + '요일 시작 시각"></label>' +
          '<span class="sf-tilde" aria-hidden="true">~</span>' +
          '<label class="sf sf-time"><span class="sf-lab">종료</span><input type="time" data-f="end" step="300" value="' + (ex.end || '') + '" aria-label="' + C.DAY_NAMES[i] + '요일 종료 시각"></label>' +
        '</div>' +
        '<div class="srow-grid srow-grid2">' +
          '<label class="sf sf-brk"><span class="sf-lab">휴게</span><input type="number" data-f="brk" min="0" max="600" step="10" inputmode="numeric" value="' + (ex.brk || 0) + '" aria-label="' + C.DAY_NAMES[i] + '요일 휴게시간(분)"><span class="sf-unit">분</span></label>' +
          '<label class="snext"><input type="checkbox" data-f="next"' + (ex.nextDay ? ' checked' : '') + '>다음 날 퇴근</label>' +
        '</div>' +
        '<p class="serr" data-f="err" hidden></p>' +
        '<p class="swarn" data-f="warn" hidden></p>' +
      '</div>';
    }
    el.shiftList.innerHTML = html;

    Array.prototype.forEach.call(el.shiftList.querySelectorAll('.srow'), function (rowEl) {
      Array.prototype.forEach.call(rowEl.querySelectorAll('input'), function (inp) {
        inp.addEventListener('input', function () { calcStart(); onShiftInput(); });
        inp.addEventListener('change', function () { calcStart(); onShiftInput(); });
      });
    });
    Array.prototype.forEach.call(el.shiftList.querySelectorAll('[data-copy]'), function (b) {
      b.addEventListener('click', function () {
        calcStart();
        copyPrev(Number(b.getAttribute('data-copy')));
      });
    });
  }

  function shiftRows() {
    var rows = [];
    Array.prototype.forEach.call(el.shiftList.querySelectorAll('.srow'), function (rowEl) {
      var day = Number(rowEl.getAttribute('data-day'));
      rows[day] = {
        start: rowEl.querySelector('[data-f=start]').value,
        end: rowEl.querySelector('[data-f=end]').value,
        brk: Number(rowEl.querySelector('[data-f=brk]').value) || 0,
        nextDay: rowEl.querySelector('[data-f=next]').checked
      };
    });
    return rows;
  }

  function setShiftRow(day, v) {
    var rowEl = el.shiftList.querySelector('.srow[data-day="' + day + '"]');
    if (!rowEl) return;
    rowEl.querySelector('[data-f=start]').value = v.start || '';
    rowEl.querySelector('[data-f=end]').value = v.end || '';
    rowEl.querySelector('[data-f=brk]').value = v.brk || 0;
    rowEl.querySelector('[data-f=next]').checked = !!v.nextDay;
  }

  function shiftMessage(text, isError) {
    if (!text) { el.shiftMsg.hidden = true; el.shiftMsg.textContent = ''; return; }
    el.shiftMsg.hidden = false;
    el.shiftMsg.textContent = text;
    el.shiftMsg.style.color = isError ? '#D33A47' : '#00915A';
  }

  function copyPrev(toDay) {
    var res = C.copyShift(shiftRows(), toDay - 1, toDay);
    if (!res.ok) {
      shiftMessage(C.DAY_NAMES[toDay] + '요일 복사 안 함 — ' + res.message, true);
      return;
    }
    setShiftRow(toDay, res);
    shiftMessage(C.DAY_NAMES[toDay] + '요일에 전날 시각(' + res.start + '~' + (res.nextDay ? '익일 ' : '') + res.end +
      ', 휴게 ' + C.minText(res.brk) + ')을 복사했습니다.', false);
    onShiftInput();
  }

  function paintShift(res) {
    res.days.forEach(function (d) {
      var rowEl = el.shiftList.querySelector('.srow[data-day="' + d.day + '"]');
      if (!rowEl) return;
      var errEl = rowEl.querySelector('[data-f=err]');
      var warnEl = rowEl.querySelector('[data-f=warn]');
      var sumEl = rowEl.querySelector('.srow-sum');
      rowEl.classList.toggle('off', !d.used);
      rowEl.classList.toggle('bad', !!d.code);
      if (d.code) {
        errEl.hidden = false;
        errEl.textContent = d.message;
      } else {
        errEl.hidden = true;
        errEl.textContent = '';
      }
      if (d.warn) {
        warnEl.hidden = false;
        warnEl.textContent = d.excludedMin > 0
          ? '24:00 이후 ' + C.minText(d.excludedMin) + '은 다음 주 월요일로 나눠 입력하세요.'
          : '이어지는 시간은 다음 주 월요일 행에 입력하세요.';
      } else {
        warnEl.hidden = true;
        warnEl.textContent = '';
      }
      if (d.used && !d.code) {
        sumEl.textContent = (d.excludedMin > 0 ? C.minText(d.countedMin) + ' (+' + C.minText(d.excludedMin) + ' 제외)' : C.minText(d.countedMin));
      } else {
        sumEl.textContent = '';
      }
    });
    el.shiftSum.textContent = res.totalText;
  }

  function onShiftInput() {
    var res = C.parseShifts(shiftRows());
    paintShift(res);
    if (revealed.shift) {
      if (res.ok) renderShiftResult(res);
      else {
        $('shiftResults').hidden = true;
        el.sheetCta.hidden = true;
        revealed.shift = false;
      }
    }
  }

  function renderShiftResult(res) {
    var rate = currentRate();
    var hourly = hourlyValue();
    var est = C.shiftEstimate(res.totalMin, hourly);
    var used = res.days.filter(function (d) { return d.used && !d.code; });

    el.shiftBig.textContent = res.totalText;
    el.shiftSub.textContent = '근무한 요일 ' + used.length + '일 · 시급 ' + won(hourly) + '원 · 월 환산 4.345주';
    el.shiftBasis.textContent = '적용 기준 ' + rate.year + '년 · 시급 ' + won(hourly) + '원 · 실근무 합계 기준(소정근로시간 아님)';

    var html = used.map(function (d) {
      var tag = d.brk ? '<span class="tag">휴게 ' + C.minText(d.brk) + '</span>' : '';
      if (d.excludedMin > 0) tag += '<span class="tag">24:00 이후 ' + C.minText(d.excludedMin) + ' 제외</span>';
      return '<div class="rowline"><span class="k">' + d.name + ' · ' + esc(d.start) + '~' +
        (d.nextDay ? '익일 ' : '') + esc(d.end) + ' ' + tag + '</span>' +
        '<span class="v num">' + C.minText(d.countedMin) + '</span></div>';
    }).join('');
    html += '<div class="rowline total"><span class="k">주 실근무 합계</span><span class="v num">' + res.totalText + '</span></div>';
    el.shiftTable.innerHTML = html;

    if (res.warnings.length) {
      el.shiftWarn.hidden = false;
      el.shiftWarn.innerHTML = res.warnings.map(function (w) { return esc(w.message); }).join('<br>');
    } else {
      el.shiftWarn.hidden = true;
      el.shiftWarn.innerHTML = '';
    }

    el.shiftBaseTag.textContent = C.minText(res.totalMin) + ' × 시급';
    el.shiftBaseWeek.textContent = wonNeg(est.baseWeek);
    el.shiftBaseMonth.textContent = wonNeg(est.baseMonth);
    el.shiftNet33.textContent = wonNeg(est.net33);
  }

  /* ── 결과 표시·숨김, 모드 전환 ─────────────────────────── */
  function showResults(which) {
    if (which === 'shift') {
      el.results.hidden = true;
      el.shiftResults.hidden = false;
      revealed.shift = true;
      revealed.simple = false;
    } else {
      el.shiftResults.hidden = true;
      el.results.hidden = false;
      revealed.simple = true;
      revealed.shift = false;
    }
    el.sheetCta.hidden = false;
    calcComplete();
  }

  function hideResults() {
    el.results.hidden = true;
    el.shiftResults.hidden = true;
    el.sheetCta.hidden = true;
    revealed.simple = false;
    revealed.shift = false;
  }

  function switchCalcMode(next) {
    if (next === calcMode) return;
    calcMode = next;
    Array.prototype.forEach.call(document.querySelectorAll('[data-calcmode]'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-calcmode') === calcMode ? 'true' : 'false');
    });
    el.calcSimple.classList.toggle('on', calcMode === 'simple');
    el.calcShift.classList.toggle('on', calcMode === 'shift');
    /* 모드를 바꾸면 이전 모드의 결과 카드는 숨기고, 다시 계산해야 보여줍니다.
       전환만으로는 이벤트도 CTA도 내보내지 않습니다. */
    hideResults();
    shiftMessage('', false);
    if (calcMode === 'shift') {
      paintShift(C.parseShifts(shiftRows()));
    } else {
      renderSimple();
    }
  }

  /* 입력이 바뀌면: 결과가 이미 떠 있으면 값만 갱신하고(중복 이벤트 없음), 아니면 계산 전 상태로 둡니다. */
  function onInput() {
    if (calcMode === 'simple') {
      renderSimple();
      if (revealed.simple) { /* 값만 갱신, calc_complete 중복 전송 없음 */ }
    }
  }

  /* ── 이벤트 ───────────────────────────────────────────── */
  Array.prototype.forEach.call(document.querySelectorAll('[data-calcmode]'), function (b) {
    b.addEventListener('click', function () { switchCalcMode(b.getAttribute('data-calcmode')); });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), function (b) {
    b.addEventListener('click', function () {
      var next = b.getAttribute('data-mode');
      if (next === mode) return;
      mode = next;
      calcStart();
      Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), function (x) {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      $('pane-days').classList.toggle('on', mode === 'days');
      $('pane-week').classList.toggle('on', mode === 'week');
      $('pane-avg4').classList.toggle('on', mode === 'avg4');
      renderSimple();
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-deduct]'), function (b) {
    b.addEventListener('click', function () {
      deduct = b.getAttribute('data-deduct');
      calcStart();
      Array.prototype.forEach.call(document.querySelectorAll('[data-deduct]'), function (x) {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      renderSimple();
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-size]'), function (b) {
    b.addEventListener('click', function () {
      size = b.getAttribute('data-size');
      calcStart();
      Array.prototype.forEach.call(document.querySelectorAll('[data-size]'), function (x) {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      renderSimple();
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-absence]'), function (b) {
    b.addEventListener('click', function () {
      absence = b.getAttribute('data-absence');
      calcStart();
      Array.prototype.forEach.call(document.querySelectorAll('[data-absence]'), function (x) {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      renderSimple();
    });
  });

  ['hourly', 'dayHours', 'days', 'weekHours', 'total4', 'night', 'contractWeek'].forEach(function (id) {
    el[id].addEventListener('input', function () {
      if (id === 'hourly') {
        /* 직접 입력한 시급은 최저임금 기본값으로 덮어쓰지 않는다 */
        wageTouched = true;
        formatWage();
      }
      if (id === 'contractWeek') contractTouched = true;
      calcStart();
      onInput();
    });
    el[id].addEventListener('change', function () {
      if (id === 'days') el.days.value = Math.min(7, Math.max(0, Math.round(num(el.days, 0))));
      onInput();
    });
  });
  el.baseDate.addEventListener('change', function () { calcStart(); onInput(); if (calcMode === 'shift' && revealed.shift) renderShiftResult(C.parseShifts(shiftRows())); });

  el.hourly.addEventListener('blur', function () {
    var raw = String(el.hourly.value || '').replace(/[^0-9]/g, '');
    if (!raw) {
      /* 비우고 나가면 그 해 최저임금 기본값으로 돌아간다 */
      wageTouched = false;
      setWage(currentRate().minWage);
    } else {
      setWage(Math.max(1, Math.round(num(el.hourly, currentRate().minWage))));
    }
    onInput();
  });

  el.calcBtn.addEventListener('click', function () {
    calcStart();
    if (calcMode === 'shift') {
      var res = C.parseShifts(shiftRows());
      paintShift(res);
      if (!res.ok) {
        if (res.errors.length) {
          var first = res.errors[0];
          shiftMessage(first.name + '요일을 확인해 주세요 — ' + first.message, true);
        } else {
          shiftMessage('근무한 요일을 한 칸 이상 입력해 주세요. 비어 있는 요일은 근무가 없는 것으로 봅니다.', true);
        }
        hideResults();
        return;
      }
      shiftMessage('', false);
      renderShiftResult(res);
      showResults('shift');
    } else {
      renderSimple();
      showResults('simple');
    }
    var box = calcMode === 'shift' ? el.shiftResults : el.results;
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    box.classList.remove('flash');
    void box.offsetWidth;
    box.classList.add('flash');
    setTimeout(function () { box.classList.remove('flash'); }, 800);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && !e.target.type) {
      e.preventDefault();
      el.calcBtn.click();
    }
  });

  /* ── 첫 화면 ──────────────────────────────────────────── */
  el.baseDate.value = C.todayKST();
  buildWageChips();
  buildShiftRows();
  paintShift(C.parseShifts(shiftRows()));
  renderSimple();
  hideResults();   /* 초기 예시 상태에서는 결과·CTA를 띄우지 않습니다. */
})();
