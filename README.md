# 빈틈레이더

GenRank.com 개발·영상 공모전 2027 (개발 트랙) 출품작.
업종·지역별 AI 추천 진단(①)과 AI 추천 빈자리 지도(③)를 하나로 묶은 서비스입니다.

데이터 출처: GenRank.com (화면마다 측정 주와 함께 표기)

## 구성
- 프런트: Vite + React + TypeScript
- 서버: Cloudflare Pages Functions (Hono), API 키는 서버 환경변수로만 사용
- 캐시: Cloudflare Workers KV (TTL 7일)

## 실행
    npm install
    cp .dev.vars.example .dev.vars   # 키 입력
    npm run build && npm run preview

## AI 도구 사용 내역
- Claude (Anthropic): 기획, 코드 작성 보조. (사용 범위는 제출 전 구체적으로 갱신)
