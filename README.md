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

## M1 튜닝 (URL 파라미터)
플레이하며 감속과 튕김 횟수를 조정하기 위한 파라미터입니다. 예: `?speed=2400&decay=0.4&min=600&n=3`

| 파라미터 | 의미 | 기본값 |
|---|---|---|
| `speed` | 발사 속도 (px/s) | 2200 |
| `decay` | 감속 계수 (1/s) | 0.55 |
| `min` | 최저 속도 (px/s, 이 아래로 줄지 않음) | 520 |
| `n` | 모든 스테이지의 튕김 횟수 N 덮어쓰기 (최대 5) | 스테이지별 |
| `stage` | 시작 스테이지 번호 | 1 |
| `theme` | `light` · `dark` · `system` 테마 강제 (저장하지 않음) | OS 설정 |

## 스테이지 데이터 · 검증
- 스테이지는 `src/stages/stages.json`에 있습니다 (좌표는 논리 해상도 720×1560 기준).
- `npm run validate:stages`: 모든 스테이지 자동 검증 (최소 튕김 = 설계값, 1발 클리어 가능, 직선 명중 불가, 옥수수 필수 여부, 울타리 2발 해법, 기믹 등장 순서)
- `LEVEL_LAB=candidates.json npm run level:lab`: 후보 스테이지를 분석해 `candidates.out.json`에 최소 튕김과 대표 해법 경로를 저장 (레벨 디자인용)

## 구조
```
src/
  main.ts          # Phaser 게임 설정 (720×1560 세로, FIT 스케일)
  config.ts        # 해상도, 테마와 무관한 색 (캐릭터 · 기믹, GDD 8.3)
  theme.ts         # 라이트/다크 팔레트, OS 설정 따라가기 (GDD 8.3.1)
  core/            # Phaser에 의존하지 않는 순수 로직 (테스트 대상)
    vector.ts      #   벡터 연산
    geometry.ts    #   캡슐/원 광선 충돌
    sim.ts         #   비행 시뮬레이션 + 조준 미리보기 (같은 moveBy 사용)
    solver.ts      #   스테이지 자동 검증 (최소 튕김, 1발 클리어 가능 여부)
    stage.ts       #   스테이지 데이터 형식, 플레이 영역
  stages/          # stages.json (1~21) + 로더
  scenes/          # Phaser 씬 (GameScene)
  tuning.ts        # URL 튜닝 파라미터
tests/             # Vitest 단위 테스트
```
