# 민원24 가이드

24시간 무인민원발급기와 야간 민원 서류 발급에 관한 실용 안내 사이트입니다. 충남 13개 시·군과 경기 2개 시, 모두 15개 지역 16페이지입니다.
지자체 공식 안내와 공공데이터를 원문으로 확인해 작성하며, GitHub Pages로 무료 호스팅합니다.

- 배포 주소: https://bunsinkomo.github.io/minwon24-guide/
- 아산시: https://bunsinkomo.github.io/minwon24-guide/asan/
- 천안시: https://bunsinkomo.github.io/minwon24-guide/cheonan/
- 서산시: https://bunsinkomo.github.io/minwon24-guide/seosan/
- 당진시: https://bunsinkomo.github.io/minwon24-guide/dangjin/
- 공주시: https://bunsinkomo.github.io/minwon24-guide/gongju/
- 보령시: https://bunsinkomo.github.io/minwon24-guide/boryeong/
- 논산시: https://bunsinkomo.github.io/minwon24-guide/nonsan/
- 홍성군: https://bunsinkomo.github.io/minwon24-guide/hongseong/
- 예산군: https://bunsinkomo.github.io/minwon24-guide/yesan/
- 계룡시: https://bunsinkomo.github.io/minwon24-guide/gyeryong/
- 부여군: https://bunsinkomo.github.io/minwon24-guide/buyeo/
- 태안군: https://bunsinkomo.github.io/minwon24-guide/taean/
- 금산군: https://bunsinkomo.github.io/minwon24-guide/geumsan/
- 평택시: https://bunsinkomo.github.io/minwon24-guide/pyeongtaek/
- 안성시: https://bunsinkomo.github.io/minwon24-guide/anseong/

## 구성

```
index.html          전국 공통 안내 (수수료·사용법·지문인식·중단시간·FAQ) + 지역 목록
asan/index.html     충남 아산시 24시간 발급기 20대 + 운영시간
cheonan/index.html  충남 천안시 24시간 발급기 10개소 + 시간제 발급기
seosan/index.html   충남 서산시 24시간 발급기 20대 + 수수료 무료 안내
dangjin/index.html  충남 당진시 24시간 발급기 21대 + 터미널·농협·수수료
gongju/index.html   충남 공주시 24시간 발급기 18곳 + 수수료
boryeong/index.html 충남 보령시 365일 24시간 발급기 16곳 + 행복민원실 야간민원
nonsan/index.html   충남 논산시 24시간(연중무휴) 발급기 12곳 + 열린민원실
hongseong/index.html 충남 홍성군 24시간 옥외부스 10곳 + 면 지역 확대 계획
yesan/index.html    충남 예산군 24시간 발급기 15곳 + 무료 수수료
gyeryong/index.html 충남 계룡시 24시간 발급기 6곳 + 계룡대 발급기 주의
buyeo/index.html    충남 부여군 365일 24시간 발급기 18곳 + 등본 150원
taean/index.html    충남 태안군 24시간 발급기 2곳 + 등기 1,400원 현금
geumsan/index.html  충남 금산군 12곳 (24시간 없음) + 휴일 발급 불가 서류
pyeongtaek/index.html 경기 평택시 24시간 발급기 18곳 (정부24 자료)
anseong/index.html  경기 안성시 24시간 발급기 10대 + 법원 서류 중단 시간
assets/styles.css   공용 스타일
sitemap.xml, robots.txt, 404.html
```

## 데이터 출처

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
- 안성시청 「무인민원발급기 현황」 https://www.anseong.go.kr/portal/contents.do?mId=0202060100
- 정부24 무인민원발급안내 https://www.gov.kr/new_info/customer/AA090_CM010_No_man_popup.jsp
  (평택시는 시 홈페이지 표를 자동 수집할 수 없어 정부24에 등록된 행정안전부 자료를 기준으로 작성)
  (예산군은 군 페이지에 운영시간이 시청 옥외부스만 적혀 있어, 정부24에 등록된 발급기별 평일·주말 운영시간을 대조해 작성)

운영시간·수수료는 변경될 수 있습니다. 각 페이지 하단에 기준일을 표기합니다.

## 운영 원칙

- 유료 도메인, 유료 API, 광고(Adsense)는 사용하지 않습니다.
- 광고성 문구나 과장 없이, 확인된 사실만 표기합니다.
- 새 지역 페이지는 같은 형식(hero → 요약 → 24시간 표 → 운영시간 표 → 팁 → FAQ → 출처)으로 추가합니다.
- 확인되지 않은 장소·운영시간은 싣지 않고, 지자체 표에 값이 비어 있으면 그 사실을 표에 적습니다.
