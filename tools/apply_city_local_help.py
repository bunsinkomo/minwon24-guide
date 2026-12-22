#!/usr/bin/env python3
"""민원24 시·군 페이지 P1·P2 보강 — 일자리·복지 연락처 섹션(#local-help) + 클린 모드 life-tools.

AdSense 「주의 필요 — 가치가 별로 없는 콘텐츠」 대응 클린 모드 P1 (2026-12-21).
코줍 전수감사 보고서 §4·city-enrichment-data.json 의 공식 출처 검증 데이터(2026-12-21 확인)를
그대로 옮겨 적는다. 새로운 사실을 만들지 않는다.

P2 (2026-12-22): P1 10곳을 뺀 시·군 중 본문이 짧은 5곳(평택·청양·오산·당진·아산)을 같은 형식으로
보강한다. 값은 모두 2026-12-22 각 기관 공식 페이지에서 직접 확인했다(새로운 사실을 만들지 않는다).

1) 시·군 최약 10곳(P1: 계룡·태안·공주·홍성·금산·부여·안성·서산·보령·서천) + 5곳(P2: 평택·청양·오산·당진·아산)의
   `main .wrap` 안, '가기 전에 30초 확인' 뒤·FAQ 앞에 `section#local-help` 를 심는다.
   - 민원실 안내 섹션이 없는 공주·서산·안성만 민원실 행을 포함한다(기존 7곳은 중복 금지).
   - 목차(div.toc)에 '일자리·복지 연락처' 항목, 푸터 원문 출처에 공식 URL 을 추가한다.
2) 36개 시·군 페이지 `section.life-tools` 의 /deals/·/survey/ 카드 2장을 무료 정보 카드
   (/guides/minwon24-night-guide.html, /minwon24/)로 바꾸고 계산기 카드 1장은 유지한다.

    python3 tools/apply_city_local_help.py           # 적용(재실행해도 같은 결과)
    python3 tools/apply_city_local_help.py --check   # 하나라도 빠지면 종료 코드 1
"""
import html as html_lib
import io
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

CHUNGNAM_EMPLOYMENT = ("https://www.chungnam.go.kr/cnportal/main/contents.do?menuNo=500565")
WORK24_SEARCH = ("https://www.work24.go.kr/cm/c/d/0190/retrieveInstSrchLst.do"
                 "?currentPageNo=1&recordCountPerPage=500&tabNo=1")

CITIES = [
    "asan", "cheonan", "seosan", "dangjin", "gongju", "boryeong", "nonsan", "hongseong",
    "yesan", "gyeryong", "buyeo", "taean", "geumsan", "seocheon", "cheongyang",
    "pyeongtaek", "anseong", "osan", "hwaseong", "suwon", "yongin", "siheung", "gimpo",
    "bucheon", "anyang", "seongnam", "paju", "uijeongbu", "gwangmyeong", "gunpo",
    "uiwang", "hanam", "gwacheon", "guri", "namyangju", "yangju",
]

