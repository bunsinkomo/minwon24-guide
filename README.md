# bykosh.com

bykosh에서 만들고 운영하는 개인 프로젝트 허브입니다. 게임·생활 도구·디지털 템플릿을 한 도메인에 모았고, GitHub Pages로 호스팅합니다.

무인민원발급기 안내는 충남 15개 시·군과 경기 14개 시, 모두 29개 지역을 다룹니다.

- 허브: https://bykosh.com/
- 밤길 10km: https://bykosh.com/night/
- 무인도 생존 시뮬레이터: https://bykosh.com/island/ (영문 https://bykosh.com/island/en/)
- 5천만 분의 1 · 한국인 인생 시뮬레이터: https://bykosh.com/korea-life/
- 2126 · AI·기후위기 미래 100년: https://bykosh.com/2126/ (한국어/English)
- 알바 급여·주휴수당 계산기: https://bykosh.com/juhyu-calculator/
- 무인민원발급기 안내: https://bykosh.com/minwon24/
- 공략·생활 가이드: https://bykosh.com/guides/

## 구성

```
index.html            프로젝트 허브 (게임·도구·템플릿 소개와 바로가기)
night/index.html      밤길 10km · 좌우 선택 생존 워킹 (단일 파일 게임)
night/og.png          밤길 10km 공유 이미지
island/               무인도 생존 시뮬레이터 (한국어, /en/ 영문)
korea-life/index.html 5천만 분의 1 · 한국인 인생 시뮬레이터 (단일 파일 게임)
korea-life/og.png     5천만 분의 1 공유 이미지
2126/index.html       2126 · AI·기후위기 미래 100년 (단일 파일, 한국어/English)
2126/og.png           2126 공유 이미지
juhyu-calculator/     알바 급여·주휴수당 계산기
juhyu/index.html      /juhyu/ → /juhyu-calculator/ 리디렉션 (noindex)
minwon24/index.html   무인민원발급기 공통 안내 (수수료·사용법·지문인식·중단시간·FAQ)
asan/index.html       충남 아산시 24시간 발급기 20대 + 운영시간
cheonan/index.html    충남 천안시 24시간 발급기 10개소 + 시간제 발급기
seosan/index.html     충남 서산시 24시간 발급기 20대 + 수수료 무료 안내
dangjin/index.html    충남 당진시 24시간 발급기 21대 + 터미널·농협·수수료
gongju/index.html     충남 공주시 24시간 발급기 18곳 + 수수료
boryeong/index.html   충남 보령시 365일 24시간 발급기 16곳 + 행복민원실 야간민원
nonsan/index.html     충남 논산시 24시간(연중무휴) 발급기 12곳 + 열린민원실
hongseong/index.html  충남 홍성군 24시간 옥외부스 10곳 + 면 지역 확대 계획
yesan/index.html      충남 예산군 24시간 발급기 15곳 + 무료 수수료
gyeryong/index.html   충남 계룡시 24시간 발급기 6곳 + 계룡대 발급기 주의
buyeo/index.html      충남 부여군 365일 24시간 발급기 18곳 + 등본 150원
taean/index.html      충남 태안군 24시간 발급기 2곳 + 등기 1,400원 현금
geumsan/index.html    충남 금산군 12곳 (24시간 없음) + 휴일 발급 불가 서류
seocheon/index.html   충남 서천군 24시간 발급기 5곳 (11곳 중) + 서류별 발급시간
cheongyang/index.html 충남 청양군 24시간 발급기 1곳 (16곳 중) + 농협·금융기관 5곳
pyeongtaek/index.html 경기 평택시 24시간 발급기 18곳 (정부24 자료)
anseong/index.html    경기 안성시 24시간 발급기 10대 + 법원 서류 중단 시간
osan/index.html       경기 오산시 24시간 발급기 13곳 (20곳 중) + 등기부등본 9곳
hwaseong/index.html   경기 화성시 연중 24시간 발급기 44곳 (98대 중, 4개 구별)
suwon/index.html      경기 수원시 연중 24시간 발급기 13대 (88대 중) + 등기부등본 7대·전면 무료
yongin/index.html     경기 용인시 24시간 발급기 9대 + 07:00~23:00 40대·등기부등본 6대
pickle-room/          내부 작업용 웹 채팅방 (noindex, 허브에 노출하지 않음)
assets/styles.css     민원24 가이드 공용 스타일
guides/index.html      가이드 목록(게임 공략·생활 계산 3종)
tools/check_site.py    배포 전 검수 스크립트(링크·사이트맵·모바일·콘솔)
sitemap.xml, robots.txt, 404.html, CNAME
```

