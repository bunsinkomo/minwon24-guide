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
  var TAX33 = 0.033;             // 소득세 3% + 지방소득세 0.3%
  var HOLIDAY_MIN_HOURS = 15;    // 근로기준법 제18조③ — 4주 평균 1주 소정근로시간
  var HOLIDAY_CAP = 40;          // 통상근로자 주 40시간 가정
  var INS_MONTH_MIN_HOURS = 60;  // 국민연금·건강보험·고용보험 가입 기준(월 소정근로시간)
  var INS_WEEK_MIN_HOURS = INS_MONTH_MIN_HOURS / WEEKS_PER_MONTH; // 13.81시간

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
      ins: { np: 0.05, hi: 0.03595, ltc: 0.1390, ei: 0.009 },
      status: 'provisional',
      note: '국민연금 5.0%와 장기요양 0.9994%는 확정, 고용보험은 현행 0.9%로 계산했습니다. 고용보험 1.0%(정부안·2026-12-05 공포 미확인)가 확정되면 합계가 10.0947%가 됩니다.' }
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
    return rate.status === 'provisional' ? '확정 전' : '확정';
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

    var insStatus = week <= 0 ? 'none'
      : week < INS_WEEK_MIN_HOURS ? 'none'
      : week < HOLIDAY_MIN_HOURS ? 'check'
      : 'full';
    var d33 = Math.round(grossMonth * TAX33);
    var dInsIfJoined = Math.round(grossMonth * rate.insTotal);
    var dIns = insStatus === 'full' ? dInsIfJoined : 0;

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
      insStatus: insStatus, d33: d33, dIns: dIns, dInsIfJoined: dInsIfJoined
    };
  }

  return {
    WEEKS_PER_MONTH: WEEKS_PER_MONTH,
    TAX33: TAX33,
    HOLIDAY_MIN_HOURS: HOLIDAY_MIN_HOURS,
    HOLIDAY_CAP: HOLIDAY_CAP,
    INS_MONTH_MIN_HOURS: INS_MONTH_MIN_HOURS,
    INS_WEEK_MIN_HOURS: INS_WEEK_MIN_HOURS,
    RATES: RATES,
    rateFor: rateFor,
    rateStatusLabel: rateStatusLabel,
    compute: compute,
    todayKST: todayKST
  };
});