# slug: 제목·리드·표(기관 / 위치 / 전화 / 하는 일)·보충 문단·출처 각주·푸터 출처.
# 모든 값은 city-enrichment-data.json(2026-12-21 공식 페이지 확인)에서 옮겼다.
LOCAL_HELP = {
    "gyeryong": dict(
        title="계룡에서 일자리·가족·건강 상담이 필요할 때",
        lead="무인민원발급기로 서류를 떼는 것과 별개로, 실업급여·취업 상담은 관할 고용복지+센터, 가족·다문화·아이돌봄 상담은 가족센터, 건강·예방접종은 보건소가 맡습니다. 계룡시에는 고용복지+센터가 없어 논산고용복지+센터가 계룡시까지 관할합니다. 각 기관의 주소와 전화를 2026년 12월 21일 공식 안내에서 확인해 정리했습니다.",
        caption="계룡시 관할 고용·복지·보건 기관 (2026-12-21 확인)",
        rows=[
            ("논산고용복지+센터<br><span class=\"small\">관할 논산시·계룡시</span>",
             "충남 논산시 시민로210번길 14-8(내동)", "041-731-8600",
             "실업급여·국민취업지원제도·구직등록 상담"),
            ("계룡시 가족센터",
             "충남 계룡시 엄사면 번영5길 14 2층(계룡복합문화센터)", "042-551-1133",
             "가족상담·다문화가족 지원·가족 프로그램"),
            ("계룡시보건소",
             "충남 계룡시 장안로 54(금암동)", "042-840-3507",
             "일반진료(평일 09:00~16:00, 점심 12:00~13:00)·건강증진·예방접종"),
        ],
        extra="계룡시 지역화폐인 모바일 계룡사랑상품권은 결제금액의 10% 범위 안에서 캐시백이 쌓이고(특별할인 13% 범위는 별도 운영), 개인별 월 구매한도 50만 원·보유한도 100만 원이며 앱 ‘착(Chak)’에서 씁니다. 문의는 계룡시청 경제산업과 경제에너지팀 042-840-2495·2497입니다.",
        note="출처: 충청남도 누리집 「고용지원센터」·고용24 기관찾기, 계룡시 가족센터 오시는길, 계룡시보건소 이용안내, 계룡시청 「모바일 계룡사랑상품권」. 2026-12-21 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("충청남도 누리집 — 고용지원센터", CHUNGNAM_EMPLOYMENT),
            ("계룡시 가족센터 — 오시는길", "https://gyeryong.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
            ("계룡시보건소 — 이용안내", "https://gyeryong.go.kr/health/"),
            ("계룡시청 — 모바일 계룡사랑상품권", "https://www.gyeryong.go.kr/kr/html/sub05/05030502.html"),
        ],
    ),
    "taean": dict(
        title="태안에서 일자리·가족·응급 의료가 필요할 때",
        lead="태안군은 고용센터가 따로 없어 서산고용복지+센터가 태안군까지 맡습니다. 가족·다문화·아이돌봄 상담은 태안군 가족센터, 응급 진료는 태안군보건의료원 응급실(365일 24시간)에서 봅니다. 2026년 12월 21일 공식 안내에서 확인한 주소와 전화입니다.",
        caption="태안군 관할 고용·복지·의료 기관 (2026-12-21 확인)",
        rows=[
            ("서산고용복지+센터<br><span class=\"small\">관할 서산시·태안군</span>",
             "충남 서산시 호수공원1로 22, 5층(석남동)", "041-661-5600",
             "실업급여·국민취업지원제도·구직등록 상담"),
            ("태안군 가족센터",
             "충남 태안군 태안읍 백화로 181, B동 3층",
             "041-670-0198<br><span class=\"small\">아이돌봄 041-670-0109</span>",
             "가족지원·다문화가족 정착 지원·아이돌봄"),
            ("태안군보건의료원<br><span class=\"small\">24시간 응급실</span>",
             "충남 태안군 태안읍 서해로 1952-16",
             "대표 041-671-5300<br><span class=\"small\">응급실 041-671-5319</span>",
             "응급실 365일 24시간 · 외래 09:00~18:00(토요일은 응급실만)"),
        ],
        extra="위 발급기 표에 나오는 상례원(1층 로비) 무인민원발급기는 태안군보건의료원 건물 안에 있습니다. 토요일에는 외래 진료 없이 응급실만 열고 보건지소·진료소도 쉬므로, 주말에 진료가 필요하면 응급실을 이용해야 합니다.",
        note="출처: 충청남도 누리집 「고용지원센터」·고용24 기관찾기, 태안군청 「가족센터 소개」, 태안군청 「진료순서안내」·충남 24시간 응급의료기관 정보. 2026-12-21 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("충청남도 누리집 — 고용지원센터", CHUNGNAM_EMPLOYMENT),
            ("태안군청 — 가족센터 소개", "https://taean.go.kr/life/sub01_10_04.do"),
            ("태안군청 — 보건의료원 진료순서안내", "https://taean.go.kr/life/sub02_02_02.do"),
        ],
    ),
    "gongju": dict(
        title="공주시청 민원실과 일자리·가족 상담 연락처",
        lead="공주시 페이지에는 민원실 창구 안내가 따로 없어, 시청 종합민원실 이용시간과 함께 실업급여·가족·아이돌봄 상담을 맡는 기관을 2026년 12월 21일 공식 안내에서 확인해 정리했습니다.",
        caption="공주시 민원실·고용·가족 기관 (2026-12-21 확인)",
        rows=[
            ("공주시청 종합민원실",
             "충남 공주시 봉황로 1(공주시청 본관 1층)",
             "민원토지과 041-840-8205<br><span class=\"small\">대표 041-840-3800</span>",
             "평일 09:00~18:00(점심 12:00~13:00) · 매주 목요일 목요야간민원 18:00~19:30 — 통합민원창구 24종 발급·여권 신청/교부·민원안내"),
            ("공주고용복지+센터<br><span class=\"small\">관할 공주시</span>",
             "충남 공주시 번영1로 46, 4층(신관동)", "041-851-8501",
             "실업급여·국민취업지원제도·구직등록 상담"),
            ("공주시 가족센터",
             "충남 공주시 우금티로 753, 공주대 옥룡캠퍼스 유아교육관 2층",
             "041-853-0881<br><span class=\"small\">아이돌봄 041-856-0887</span>",
             "가족통합서비스·가족상담·다문화가족 지원·아이돌봄"),
        ],
        extra="여권 신청·교부나 인감증명처럼 창구에서만 되는 일은 평일 09:00~18:00이 기본이고, 목요일에는 18:00~19:30 목요야간민원으로 한 번 더 열립니다. 무인민원발급기는 창구 시간과 관계없이 위 표에 정리한 설치장소·운영시간대로 쓸 수 있습니다.",
        note="출처: 공주시청 「민원실 이용안내」·「목요 야간민원실 이용안내」, 충청남도 누리집 「고용지원센터」·고용24 기관찾기, 공주시 가족센터 오시는길. 2026-12-21 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("공주시청 — 민원실 이용안내", "https://www.gongju.go.kr/kr/sub01_01_02.do"),
            ("충청남도 누리집 — 고용지원센터", CHUNGNAM_EMPLOYMENT),
            ("공주시 가족센터 — 오시는 길", "https://gongju.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
        ],
    ),
    "hongseong": dict(
        title="홍성에서 일자리·가족 상담과 도청 여권 야간창구",
        lead="홍성군청 민원실은 위 표에서 다뤘고, 여기에는 군청 밖에서 쓸 수 있는 기관을 더했습니다. 실업급여·취업 상담은 보령고용복지+센터, 가족·다문화·아이돌봄 상담은 홍성군 가족센터, 여권 업무는 내포신도시 안 충청남도청 민원실이 맡습니다. 2026년 12월 21일 공식 안내 기준입니다.",
        caption="홍성군 관할 고용·가족 기관과 충남도청 민원실 (2026-12-21 확인)",
        rows=[
            ("보령고용복지+센터<br><span class=\"small\">관할 보령시·부여군·서천군·홍성군·청양군</span>",
             "충남 보령시 보령남로 26(명천동)<br><span class=\"small\">고용24 안내에는 보령남로 28</span>",
             "041-930-6200", "실업급여·국민취업지원제도·구직등록 상담"),
            ("홍성군 가족센터",
             "충남 홍성군 홍북읍 홍학로 48, 2층(내포신도시)",
             "041-634-7432<br><span class=\"small\">아이돌봄 041-631-7432</span>",
             "가족통합서비스·가족상담·다문화가족 지원·아이돌봄"),
            ("충청남도청 민원실(내포)<br><span class=\"small\">야간 여권민원실</span>",
             "충남 홍성군 홍북읍 충남대로 21, 본관 1층",
             "충남콜센터 041-120<br><span class=\"small\">여권민원 041-635-2354</span>",
             "평일 09:00~18:00 · 야간 여권민원실 매주 수요일 18:00~20:00(여권 신청접수·교부)"),
        ],
        extra="충남도청 야간 여권민원실은 매주 수요일 18:00~20:00에 여권 신청접수와 교부를 처리합니다. 도청 민원실 안 무인민원발급기는 평일 09:00~18:00에만 열고, 밤에는 위 표의 홍북읍 행정복지센터나 내포신도시 주민복합지원센터 옥외부스를 이용합니다.",
        note="출처: 충청남도 누리집 「고용지원센터」·고용24 기관찾기, 홍성군 가족센터 오시는길, 충청남도 누리집 「민원실 안내도」. 2026-12-21 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("충청남도 누리집 — 고용지원센터", CHUNGNAM_EMPLOYMENT),
            ("홍성군 가족센터 — 오시는 길", "https://hongseong.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
            ("충청남도 누리집 — 민원실 안내도", "http://chungnam.go.kr/cnportal/main/contents.do?menuNo=500503"),
        ],
    ),
    "geumsan": dict(
        title="금산에서 일자리·가족·건강 상담이 필요할 때",
        lead="금산군 안에는 고용센터가 없어 대전고용복지플러스센터가 금산군을 관할합니다. 실업급여·취업 상담, 가족·다문화 상담, 보건소 진료를 어디서 받는지 2026년 12월 21일 공식 안내에서 확인해 정리했습니다.",
        caption="금산군 관할 고용·가족·보건 기관 (2026-12-21 확인)",
        rows=[
            ("대전고용복지플러스센터<br><span class=\"small\">관할 금산군</span>",
             "대전광역시 서구 문정로 56(탄방동)", "042-480-6000",
             "실업급여·국민취업지원제도·구직등록 상담"),
            ("금산군 가족센터",
             "충남 금산군 금산읍 군청5길 35",
             "041-750-2927<br><span class=\"small\">상담 041-750-4188</span>",
             "가족통합서비스·가족상담·다문화가족 지원"),
            ("금산군 보건소",
             "충남 금산군 금산읍 금산로 1559(다락원)",
             "041-750-4301<br><span class=\"small\">접수실 041-750-4336~7</span>",
             "일반진료 월~금 09:00~18:00(점심 12:00~13:00) · 감기·만성질환 1차 진료와 투약 상담"),
        ],
        extra="금산군 보건소 일반진료는 월~금 09:00~18:00이고 점심 12:00~13:00에는 진료가 멈추며 주말·공휴일은 쉽니다. 대전고용복지플러스센터는 금산군 밖에 있으니 방문 전에 042-480-6000으로 상담 일정과 준비 서류를 먼저 확인하는 편이 헛걸음을 줄입니다.",
        note="출처: 충청남도 누리집 「고용지원센터」·고용24 기관찾기, 금산군 가족센터 오시는길, 금산군 보건소 「일반진료」·「찾아오시는길」. 2026-12-21 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("충청남도 누리집 — 고용지원센터", CHUNGNAM_EMPLOYMENT),
            ("금산군 가족센터 — 오시는 길", "https://geumsangun.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
            ("금산군 보건소 — 일반진료", "https://www.geumsan.go.kr/health/html/sub02/020101.html"),
        ],
    ),
    "buyeo": dict(
        title="부여에서 일자리·가족 상담과 지역화폐 굿뜨래페이",
        lead="부여군 관할 고용센터는 보령고용복지+센터이고, 가족·다문화·아이돌봄 상담은 부여군 가족센터가 맡습니다. 장을 볼 때 쓰는 부여군 지역화폐 굿뜨래페이의 적립 조건과 문의처도 함께 정리했습니다. 2026년 12월 21일 공식 안내 확인 기준입니다.",
        caption="부여군 관할 고용·가족 기관과 굿뜨래페이 (2026-12-21 확인)",
        rows=[
            ("보령고용복지+센터<br><span class=\"small\">관할 보령시·부여군·서천군·홍성군·청양군</span>",
             "충남 보령시 보령남로 26(명천동)<br><span class=\"small\">고용24 안내에는 보령남로 28</span>",
             "041-930-6200", "실업급여·국민취업지원제도·구직등록 상담"),
            ("부여군 가족센터",
             "충남 부여군 규암면 아름1로 64, 부여군 가족행복센터 내 1층",
             "041-830-2900<br><span class=\"small\">상담 041-830-2904</span>",
             "가족통합서비스·가족상담·다문화가족 통번역·아이돌봄"),
            ("굿뜨래페이(지역화폐)",
             "부여군청 경제교통과(부여읍 사비로 33)<br><span class=\"small\">민원실 배치도에 굿뜨래페이 창구 표시</span>",
             "고객센터 02-6225-3125",
             "충전 시 10% 적립(월 70만 원 한도)·발행일부터 5년 유효"),
        ],
        extra="굿뜨래페이는 모바일 앱과 NFC 카드로 쓸 수 있고 일부 업종·대형마트는 사용이 제한됩니다. 적립률과 한도는 예산에 따라 달라질 수 있으니 충전 전에 공식 홈페이지나 고객센터에서 조건을 확인하세요.",
        note="출처: 충청남도 누리집 「고용지원센터」·고용24 기관찾기, 부여군청 「가족센터」, 굿뜨래페이 공식 홈페이지·부여군청 「민원실 배치도」. 2026-12-21 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("충청남도 누리집 — 고용지원센터", CHUNGNAM_EMPLOYMENT),
            ("부여군청 — 가족센터", "https://www.buyeo.go.kr/kor/sub04_01_05_06.do"),
            ("굿뜨래페이 — 공식 홈페이지", "https://goodtraepay.buyeo.go.kr/home/"),
        ],
    ),
    "anseong": dict(
        title="안성시청 민원실과 일자리·가족 상담 연락처",
        lead="안성시 페이지에는 민원실 창구 안내가 따로 없어, 시청 민원실 이용시간과 함께 안성시 관할 고용·가족 기관을 2026년 12월 21일 공식 안내에서 확인해 정리했습니다.",
        caption="안성시 민원실·고용·가족 기관 (2026-12-21 확인)",
        rows=[
            ("안성시청 민원실",
             "경기도 안성시 시청길 25(봉산동)",
             "안성시민원상담콜센터<br>031-678-2114",
             "평일(월~금) 09:00~18:00 · 근무시간 외에는 당직실 연결"),
            ("안성고용복지+센터<br><span class=\"small\">관할 안성시</span>",
             "경기도 안성시 안성맞춤대로 984, 2층(도기동)<br><span class=\"small\">국민취업지원제도팀 별관: 장기로 131, 3층</span>",
             "031-686-1705", "실업급여·국민취업지원제도·구직등록 상담"),
            ("안성시 가족센터",
             "경기도 안성시 아양2로 37, 3층",
             "031-677-7191~2<br><span class=\"small\">상담 031-674-0636 · 아이돌봄 031-674-0130</span>",
             "가족통합서비스·가족상담·다문화가족 지원·아이돌봄"),
        ],
        extra="안성고용복지+센터는 본관(안성맞춤대로 984)과 국민취업지원제도팀이 있는 별관(장기로 131)이 떨어져 있으니 방문 전에 어느 건물인지 확인하세요. 안성시 가족센터는 일부 복지 안내에 옛 주소(산수유길 15, 3층)가 남아 있지만, 공식 오시는길 기준 주소는 아양2로 37, 3층입니다.",
        note="출처: 안성시청 「민원실안내」·「오시는길」, 고용24 기관찾기(안성고용센터), 안성시 가족센터 오시는길. 2026-12-21 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("안성시청 — 민원실안내", "https://www.anseong.go.kr/portal/contents.do?mId=0202010000"),
            ("고용24 — 안성고용센터", WORK24_SEARCH),
            ("안성시 가족센터 — 오시는 길", "https://anseong.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
        ],
    ),
    "seosan": dict(
        title="서산시청 민원실과 일자리·가족 상담 연락처",
        lead="서산시 페이지에는 민원실 창구 안내가 따로 없어, 시청 민원실 전화번호와 함께 서산시 관할 고용·가족 기관을 2026년 12월 21일 공식 안내에서 확인해 정리했습니다.",
        caption="서산시 민원실·고용·가족 기관 (2026-12-21 확인)",
        rows=[
            ("서산시청 민원실",
             "충남 서산시 관아문길 1(읍내동)",
             "민원통합발급 041-660-3105<br><span class=\"small\">여권 041-660-2725 · 민원봉사과 041-660-2243</span>",
             "평일 09:00~18:00 · 인감·주민등록 등초본·가족관계·여권·부동산 거래신고·지적민원"),
            ("서산고용복지+센터<br><span class=\"small\">관할 서산시·태안군</span>",
             "충남 서산시 호수공원1로 22, 5층(석남동)", "041-661-5600",
             "실업급여·국민취업지원제도·구직등록 상담"),
            ("서산시 가족센터",
             "충남 서산시 석림1로 85",
             "041-664-2710<br><span class=\"small\">상담 041-664-6023 · 아이돌봄 041-664-3077</span>",
             "가족통합서비스·가족상담·다문화가족 지원·아이돌봄"),
        ],
        extra="서산시청 민원실은 시청 본관에 있고, 위 24시간 발급기 표의 시청 발급기 2대는 가족관계·등기부등본까지 24시간 나옵니다. 인감증명·여권·부동산 거래신고처럼 창구에서만 되는 일은 평일 09:00~18:00에 처리합니다.",
        note="출처: 서산시청 「민원실안내」·「주요민원관련 전화번호」, 충청남도 누리집 「고용지원센터」·고용24 기관찾기, 서산시 가족센터 오시는길. 2026-12-21 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("서산시청 — 민원실안내", "https://www.seosan.go.kr/www/contents.do?key=1298"),
            ("충청남도 누리집 — 고용지원센터", CHUNGNAM_EMPLOYMENT),
            ("서산시 가족센터 — 오시는 길", "https://seosan.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
        ],
    ),
    "boryeong": dict(
        title="보령에서 일자리·가족 상담이 필요할 때",
        lead="보령시 관할 고용센터는 보령고용복지+센터이고, 가족·다문화·아이돌봄 상담은 보령시 가족센터가 맡습니다. 2026년 12월 21일 공식 안내에서 확인한 주소와 전화입니다.",
        caption="보령시 관할 고용·가족 기관 (2026-12-21 확인)",
        rows=[
            ("보령고용복지+센터<br><span class=\"small\">관할 보령시·부여군·서천군·홍성군·청양군</span>",
             "충남 보령시 보령남로 26(명천동)<br><span class=\"small\">고용24 안내에는 보령남로 28</span>",
             "041-930-6200", "실업급여·국민취업지원제도·구직등록 상담"),
            ("보령시 가족센터",
             "충남 보령시 명천로 37, 보령시가족센터 3층<br><span class=\"small\">보령시립도서관 뒤편</span>",
             "041-930-2810<br><span class=\"small\">상담 041-930-2820 · 아이돌봄 041-930-2816</span>",
             "가족통합서비스·가족상담·다문화가족 지원·아이돌봄 · 운영 09:00~18:00(휴게 12:00~13:00, 일요일 휴무)"),
        ],
        extra="위 발급기 표에 '고용복지센터(보령남로 28)'로 올라 있는 건물이 보령고용복지+센터입니다. 공식 출처마다 보령남로 26과 28이 섞여 있으니 처음 방문이라면 041-930-6200으로 위치를 한 번 확인하는 편이 확실합니다.",
        note="출처: 충청남도 누리집 「고용지원센터」·고용24 기관찾기, 보령시 가족센터 오시는길·보령시 공식블로그. 2026-12-21 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("충청남도 누리집 — 고용지원센터", CHUNGNAM_EMPLOYMENT),
            ("보령시 가족센터 — 오시는 길", "https://boryeong.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
        ],
    ),
    "seocheon": dict(
        title="서천에서 일자리·가족 상담이 필요할 때",
        lead="서천군 관할 고용센터는 보령고용복지+센터이고, 일반가정·다문화가족의 가족상담과 아이돌봄은 서천군 가족센터가 맡습니다. 여권 야간창구는 위 민원실 섹션에서 따로 다뤘고, 이 섹션은 2026년 12월 21일 공식 안내에서 확인한 주소와 전화입니다.",
        caption="서천군 관할 고용·가족 기관 (2026-12-21 확인)",
        rows=[
            ("보령고용복지+센터<br><span class=\"small\">관할 보령시·부여군·서천군·홍성군·청양군</span>",
             "충남 보령시 보령남로 26(명천동)<br><span class=\"small\">고용24 안내에는 보령남로 28</span>",
             "041-930-6200", "실업급여·국민취업지원제도·구직등록 상담"),
            ("서천군 가족센터",
             "충남 서천군 서천읍 서문로 38, 서천군가족누리센터 2층<br><span class=\"small\">서천군청 옆</span>",
             "041-953-1911·041-953-3808<br><span class=\"small\">가족상담 041-952-1910 · 아이돌봄 041-953-3660</span>",
             "일반가정·다문화가족 가족통합서비스·가족상담·아이돌봄"),
        ],
        extra="서천군에는 고용센터가 없어 보령고용복지+센터 하나가 보령시·부여군·서천군·홍성군·청양군 다섯 곳의 고용 상담을 함께 맡습니다. 실업급여 신청이나 구직등록 전에 041-930-6200으로 방문 예약과 준비물을 먼저 확인하면 좋습니다.",
        note="출처: 충청남도 누리집 「고용지원센터」·고용24 기관찾기, 서천군청 「서천군 가족센터」. 2026-12-21 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("충청남도 누리집 — 고용지원센터", CHUNGNAM_EMPLOYMENT),
            ("서천군청 — 서천군 가족센터", "https://www.seocheon.go.kr/kor/sub06_02_01_03.do"),
        ],
    ),
    "pyeongtaek": dict(
        title="평택에서 일자리·가족·건강 상담이 필요할 때",
        lead="평택시 페이지에는 민원실 창구 안내가 따로 없어, 시청 종합민원실 이용시간과 함께 평택시 관할 고용·가족·보건 기관을 2026년 12월 22일 공식 안내에서 확인해 정리했습니다.",
        caption="평택시 민원실·고용·가족·보건 기관 (2026-12-22 확인)",
        rows=[
            ("평택시청 종합민원실",
             "경기도 평택시 경기대로 245(비전동)",
             "민원상담 콜센터 031-8024-5000<br><span class=\"small\">통합민원발급 031-8024-2862~3·2867</span>",
             "평일 09:00~18:00(매주 목요일 18:00~20:00 야간민원) · 주민등록·인감·가족관계·여권·부동산 거래신고"),
            ("평택고용센터<br><span class=\"small\">평택고용복지+센터 · 관할 평택시</span>",
             "경기도 평택시 경기대로 1194, 장당프라자 2층(이충동)",
             "031-646-1205",
             "실업급여·국민취업지원제도·구직등록 상담"),
            ("평택시 가족센터",
             "경기도 평택시 서정로 295, 북부복지타운 1층",
             "031-615-3952<br><span class=\"small\">상담 031-647-3097 · 아이돌봄 031-692-7750</span>",
             "가족통합서비스·가족상담·다문화가족 지원·아이돌봄"),
            ("평택보건소<br><span class=\"small\">송탄보건소 031-8024-6615 · 안중보건지소 031-8024-8003</span>",
             "경기도 평택시 평택5로 56(비전동)<br><span class=\"small\">송탄보건소: 서정로 295(서정동)</span>",
             "031-8024-5559",
             "평일 09:00~18:00(점심 12:00~13:00) · 토·일·공휴일 휴무 · 일반진료·예방접종"),
        ],
        extra="평택고용센터는 경기대로 1194 장당프라자 2층에 있고, 1호선 서정리역에서 도보 15분 거리입니다. 주차장이 협소하니 대중교통을 이용하는 편이 낫습니다. 보건소는 평택보건소(평택5로 56)와 송탄보건소(서정로 295), 안중보건지소(안중읍 안현로서9길 24)로 나뉘어 있으니 가까운 곳을 골라 방문하세요.",
        note="출처: 평택시청 「종합민원실 안내」·「야간 민원서비스」, 고용노동부 평택지청 「평택고용센터 찾아오시는 길」, 평택시 가족센터 오시는길, 평택시 평택·송탄보건소 「보건소 안내」·「연혁」. 2026-12-22 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("평택시청 — 종합민원실 안내", "https://www.pyeongtaek.go.kr/pyeongtaek/contents.do?mid=0203010000"),
            ("평택시청 — 야간 민원서비스", "https://www.pyeongtaek.go.kr/pyeongtaek/contents.do?mid=0204050000"),
            ("고용노동부 평택지청 — 평택고용센터 오시는 길", "https://www.moel.go.kr/local/pyeongtaek/introduce/direction/list.do?gubun=2"),
            ("평택시 가족센터 — 오시는 길", "https://ptfc.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
            ("평택시 평택·송탄보건소 — 보건소 안내", "https://www.pyeongtaek.go.kr/health/main.do"),
        ],
    ),
    "cheongyang": dict(
        title="청양에서 일자리·가족 상담과 보건의료원 진료가 필요할 때",
        lead="청양군에는 고용센터가 없어 보령고용복지+센터가 보령시·부여군·서천군·홍성군·청양군을 함께 맡습니다. 가족·다문화 상담은 청양군 가족센터, 응급·외래 진료는 청양군 보건의료원에서 봅니다. 2026년 12월 22일 공식 안내에서 확인한 주소와 전화입니다.",
        caption="청양군 관할 고용·가족·보건 기관 (2026-12-22 확인)",
        rows=[
            ("보령고용복지+센터<br><span class=\"small\">관할 보령시·부여군·서천군·홍성군·청양군</span>",
             "충남 보령시 보령남로 26(명천동)<br><span class=\"small\">고용24 안내에는 보령남로 28</span>",
             "041-930-6200", "실업급여·국민취업지원제도·구직등록 상담"),
            ("청양군 가족센터",
             "충남 청양군 청양읍 문화예술로 150, 청양행복누리센터 C동 2층",
             "041-944-2333<br><span class=\"small\">상담 041-944-2335 · 아이돌봄 041-944-2334</span>",
             "가족통합서비스·가족상담·다문화가족 지원·아이돌봄"),
            ("청양군 보건의료원<br><span class=\"small\">24시간 응급실</span>",
             "충남 청양군 청양읍 칠갑산로7길 54",
             "041-940-4515",
             "응급실 24시간 연중 운영 · 내과·정형외과·소아청소년과·산부인과·안과·치과·한의과 등 외래 진료(외래 시간은 공지 확인)"),
        ],
        extra="청양군 가족센터는 청양읍 문화예술로 150 청양행복누리센터 C동 2층에 있습니다. 일부 기관 목록에는 옛 주소(칠갑산로9길 32 복지타운 2층)가 남아 있으니 처음 방문이라면 전화로 위치를 한 번 확인하세요. 보건의료원 응급실은 24시간 연중 운영하지만 외래 진료시간과 휴진일은 안내 공지에 따라 달라지므로 방문 전에 확인하는 편이 좋습니다.",
        note="출처: 충청남도 누리집 「고용지원센터」·고용24 기관찾기, 청양군 가족센터 오시는길, 청양군청 보건의료원 「인사말」·「찾아오시는길」. 2026-12-22 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("충청남도 누리집 — 고용지원센터", CHUNGNAM_EMPLOYMENT),
            ("청양군 가족센터 — 오시는 길", "https://cheongyang.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
            ("청양군청 보건의료원 — 찾아오시는 길", "https://www.cheongyang.go.kr/health/sub01_06.do"),
            ("청양군청 보건의료원 — 인사말", "https://www.cheongyang.go.kr/health/sub01_01.do"),
        ],
    ),
    "osan": dict(
        title="오산에서 일자리·가족·건강 상담이 필요할 때",
        lead="오산시 관할 고용센터는 오산고용센터이고, 가족·다문화·아이돌봄 상담은 오산시 가족센터, 진료와 예방접종은 오산시 보건소가 맡습니다. 2026년 12월 22일 공식 안내에서 확인한 주소와 전화입니다.",
        caption="오산시 관할 고용·가족·보건 기관 (2026-12-22 확인)",
        rows=[
            ("오산고용센터<br><span class=\"small\">관할 오산시</span>",
             "경기도 오산시 경기동로 51(오산동 34-5)",
             "031-8024-9805",
             "실업급여·국민취업지원제도·구직등록 상담"),
            ("오산시 가족센터",
             "경기도 오산시 청학로 80, 2층(궐동, 남촌동복합청사)",
             "031-372-1335<br><span class=\"small\">상담 031-378-9766 · 아이돌봄 031-378-9765</span>",
             "가족통합서비스·가족상담·다문화가족 지원·아이돌봄"),
            ("오산시 보건소",
             "경기도 오산시 경기동로 59(오산동 25)",
             "031-8036-6025~28<br><span class=\"small\">민원실 031-8036-6036</span>",
             "평일 09:00~18:00 · 접수 09:00~11:30, 13:00~17:30(점심 12:00~13:00) · 토·일·공휴일 휴무"),
        ],
        extra="오산고용센터(경기동로 51)와 오산시 보건소(경기동로 59)는 같은 도로를 따라 가까이 있어 한 번에 들를 수 있습니다. 보건소 진료·제증명 접수는 오전 11:30, 오후 17:30에 마감하고 토요일·공휴일은 쉽니다. 위 표의 보건소 발급기는 보건소 1층 접수창구 옆에 있습니다.",
        note="출처: 오산시청 「보건소 이용시간」·「찾아오시는길」, 고용24 기관찾기(오산고용센터), 오산시 가족센터 오시는길. 2026-12-22 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("오산시청 — 보건소 이용시간", "https://www.osan.go.kr/depart/contents.do?mId=0502070000"),
            ("오산시청 — 보건소 찾아오시는길", "https://www.osan.go.kr/depart/contents.do?mId=0502060000"),
            ("고용24 — 오산고용센터", WORK24_SEARCH),
            ("오산시 가족센터 — 오시는 길", "https://osan.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
        ],
    ),
    "dangjin": dict(
        title="당진에서 일자리·가족 상담과 수요 야간민원실",
        lead="당진시청 민원실은 시청1로 1에 있고, 고용·가족·보건 기관은 시청 주변과 당진중앙1로에 모여 있습니다. 당진고용복지센터는 국민취업지원제도와 취업알선만 맡고, 실업급여는 천안고용복지+센터가 처리합니다. 2026년 12월 22일 공식 안내에서 확인해 정리했습니다.",
        caption="당진시 민원실·고용·가족·보건 기관 (2026-12-22 확인)",
        rows=[
            ("당진시청 민원실",
             "충남 당진시 시청1로 1(수청동)",
             "민원콜센터 1522-3113<br><span class=\"small\">안내데스크 041-350-3441~3</span>",
             "평일 09:00~18:00 · 매주 수요일 18:00~20:00 수요 야간민원(사전예약제) — 여권·주민등록 등초본·인감·가족관계등록 등"),
            ("당진고용복지센터",
             "충남 당진시 당진중앙1로 59, 당진청년타운 나래 4층",
             "041-620-7456",
             "국민취업지원제도·취업알선만 담당(실업급여·외국인고용관리·기업지원 불가)"),
            ("천안고용복지+센터<br><span class=\"small\">관할 천안시·당진시·예산군</span>",
             "충남 천안시 서북구 동서대로 163, 충남타워 2~5층·9층(성정동)",
             "041-620-7400",
             "실업급여·국민취업지원제도·구직등록 상담"),
            ("당진시 가족센터",
             "충남 당진시 시청1로 38, 당진시종합복지타운 4층",
             "041-360-3200<br><span class=\"small\">상담 041-360-3205 · 아이돌봄 041-360-3214</span>",
             "가족통합서비스·가족상담·다문화가족 지원·아이돌봄"),
            ("당진시 보건소",
             "충남 당진시 서부로 56",
             "041-360-6004<br><span class=\"small\">민원실 041-360-6711~2</span>",
             "평일 09:00~18:00(주말·공휴일 휴무) · 내과·치과·한방 진료와 예방접종"),
        ],
        extra="당진고용복지센터는 규모가 작은 센터라 국민취업지원제도와 취업알선만 하고 실업급여 신청·외국인 고용관리·기업지원은 하지 않습니다. 실업급여나 직업훈련 상담이 필요하면 관할 천안고용복지+센터로 가야 합니다. 당진시청 민원실은 매주 수요일 18:00~20:00 수요 야간민원을 사전예약제로 운영하며, 예약과 문의는 041-350-3523·3528~9로 받습니다.",
        note="출처: 당진시청 「당진고용복지센터」·「민원처리창구 안내도」·「수요 야간민원 신청」·「보건소 안내」, 고용노동부 천안지청 「찾아오시는 길」, 당진시 가족센터 오시는길. 2026-12-22 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("당진시청 — 당진고용복지센터", "https://www.dangjin.go.kr/kor/sub05_01_03_04.do"),
            ("당진시청 — 민원처리창구 안내도", "https://www.dangjin.go.kr/kor/sub01_01_01_01.do"),
            ("당진시청 — 수요 야간민원 신청", "https://www.dangjin.go.kr/kor/sub01_01_01_05.do"),
            ("고용노동부 천안지청 — 찾아오시는 길(천안·아산고용센터)", "https://www.moel.go.kr/local/cheonan/introduce/direction/list.do?gubun=2"),
            ("당진시 가족센터 — 오시는 길", "https://dangjinfc.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
            ("당진시 보건소 — 보건소 안내", "https://www.dangjin.go.kr/health.do"),
        ],
    ),
    "asan": dict(
        title="아산시청 민원실과 일자리·가족·건강 상담 연락처",
        lead="아산시 페이지에는 민원실 창구 안내가 따로 없어, 시청 민원실 이용시간과 함께 아산고용센터·아산시 가족센터·아산시보건소를 2026년 12월 22일 공식 안내에서 확인해 정리했습니다.",
        caption="아산시 민원실·고용·가족·보건 기관 (2026-12-22 확인)",
        rows=[
            ("아산시청 민원실",
             "충남 아산시 시민로 456(온천동)",
             "아산시 콜센터 1422-42<br><span class=\"small\">여권 041-540-2809 · 가족관계 041-540-2258</span>",
             "평일 09:00~18:00(토·일·공휴일 휴무) · 가족관계등록·여권·제증명·건축물대장·지적공부·자동차 등록"),
            ("아산고용복지+센터<br><span class=\"small\">아산고용센터 · 관할 아산시</span>",
             "충남 아산시 배방로 5, 충무빌딩 7층(배방읍)<br><span class=\"small\">4층은 실업급여 설명회장·교육실</span>",
             "041-570-5500",
             "실업급여·국민취업지원제도·구직등록 상담"),
            ("아산시 가족센터",
             "충남 아산시 아산로 9-1, 1·2층(온천동, 온양원도심문화복합시설)",
             "041-548-9779",
             "가족통합서비스·가족상담·다문화가족 지원·통번역"),
            ("아산시보건소",
             "충남 아산시 번영로224번길 20(모종동)",
             "041-537-3450<br><span class=\"small\">시 콜센터 1422-42</span>",
             "평일 09:00~18:00(중식 12:00~13:00) · 토·일·공휴일 휴무 · 일반진료·예방접종"),
        ],
        extra="아산고용복지+센터는 2024년 12월 배방역 앞 충무빌딩으로 옮겼고, 4층에는 실업급여 설명회장·교육실, 7층에는 아산고용센터·실업급여창구·복지업무창구가 있습니다. 아산시 가족센터는 온양온천역에서 도보 12분 거리이고, 일부 기관 목록에 옛 주소(아산로 13)가 남아 있으니 공식 오시는길 기준인 아산로 9-1로 찾으세요.",
        note="출처: 아산시청 「민원실이용안내」·「아산시 가족센터」, 고용노동부 천안지청 「찾아오시는 길」, 아산시 가족센터 오시는길, 아산시보건소 홈페이지. 2026-12-22 확인. 운영시간·번호는 바뀔 수 있으니 방문 전에 전화로 한 번 더 확인하세요.",
        sources=[
            ("아산시청 — 민원실이용안내", "https://www.asan.go.kr/main/cms/?no=87"),
            ("아산시청 — 아산시 가족센터", "https://www.asan.go.kr/main/cms/?no=619"),
            ("고용노동부 천안지청 — 찾아오시는 길(천안·아산고용센터)", "https://www.moel.go.kr/local/cheonan/introduce/direction/list.do?gubun=2"),
            ("아산시 가족센터 — 오시는 길", "https://asan.familynet.or.kr/center/lay1/program/S295T315C321/center_info/view.do"),
            ("아산시보건소 — 홈페이지", "https://www.asan.go.kr/health/"),
        ],
    ),
}

