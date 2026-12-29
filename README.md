# 한나절

여러 AI가 이번 측정에서 함께 추천한 카페·식당·온천으로 짠 하루 코스. 지역(국내 75곳·일본 155곳)을 고르면 시간대 칸마다 장소를 고르고, 이동 거리가 짧은 조합으로 순서를 정해 지도 경로 링크와 캘린더 파일(.ics)을 만듭니다.

데이터 출처: GenRank.com (화면마다 측정 주와 원 페이지 링크를 표기)

## 동작
1. GenRank에서 지역×업종 질문 결과를 받아 AI별 답에 나온 장소를 모읍니다. 여러 AI가 함께 추천한 곳이 앞섭니다.
2. 칸(카페 → 점심 → 온천 → 오후 카페 → 저녁)마다 상위 3곳을 후보로 둡니다.
3. 후보의 위치를 구글 Places 텍스트 검색으로 한 번 조회해(ID·좌표만) 7일간 저장합니다.
4. 칸 순서를 지키는 조합 중 직선거리 합계가 짧은 것을 고릅니다. 언급한 AI가 한 종 적은 후보는 2km 이동과 같은 비용으로 셉니다. 실제 도로·대중교통 경로가 아니라 직선거리입니다.
5. 구글 지도 링크(키 불필요)와 .ics를 만듭니다.

AI 추천을 품질·판매 순위처럼 표현하지 않으며, 모델별 비교 화면은 없습니다.

## 쓰는 API
GenRank API v2 (`https://www.genrank.com/api/v2`, 서버에서만 Bearer 키 사용)
- `GET /regions?language=ko|ja`
- `GET /questions/{slug}/results?language=ko|ja` (슬러그: `places-cafes--busan`, `places-bathhouses--jp-akita` 형식)

추가 API
- Google Places API (New) Place Details `businessStatus`: 고른 곳이 휴업·폐업인지 열 때마다 확인(저장하지 않음, 하루 150건 상한 `STATUS_DAILY_LIMIT`)
- [Open-Meteo](https://open-meteo.com/) 일별 예보(CC BY 4.0): 비 확률 60% 이상이면 이동이 짧은 조합을 우선(온천·사우나 데이터가 있는 지역은 함께 넣음, 현재는 일본)
- 한국관광공사 TourAPI(국내): `searchFestival2`, `locationBasedList2`로 날짜·위치에 맞는 행사와 볼거리 표시 (`TOUR_API_KEY`)

GenRank의 `cells_4w`(4주 누적)로 "이번 주에 처음 나옴/4주 답 중 몇 개"를, 응답의 인용 글을 "AI가 답하며 근거로 본 글"로 보여줍니다.

Google Places API (New)
- `POST https://places.googleapis.com/v1/places:searchText` (필드 마스크 `places.id,places.location`)
- 지도 링크는 Maps URLs(키 불필요). 지도 화면은 직접 그리지 않습니다.

## 서버·저장
- Cloudflare Pages Functions + Hono JSX 서버 렌더링(첫 HTML에 내용 포함). 브라우저 쪽 스크립트 없음.
- Workers KV에 GenRank 응답 요약(7일마다 갱신, 실패하면 최대 8주 지난 저장분을 측정 주와 함께 표시)과 장소 ID·좌표(7일)를 저장합니다. 저장소에는 데이터 파일을 넣지 않습니다.
- KV 무료 쓰기 한도(하루 1,000건)를 아끼려고 칸 단위로 묶어 저장하고, 저장에 실패해도 화면은 그대로 나옵니다. 검색 로봇에게는 저장된 값만 보여줍니다.
- 과금될 수 있는 구글 호출은 하루 상한을 KV로 셉니다(`GOOGLE_DAILY_LIMIT` 120, `STATUS_DAILY_LIMIT` 150). 셀 수 없으면 호출하지 않고 거리 미반영 코스로 대체합니다. GenRank는 키 자체의 한도를 따릅니다.
- API 키는 서버 환경변수에만 있고 화면·응답·저장소에 나오지 않습니다.

## 주소
- `/`, `/jp`: 지도(가능한 곳은 색, 없는 곳은 회색)와 지역 목록
- `/map/kr/{시도}`, `/map/jp-area/{권역}`, `/map/jp/{현}`: 확대 지도·도시 목록
- `/kr/{지역}`, `/jp/{지역}`: 코스 (`?plan=half|full&spa=0|1&d=YYYY-MM-DD`)
- `/ics/{kr|jp}/{지역}.ics`: 캘린더 파일
- `/sitemap.xml`, `/robots.txt`

## 지도 경계 데이터
- 한국: 통계청 SGIS(공공누리 제1유형), [vuski/admdongkor](https://github.com/vuski/admdongkor) ver20260201 (CC BY 4.0)
- 일본: 地球地図日本, [dataofjapan/land](https://github.com/dataofjapan/land)
- `scripts/build-maps.py`가 단순화해 `functions/_lib/geo.json`을 만듭니다. 일부 먼 섬은 생략합니다.

## 실행
    npm install
    cp .dev.vars.example .dev.vars   # GENRANK_API_KEY, GOOGLE_MAPS_API_KEY, TOUR_API_KEY 입력
    npm run dev                      # http://localhost:8788
    npm test                         # 코스 엔진·링크·캘린더 단위 테스트
    npm run typecheck

배포 전: `npx wrangler kv namespace create CACHE` 후 `wrangler.toml`의 `[[kv_namespaces]]`에 id를 채우고, Pages 환경변수에 세 키를 등록합니다.

## AI 도구 사용 내역
- Claude (Anthropic): 기획, 코드 작성 보조. 코드는 제출자가 검토·실행하며 서비스 안에서 AI 모델을 호출하지 않습니다.
