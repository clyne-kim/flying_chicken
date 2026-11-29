# flying_chicken

플라잉치킨 — 엄마닭을 벽에 튕겨 알까지 날려 보내는 세로형 모바일 물리 퍼즐 게임

## 플레이
- 웹 빌드 (main 자동 배포): https://clyne-kim.github.io/flying_chicken/

## 문서
- [기획서 (GDD)](docs/GDD.md)

## 기술 스택
Phaser 4 · TypeScript · Vite · Vitest · ESLint (모바일 배포는 Capacitor 예정)

## 개발
요구사항: Node.js 22 이상

```bash
npm install
npm run dev        # 개발 서버 (http://localhost:5173)
npm run build      # 타입 검사 + 프로덕션 빌드 (dist/)
npm run preview    # 빌드 결과 미리보기
npm test           # 단위 테스트
npm run lint       # 린트
npm run typecheck  # 타입 검사
```

## 구조
```
src/
  main.ts          # Phaser 게임 설정 (720×1560 세로, FIT 스케일)
  config.ts        # 해상도, 색 팔레트 (GDD 8.3)
  core/            # Phaser에 의존하지 않는 순수 로직 (반사 계산 등, 테스트 대상)
  scenes/          # Phaser 씬
tests/             # Vitest 단위 테스트
```