TOC_LABEL = "일자리·복지 연락처"

# 36개 시·군 공통 클린 모드 life-tools — /deals/·/survey/ 카드를 무료 정보 카드 2장으로.
LIFE_TOOLS_CLEAN = """    <section class="life-tools" aria-labelledby="life-tools-h">
      <h2 id="life-tools-h">민원 서류와 함께 보면 좋은 안내</h2>
      <p class="section-lead">민원 서류를 떼러 온 김에, 밤·주말 발급기 이용 요령과 이번 달 급여 정산까지 같이 확인하세요.</p>
      <div class="region-links">
        <a class="region-card" href="/juhyu-calculator/">
          <h3>알바 급여·주휴수당 계산기</h3>
          <p>시급과 근무시간만 넣으면 주휴수당·야간가산과 3.3%·4대보험 공제 후 실수령액을 2026년 기준으로 계산합니다.</p>
          <span class="go">급여 계산해 보기 →</span>
        </a>
        <a class="region-card" href="/guides/minwon24-night-guide.html">
          <h3>무인민원발급기 24시간 총정리</h3>
          <p>법원 시스템 점검 시간, 서류별 발급시간, 밤·주말에 서류가 나오는 조건을 36개 시·군 표를 나란히 놓고 정리했습니다.</p>
          <span class="go">밤·주말 가이드 보기 →</span>
        </a>
        <a class="region-card" href="/minwon24/">
          <h3>무인민원발급기 공통 안내</h3>
          <p>수수료표, 발급되지 않는 서류, 지문인식 오류 대처법, 법원 서류 중단 시간처럼 모든 지역에 똑같이 적용되는 내용입니다.</p>
          <span class="go">공통 안내 보기 →</span>
        </a>
      </div>
      <p class="small" style="margin-top:12px">민원 서류를 떼면서 이번 달 급여·퇴직 정산이 궁금해지면 <a href="/net-pay-calculator/">4대보험 vs 3.3% 실수령액 비교 계산기</a>와 <a href="/severance-calculator/">퇴직금·미사용 연차수당 계산기</a>에서 2026년 기준으로 계산해 보세요.</p>
    </section>"""


