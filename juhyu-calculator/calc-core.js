/* 주휴수당 계산 핵심 로직 — 계산기 페이지와 검증 스크립트가 같은 코드를 쓰도록 분리
   브라우저: window.JuhyuCalc / Node: module.exports */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.JuhyuCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var WEEKS_PER_MONTH = 4.345;   // 365 ÷ 7 ÷ 12
  var TAX33 = 0.033;             // 소득세 3% + 지방소득세 0.3% (관행 비교값 · 일부 업종 2027년에도 유지)
  var TAX22 = 0.022;             // 소득세 2% + 지방소득세 0.2% (2027-01-01 이후 지급분 일반 인적용역, 소득세법 §129)
  var HOLIDAY_MIN_HOURS = 15;    // 근로기준법 제18조③ — 4주 평균 1주 소정근로시간
  var HOLIDAY_CAP = 40;          // 통상근로자 주 40시간 가정
  var INS_MONTH_MIN_HOURS = 60;  // 국민연금·건강보험 가입 기준(월 소정근로시간, 2026년까지는 고용보험도 동일)
  var INS_WEEK_MIN_HOURS = INS_MONTH_MIN_HOURS / WEEKS_PER_MONTH; // 13.81시간
  var EI_MONTH_MIN_PAY = 800000; // 2027-01-01~ 고용보험 가입 기준(월 보수 80만 원 이상, 고용보험법 시행령 §3·대통령령 제37052호)

  /* 연도별 기준표. 모든 표시 문자열은 이 표에서 읽습니다.
     ins.ltc 는 장기요양보험료율(건강보험료 대비)입니다. */
  var RATES = [
    { year: 2025, from: '2025-01-01', to: '2025-12-31', minWage: 10030,
      ins: { np: 0.045, hi: 0.03545, ltc: 0.1295, ei: 0.009 },
      status: 'confirmed', note: '' },
    { year: 2026, from: '2026-01-01', to: '2026-12-31', minWage: 10320,
      ins: { np: 0.0475, hi: 0.03595, ltc: 0.1314, ei: 0.009 },
      status: 'confirmed', note: '' },
    { year: 2027, from: '2027-01-01', to: '2027-12-31', minWage: 10700,
      ins: { np: 0.05, hi: 0.03595, ltc: 0.1390, ei: 0.01 },
      status: 'confirmed', wageStatus: 'confirmed',
      note: '최저임금 10,700원은 고용노동부 고시 제2026-60호(2026-08-05)로 확정됐습니다. 국민연금 5.0%는 확정(국민연금법 부칙, 법률 제20903호), 장기요양보험료율 0.9994%(건강보험료의 13.90%)는 노인장기요양보험법 시행령 §4 개정(대통령령 제37003호, 2026-12-29 공포·2027-01-01 시행)으로 확정됐습니다. 장기요양은 근로자와 사업주가 절반씩 부담하므로 계산에는 근로자 몫 0.4997%를 넣습니다. 고용보험료율은 1.8%→2.0%(노사 각 1.0%, 2026-12-29 국무회의 의결)로 확정되어 2027년 근로자 부담 합계는 10.0947%입니다.' }
  ];

  function insParts(ins) {
    var ltc = ins.hi * ins.ltc;
    return {
      np: ins.np,
      hi: ins.hi,
      ltc: ltc,
      ei: ins.ei,
      total: ins.np + ins.hi + ltc + ins.ei
    };
  }
  RATES.forEach(function (r) {
    r.insParts = insParts(r.ins);
    r.insTotal = r.insParts.total;
  });

  function todayKST() {
    return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }

  /* from <= date <= to 인 기준을 고릅니다. 표 범위를 벗어나면 가장 가까운 기준을
     쓰고 beyond/extended 로 표시해 화면에서 알립니다. */
  function rateFor(dateKST) {
    var d = (typeof dateKST === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKST)) ? dateKST : todayKST();
    var i, r;
    for (i = 0; i < RATES.length; i++) {
      r = RATES[i];
      if (d >= r.from && d <= r.to) return r;
    }
    if (d < RATES[0].from) {
      return { year: RATES[0].year, from: RATES[0].from, to: RATES[0].to,
        minWage: RATES[0].minWage, ins: RATES[0].ins, insParts: RATES[0].insParts,
        insTotal: RATES[0].insTotal, status: RATES[0].status, note: RATES[0].note, early: true };
    }
    var last = RATES[RATES.length - 1];
    return { year: last.year, from: last.from, to: last.to,
      minWage: last.minWage, ins: last.ins, insParts: last.insParts,
      insTotal: last.insTotal, status: last.status, note: last.note, beyond: true };
  }

  function rateStatusLabel(rate) {
    return rate.status === 'provisional' ? '일부 확정 전' : '확정';
  }

  /* input:
       hourly       시급(원)
       week         판정에 쓰는 1주 소정근로시간 (4주 평균 모드에서는 합계÷4)
       contractWeek 결근 전 계약 소정근로시간 (결근 손실액 계산용, 없으면 week)
       night        주 야간근무시간 (22:00~06:00)
       absence      'none' | 'yes'   이번 주 결근 여부
       size         'ge5' | 'lt5'    사업장 규모
       dateKST      급여 기준일 'YYYY-MM-DD' (없으면 한국시간 오늘)
     rate 를 직접 넘기면 그 기준으로 계산합니다(검증·2027 전환 확인용). */
  function compute(input, rate) {
    input = input || {};
    rate = rate || rateFor(input.dateKST);

    var hourly = Math.max(0, Number(input.hourly) || 0);
    var week = Math.max(0, Number(input.week) || 0);
    var contractWeek = Math.max(0, Number(input.contractWeek) || 0);
    var night = Math.max(0, Number(input.night) || 0);
    var nightWasClamped = night > week + 1e-9;
    var nightHours = Math.min(night, week);
    var absent = input.absence === 'yes';
    var over5 = input.size !== 'lt5';

    /* 주 15시간 판정은 소정근로시간 기준. 결근한 주는 결근 전 계약시간도 함께 봅니다. */
    var judgeWeek = absent && contractWeek > week ? contractWeek : week;
    var holidayReason = judgeWeek <= 0 ? 'empty'
      : judgeWeek < HOLIDAY_MIN_HOURS ? 'under15'
      : absent ? 'absence'
      : 'ok';
    var holidayEligible = holidayReason === 'ok';
    var holidayHoursIfPresent = judgeWeek >= HOLIDAY_MIN_HOURS ? Math.min(judgeWeek, HOLIDAY_CAP) / 40 * 8 : 0;
    var holidayHours = holidayEligible ? Math.min(week, HOLIDAY_CAP) / 40 * 8 : 0;

    var baseWeek = Math.round(week * hourly);
    var nightWeek = over5 ? Math.round(nightHours * hourly * 0.5) : 0;
    var nightSkippedWeek = over5 ? 0 : Math.round(nightHours * hourly * 0.5);
    var holidayWeek = Math.round(holidayHours * hourly);
    var holidayLossWeek = absent ? Math.round(holidayHoursIfPresent * hourly) : 0;
    var grossWeek = baseWeek + nightWeek + holidayWeek;
    var grossMonth = Math.round(grossWeek * WEEKS_PER_MONTH);

    var is2027Plus = rate.year >= 2027;
    var npHiLtcRate = rate.insParts.np + rate.insParts.hi + rate.insParts.ltc;
    var eiRate = rate.insParts.ei;
    var baseInsStatus = week <= 0 ? 'none'
      : week < INS_WEEK_MIN_HOURS ? 'none'
      : week < HOLIDAY_MIN_HOURS ? 'check'
      : 'full';
    var eiEligible = is2027Plus
      ? (grossMonth >= EI_MONTH_MIN_PAY)
      : (baseInsStatus === 'full');
    var insRateApplied = (baseInsStatus === 'full' ? npHiLtcRate : 0) + (eiEligible ? eiRate : 0);
    var insStatus = baseInsStatus === 'full'
      ? (eiEligible ? 'full' : 'no_ei')
      : (eiEligible ? 'ei_only' : baseInsStatus);
    var d33 = Math.round(grossMonth * TAX33);
    var d22 = Math.round(grossMonth * TAX22);
    var dInsIfJoined = Math.round(grossMonth * rate.insTotal);
    var dEi = eiEligible ? Math.round(grossMonth * eiRate) : 0;
    var dIns = Math.round(grossMonth * insRateApplied);

    return {
      rate: rate,
      hourly: hourly, week: week, contractWeek: contractWeek, judgeWeek: judgeWeek,
      nightHours: nightHours, nightWasClamped: nightWasClamped,
      absence: absent, over5: over5,
      holidayReason: holidayReason, holidayEligible: holidayEligible,
      holidayHours: holidayHours, holidayHoursIfPresent: holidayHoursIfPresent,
      holidayLossWeek: holidayLossWeek,
      holidayLossMonth: Math.round(holidayLossWeek * WEEKS_PER_MONTH),
      baseWeek: baseWeek, nightWeek: nightWeek, nightSkippedWeek: nightSkippedWeek,
      holidayWeek: holidayWeek,
      grossWeek: grossWeek, grossMonth: grossMonth,
      realWage: week > 0 ? Math.round(grossWeek / week) : 0,
      insStatus: insStatus, baseInsStatus: baseInsStatus,
      eiEligible: eiEligible, insRateApplied: insRateApplied,
      d33: d33, d22: d22, dEi: dEi, dIns: dIns, dInsIfJoined: dInsIfJoined
    };
  }

  /* ── 요일별 교대 근무 (D6) ──────────────────────────────────────
     rows: 월~일 7개 [{ start:'22:00', end:'06:00', brk:30, nextDay:true }]
     돌려주는 값은 '실근무' 시간입니다. 소정근로시간이 아니므로
     주휴수당·4대보험 판정에 자동으로 넣지 않습니다. */
  var DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];

  function hmToMin(s) {
    if (typeof s !== 'string') return null;
    var m = /^(\d{1,2}):(\d{2})$/.exec(s.replace(/\s/g, ''));
    if (!m) return null;
    var h = Number(m[1]), mi = Number(m[2]);
    if (mi > 59 || h > 24 || (h === 24 && mi !== 0)) return null;
    return h * 60 + mi;
  }

  function minText(min) {
    min = Math.max(0, Math.round(min));
    var h = Math.floor(min / 60), m = min % 60;
    if (!h) return m + '분';
    return h + '시간' + (m ? ' ' + m + '분' : '');
  }

  function hmText(min) {
    min = Math.max(0, Math.round(min));
    var h = Math.floor(min / 60), m = min % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function shiftMsg(code, extra) {
    var base = {
      partial: '시작과 종료 시각을 모두 입력해 주세요.',
      invalid_time: '시각을 24시간 형식(HH:MM)으로 입력해 주세요.',
      same_time: '시작과 종료가 같습니다. 퇴근 시각을 다르게 입력해 주세요.',
      need_next_day: '종료가 시작보다 이릅니다. 다음 날 퇴근이면 ‘다음 날 퇴근’을 골라 주세요.',
      break_too_long: '휴게시간이 근무 구간보다 길거나 같습니다. 휴게시간을 줄여 주세요.'
    }[code] || '입력을 확인해 주세요.';
    return extra ? base + ' (' + extra + ')' : base;
  }

  /* 완전히 빈 행만 무시하고, 일부만 입력한 행은 오류로 돌려줍니다. */
  function parseShifts(rows) {
    rows = rows || [];
    var days = [], errors = [], warnings = [], total = 0, i, j;

    for (i = 0; i < 7; i++) {
      var r = rows[i] || {};
      var startRaw = (r.start == null ? '' : String(r.start)).trim();
      var endRaw = (r.end == null ? '' : String(r.end)).trim();
      var brk = Number(r.brk);
      brk = isFinite(brk) && brk > 0 ? Math.round(brk) : 0;
      var d = {
        day: i, name: DAY_NAMES[i], used: false,
        start: startRaw, end: endRaw, brk: brk, nextDay: !!r.nextDay,
        workMin: 0, countedMin: 0, excludedMin: 0,
        code: '', message: '', warn: '',
        sMin: null, eMin: null, durMin: 0, capEnd: null
      };

      if (!startRaw && !endRaw && !brk) { days.push(d); continue; }
      d.used = true;

      if (!startRaw || !endRaw) {
        d.code = 'partial'; d.message = shiftMsg('partial');
        errors.push(d); days.push(d); continue;
      }
      var s = hmToMin(startRaw), e = hmToMin(endRaw);
      if (s == null || e == null) {
        d.code = 'invalid_time'; d.message = shiftMsg('invalid_time');
        errors.push(d); days.push(d); continue;
      }
      if (s === e) {
        d.code = 'same_time'; d.message = shiftMsg('same_time');
        errors.push(d); days.push(d); continue;
      }
      var dur = e - s;
      if (dur < 0) {
        if (!d.nextDay) {
          d.code = 'need_next_day'; d.message = shiftMsg('need_next_day');
          errors.push(d); days.push(d); continue;
        }
        dur += 1440;
      }
      if (brk >= dur) {
        d.code = 'break_too_long';
        d.message = shiftMsg('break_too_long', '근무 구간 ' + minText(dur) + ', 휴게 ' + minText(brk));
        errors.push(d); days.push(d); continue;
      }

      d.sMin = s; d.eMin = e; d.durMin = dur;
      d.workMin = dur - brk;
      d.capEnd = s + dur;
      d.countedMin = d.workMin;

      /* 일 → 월 주 경계: 이번 주 합계에는 일요일 24:00까지만 넣습니다. */
      if (i === 6 && s + dur > 1440) {
        d.capEnd = 1440;
        d.countedMin = Math.max(0, (1440 - s) - brk);
        d.excludedMin = d.workMin - d.countedMin;
        d.warn = 'week_boundary';
        warnings.push({
          day: i, code: 'week_boundary',
          message: '일요일 근무가 월요일로 이어집니다. 이번 주 합계에는 24:00까지 ' + minText(d.countedMin) +
            '만 넣었습니다.' +
            (d.excludedMin > 0
              ? ' 남은 ' + minText(d.excludedMin) + '은 다음 주 월요일 행에 나눠 입력하세요.'
              : ' 계속 이어지는 시간은 다음 주 월요일 행에 입력하세요.')
        });
      }

      days.push(d);
    }

    /* 다른 요일과의 시간 겹침 — 늦게 시작한 행을 오류로 표시합니다. */
    for (i = 0; i < days.length; i++) {
      if (days[i].code || !days[i].used || days[i].countedMin <= 0) continue;
      var a0 = days[i].day * 1440 + days[i].sMin;
      var a1 = days[i].day * 1440 + days[i].capEnd;
      for (j = 0; j < days.length; j++) {
        if (i === j || days[j].code || !days[j].used || days[j].countedMin <= 0 || days[j].sMin == null) continue;
        var b0 = days[j].day * 1440 + days[j].sMin;
        var b1 = days[j].day * 1440 + days[j].capEnd;
        if (Math.max(a0, b0) < Math.min(a1, b1)) {
          /* 먼저 시작한 행에서 이미 표시되므로, 늦게 시작한 행에만 표시합니다. */
          if (a0 < b0) continue;
          days[i].code = 'overlap';
          days[i].message = DAY_NAMES[days[i].day] + '요일 ' + days[i].start + '~' + days[i].end +
            ' 근무가 ' + DAY_NAMES[days[j].day] + '요일 ' + days[j].start + '~' + days[j].end +
            ' 근무와 겹칩니다. 시간을 조정해 주세요.';
          errors.push(days[i]);
          break;
        }
      }
    }

    for (i = 0; i < days.length; i++) {
      if (!days[i].code) total += days[i].countedMin;
    }

    return {
      ok: errors.length === 0 && total > 0,
      empty: total <= 0,
      days: days, errors: errors, warnings: warnings,
      totalMin: total, totalText: minText(total), hours: total / 60
    };
  }

  /* 전날 시간 복사 — 시각·휴게만 복사하고, 같은 요일 중복·시간 겹침을 막습니다. */
  function copyShift(rows, fromDay, toDay) {
    rows = rows || [];
    var from = rows[fromDay] || {}, to = rows[toDay] || {};
    var fs = (from.start == null ? '' : String(from.start)).trim();
    var fe = (from.end == null ? '' : String(from.end)).trim();
    var fbrk = Number(from.brk) || 0;
    var ts = (to.start == null ? '' : String(to.start)).trim();
    var te = (to.end == null ? '' : String(to.end)).trim();
    var tbrk = Number(to.brk) || 0;

    if (!fs || !fe) {
      return { ok: false, code: 'empty_source', message: '복사할 전날 시간이 없습니다. 먼저 전날 시각을 입력하세요.' };
    }
    if (ts || te || tbrk) {
      return { ok: false, code: 'target_filled', message: DAY_NAMES[toDay] + '요일에 이미 입력된 값이 있습니다. 값을 지우고 다시 복사하세요.' };
    }
    var s = hmToMin(fs), e = hmToMin(fe);
    if (s == null || e == null) {
      return { ok: false, code: 'invalid_source', message: '전날 시각을 읽을 수 없습니다. 전날 시각을 먼저 고쳐 주세요.' };
    }
    if (s === e) {
      return { ok: false, code: 'same_source', message: '전날 시작과 종료가 같아 복사할 수 없습니다.' };
    }
    var nextDay = false;
    if (e < s) nextDay = true;

    var probe = [];
    for (var i = 0; i < 7; i++) probe.push(i === toDay ? {} : (rows[i] || {}));
    probe[toDay] = { start: fs, end: fe, brk: fbrk, nextDay: nextDay };

    var before = parseShifts(rows);
    var res = parseShifts(probe);
    if (res.errors.length > before.errors.length) {
      var fresh = null;
      for (var k = 0; k < res.errors.length; k++) {
        var e = res.errors[k], seen = false;
        for (var q = 0; q < before.errors.length; q++) {
          if (before.errors[q].day === e.day) { seen = true; break; }
        }
        if (!seen) { fresh = e; break; }
      }
      if (!fresh) fresh = res.errors[res.errors.length - 1];
      return { ok: false, code: fresh.code, message: fresh.message };
    }
    var day = res.days[toDay];
    if (day.code) return { ok: false, code: day.code, message: day.message };

    return { ok: true, start: fs, end: fe, brk: fbrk, nextDay: nextDay, workMin: day.workMin };
  }

  /* 실근무 합계를 시급으로 환산한 기본급 추정. 주휴·4대보험 판정 없음. */
  function shiftEstimate(totalMin, hourly) {
    var hours = Math.max(0, Number(totalMin) || 0) / 60;
    hourly = Math.max(0, Number(hourly) || 0);
    var baseWeek = Math.round(hours * hourly);
    var baseMonth = Math.round(baseWeek * WEEKS_PER_MONTH);
    var d33 = Math.round(baseMonth * TAX33);
    return {
      hours: hours, baseWeek: baseWeek, baseMonth: baseMonth,
      d33: d33, net33: baseMonth - d33
    };
  }

  return {
    WEEKS_PER_MONTH: WEEKS_PER_MONTH,
    TAX33: TAX33,
    TAX22: TAX22,
    HOLIDAY_MIN_HOURS: HOLIDAY_MIN_HOURS,
    HOLIDAY_CAP: HOLIDAY_CAP,
    INS_MONTH_MIN_HOURS: INS_MONTH_MIN_HOURS,
    INS_WEEK_MIN_HOURS: INS_WEEK_MIN_HOURS,
    EI_MONTH_MIN_PAY: EI_MONTH_MIN_PAY,
    RATES: RATES,
    rateFor: rateFor,
    rateStatusLabel: rateStatusLabel,
    compute: compute,
    todayKST: todayKST,
    DAY_NAMES: DAY_NAMES,
    hmToMin: hmToMin,
    minText: minText,
    hmText: hmText,
    parseShifts: parseShifts,
    copyShift: copyShift,
    shiftEstimate: shiftEstimate
  };
});