## 민원24 가이드 데이터 출처

- 아산시청 「무인민원발급기이용」 https://asan.go.kr/main/cms/?no=99
- 천안시청 「무인민원발급기 이용안내」 https://www.cheonan.go.kr/kor/sub01_01_04.do
- 서산시청 「무인민원발급기 설치현황」 https://www.seosan.go.kr/www/contents.do?key=3226
- 당진시청 「무인민원발급기 현황」 https://www.dangjin.go.kr/kor/sub01_01_02_03.do
- 공주시청 「무인민원발급」 https://www.gongju.go.kr/kr/sub01_02_02.do
- 보령시청 「무인민원발급기현황」 https://www.brcn.go.kr/kor/sub03_03_06.do
- 논산시청 「무인민원발급」 http://www.nonsan.go.kr/kor/html/sub01/010202.html
- 홍성군청 「무인민원발급기」 http://hongseong.go.kr/kor/sub02_0402.do
- 예산군청 「무인민원발급기」 https://yesan.go.kr/kor/sub01_02_03.do
- 계룡시청 「무인민원발급기 안내」 https://www.gyeryong.go.kr/kr/html/sub01/010503.html
- 부여군청 「무인민원발급기 안내」 https://buyeo.go.kr/html/kr/minwon/minwon_020505.html
- 태안군청 「무인민원발급안내」 https://www.taean.go.kr/kor/sub01_01_01_04.do
- 금산군청 「무인민원발급기」 https://www.geumsan.go.kr/kr/html/sub01/010106.html
- 서천군청 「무인민원발급안내」 https://www.seocheon.go.kr/kor/sub01_01_02.do
- 서천군청 「읍면 민원안내」 https://www.seocheon.go.kr/kor/sub05_11_02.do
- 청양군청 「무인민원발급기」 https://www.cheongyang.go.kr/kor/sub02_03_03.do
- 청양군청 「민원실 이용안내」 https://www.cheongyang.go.kr/kor/sub02_01_01.do
- 안성시청 「무인민원발급기 현황」 https://www.anseong.go.kr/portal/contents.do?mId=0202060100
- 오산시청 「무인민원발급기 안내」 https://www.osan.go.kr/portal/contents.do?mId=0102010000
- 화성특례시청 「무인민원발급기」 https://www.hscity.go.kr/www/minwon/minwonGnrlzInfo/mnlssCvplInfo.jsp
- 수원시청 「무인민원발급기」 https://www.suwon.go.kr/sw-www/www01/www01-04/www01-04-02.jsp
- 용인시청 「무인민원발급기」 http://yongin.go.kr/home/cvIf/cvIfTotal/cvIfTotal02.jsp
- 기흥구청 「무인민원발급기안내」 https://www.giheunggu.go.kr/_lmth/02_min/min_0501.asp
- 화성특례시청 동탄구청 「무인민원발급기」 https://www.hscity.go.kr/dongtan/dtMinwon/dtMwMnlssCvplInfo.jsp
- 파주시청 「무인민원발급」 https://www.paju.go.kr/www/petition/petition_01/petition_01_04.jsp
- 의정부시청 「무인민원발급」 https://www.ui4u.go.kr/portal/contents.do?mId=0201060000
- 광명시청 「무인민원발급창구 설치현황」 https://www.gm.go.kr/pt/complaint/manless_issue/PTMN020.jsp
- 광명시청 「발급 받을 수 있는 증명」 https://www.gm.go.kr/pt/complaint/manless_issue/PTMN021.jsp
- 정부24 무인민원발급안내 https://www.gov.kr/new_info/customer/AA090_CM010_No_man_popup.jsp
  (평택시는 시 홈페이지 표를 자동 수집할 수 없어 정부24에 등록된 행정안전부 자료를 기준으로 작성)
  (예산군은 군 페이지에 운영시간이 시청 옥외부스만 적혀 있어, 정부24에 등록된 발급기별 평일·주말 운영시간을 대조해 작성)
  (서천군은 「무인민원발급안내」와 「읍면 민원안내」의 운영시간이 달라 「무인민원발급안내」 기준으로 작성, 각 페이지에 차이를 밝힘)
  (청양군은 군 표와 행안부 공공데이터의 면사무소·금융기관 운영시간이 달라 군 표 기준으로 작성, 각 페이지에 차이를 밝힘)
  (오산시는 시 표에 설치장소만 있고 주소가 없어, 주소는 정부24·행안부 무인민원발급기 설치정보와 대조해 적음. 청호휴먼시아아파트는 시 표 24시간·행안부 자료 평일 09:00~18:00으로 달라 각주 처리)
  (화성특례시는 2026년 8월 기준 설치 현황 98대를 그대로 옮겼고, 행안부 공공데이터(91대)와 대수가 달라 각 페이지에 밝힘. 2026년 2월 4개 구청 개청으로 주소에 구가 포함됨)
  (수원시는 시 표 88대(수정일 2026-12-04)를 기준으로 했고, 행안부 설치정보를 모은 목록(83~85대)과 대수가 달라 각 페이지에 밝힘. 역·터미널 발급기 운영시간은 시 표(05:30~24:00)와 공공데이터(06:00~22:00 등)가 달라 시 표 기준)
  (용인시는 시 표 59대를 기준으로 했고, 공공데이터 57대와 대수가 달라 각 페이지에 밝힘. 마북동은 시 표 07:00~23:00·기흥구청 페이지 24시간으로 달라 '방문 전 확인'으로 표기. 등기부등본 수수료는 시 표 1,400원·기흥구청 페이지 1,000원)

  (파주시는 시 표 45곳·정부24 44곳으로 대수가 달라 각 페이지에 밝힘. 한울도서관·GTX운정중앙역은 시 표에만 등록. 2026-01-01부터 등기부등본을 뺀 수수료 무료)
  (의정부시는 정부24 36곳을 기준으로 하고 시 표의 옥외 24시간 안내와 대조. 2026-02-23부터 수수료 전면 무료, 등기만 1,000원)
  (광명시는 시 표 35개소 40대(2026-10)와 정부24 40곳을 대조. 철산2동·광명6동은 시 표 24시간·정부24 평일 09:00~18:00로 달라 각 페이지에 밝힘. 등기만 1,000원)

운영시간·수수료는 변경될 수 있습니다. 각 페이지 하단에 기준일을 표기합니다.

## 배포 전 검수

```bash
python3 tools/check_site.py            # 정적: 사이트맵↔파일, 내부 링크, canonical, noindex, GA4
python3 tools/check_site.py --live     # + 사이트맵 URL 라이브 HTTP 200
python3 tools/check_site.py --mobile   # + Playwright 375·320px 가로 오버플로·콘솔 에러
```

문제가 있으면 종료 코드 1로 끝나므로 배포 전 게이트로 쓸 수 있습니다. `--paths`로
페이지를 좁힐 수 있습니다(예: `--paths /,/deals/,/demo/kmarketing7/`).

## 운영 원칙

- 광고성 문구나 과장 없이, 확인된 사실만 표기합니다.
- 민원24 가이드의 새 지역 페이지는 같은 형식(hero → 요약 → 24시간 표 → 운영시간 표 → 팁 → FAQ → 출처)으로 추가합니다.
- 확인되지 않은 장소·운영시간은 싣지 않고, 지자체 표에 값이 비어 있으면 그 사실을 표에 적습니다.
- 허브에는 공개 프로젝트만 노출하고, 내부 작업용 `/pickle-room/`은 노출하지 않습니다.