def read(path):
    return io.open(os.path.join(ROOT, path), encoding="utf-8").read()


def write(path, text):
    io.open(os.path.join(ROOT, path), "w", encoding="utf-8").write(text)


def section_html(slug, d):
    rows = "\n".join(
        f"            <tr><td>{name}</td><td>{addr}</td><td>{phone}</td><td>{what}</td></tr>"
        for name, addr, phone, what in d["rows"]
    )
    return f"""    <section id="local-help" aria-labelledby="local-help-h">
      <h2 id="local-help-h">{d['title']}</h2>
      <p class="section-lead">{d['lead']}</p>
      <div class="table-wrap">
        <table>
          <caption>{d['caption']}</caption>
          <thead><tr><th scope="col">기관</th><th scope="col">위치</th><th scope="col">전화</th><th scope="col">하는 일</th></tr></thead>
          <tbody>
{rows}
          </tbody>
        </table>
      </div>
      <p>{d['extra']}</p>
      <p class="table-note">{d['note']}</p>
    </section>"""


def source_li(title, url):
    href = html_lib.escape(url, quote=True).replace("&amp;", "&amp;")
    return f'          <li><a href="{href}" rel="nofollow noopener" target="_blank">{title}</a></li>'


def apply_local_help(slug):
    path = f"{slug}/index.html"
    html = read(path)
    d = LOCAL_HELP[slug]
    block = section_html(slug, d)
    changed = False

    # 1) 본문 섹션 — 있으면 교체, 없으면 FAQ 앞(‘가기 전에 30초 확인’ 뒤)에 삽입
    m = re.search(r'[ \t]*<section id="local-help".*?</section>', html, re.S)
    if m:
        if m.group(0) != block:
            html = html[:m.start()] + block + html[m.end():]
            changed = True
    else:
        anchor = '    <section id="faq" class="faq">'
        if anchor not in html:
            raise SystemExit(f"{slug}: FAQ 앵커 없음")
        html = html.replace(anchor, block + "\n\n" + anchor, 1)
        changed = True

    # 2) 목차 항목 — #faq 앞에 넣는다(본문 순서와 같게)
    if 'href="#local-help"' not in html:
        toc_anchor = '<li><a href="#faq">'
        if toc_anchor not in html:
            raise SystemExit(f"{slug}: 목차 FAQ 항목 없음")
        html = html.replace(toc_anchor, f'<li><a href="#local-help">{TOC_LABEL}</a></li>\n        {toc_anchor}', 1)
        changed = True

    # 3) 푸터 원문 출처 — 없는 URL 만 추가
    for title, url in d["sources"]:
        if url in html or html_lib.escape(url, quote=True) in html:
            continue
        hm = html.find("<h2>원문 출처</h2>")
        if hm < 0:
            raise SystemExit(f"{slug}: 원문 출처 블록 없음")
        ul_start = html.find("<ul>", hm)
        ul_end = html.find("</ul>", ul_start)
        line_start = html.rfind("\n", 0, ul_end) + 1
        html = html[:line_start] + source_li(title, url) + "\n" + html[line_start:]
        changed = True

    if changed:
        write(path, html)
    return changed


def apply_life_tools():
    changed = []
    for slug in CITIES:
        path = f"{slug}/index.html"
        html = read(path)
        m = re.search(r'[ \t]*<section class="life-tools".*?</section>', html, re.S)
        if not m:
            raise SystemExit(f"{slug}: life-tools 섹션 없음")
        if m.group(0) != LIFE_TOOLS_CLEAN:
            html = html[:m.start()] + LIFE_TOOLS_CLEAN + html[m.end():]
            write(path, html)
            changed.append(slug)
    return changed


def check():
    bad = []
    for slug, d in LOCAL_HELP.items():
        html = read(f"{slug}/index.html")
        if html.count('id="local-help"') != 1:
            bad.append(f"{slug}: #local-help 섹션 없음/중복")
        if 'href="#local-help"' not in html:
            bad.append(f"{slug}: 목차에 #local-help 없음")
        for title, url in d["sources"]:
            if url not in html and html_lib.escape(url, quote=True) not in html:
                bad.append(f"{slug}: 푸터 출처 누락 {url[:60]}")
        if "가족센터" not in html or ("고용복지" not in html and "고용센터" not in html):
            bad.append(f"{slug}: 고용·복지 연락처 문구 누락")
        if slug in ("gongju", "anseong", "seosan", "pyeongtaek", "dangjin", "asan"):
            if 'id="office"' in html:
                bad.append(f"{slug}: 기존 민원실 섹션과 중복")
        else:
            if 'id="office"' not in html:
                bad.append(f"{slug}: 기존 민원실 섹션 없음")
    for slug in CITIES:
        html = read(f"{slug}/index.html")
        m = re.search(r'<section class="life-tools".*?</section>', html, re.S)
        if not m:
            bad.append(f"{slug}: life-tools 없음")
            continue
        block = m.group(0)
        if "/deals/" in block or "/survey/" in block:
            bad.append(f"{slug}: life-tools 에 상업 카드 남음")
        if "/juhyu-calculator/" not in block:
            bad.append(f"{slug}: life-tools 계산기 카드 누락")
        if "/guides/minwon24-night-guide.html" not in block or "/minwon24/" not in block:
            bad.append(f"{slug}: life-tools 무료 정보 카드 누락")
    if bad:
        print("\n".join(" - " + b for b in bad))
        print("P1 보강 검사: 문제", len(bad), "건")
        return 1
    print(f"P1·P2 보강 검사: 통과 (#local-help {len(LOCAL_HELP)}곳 · 클린 life-tools {len(CITIES)}곳)")
    return 0


def main():
    if "--check" in sys.argv:
        sys.exit(check())
    n = 0
    for slug in LOCAL_HELP:
        if apply_local_help(slug):
            n += 1
            print(f"{slug}: #local-help 적용")
    life = apply_life_tools()
    print(f"local-help 갱신 {n}곳 · life-tools 클린 교체 {len(life)}곳")
    sys.exit(check())


if __name__ == "__main__":
    main()
