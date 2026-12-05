# flying_chicken

플라잉치킨 — 엄마닭을 벽에 튕겨 알까지 날려 보내는 세로형 모바일 물리 퍼즐 게임

## 플레이
- 웹 빌드 (main 자동 배포): https://clyne-kim.github.io/flying_chicken/

## 문서
- [기획서 (GDD)](docs/GDD.md)
- [기획 원칙](docs/PRINCIPLES.md)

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

## 모바일 앱 (Capacitor, M5)
- 앱 ID `com.cydev.flyingchicken`, 이름 Flying Chicken. 네이티브 프로젝트는 `ios/`, `android/` (Capacitor 8)
- 앱은 항상 황금모이 제한이 있는 앱 모드로 동작합니다 (웹 빌드와 같은 코드)

| 명령 | 내용 |
|---|---|
| `npm run app:build` | 앱 모드로 웹 빌드 + `cap sync` (iOS · Android 프로젝트에 복사) |
| `npm run app:ios` | 빌드 후 iOS 시뮬레이터 · 연결된 iPhone에서 실행 (`cap run ios`) |
| `npm run app:android` | 빌드 후 Android 에뮬레이터 · 연결된 기기에서 실행 (`cap run android`) |
| `npx cap open ios` / `npx cap open android` | Xcode / Android Studio로 열기 |

- **앱 아이콘 · 스플래시**: `python3 tools/app-art/make.py`로 생성해 `ios/` · `android/` 리소스를 덮어씁니다 (macOS, Google Chrome, Pillow 필요). Android 12 이상은 시스템 시작 화면(앱 아이콘 + 단색 바탕)에 이어 `MainActivity`가 스플래시 그림을 띄우고, 타이틀이 그려지면 걷습니다. iOS도 실행 화면에 이어 같은 그림을 덮었다가 걷습니다 (`AppDelegate.swift`의 `MainViewController`)
- **실제 iPhone에 설치**: Xcode에서 `ios/App/App.xcodeproj` → App 타깃 → Signing & Capabilities에서 Team을 고른 뒤 기기를 선택해 실행
- **실제 Android 기기에 설치**: 개발자 옵션 → USB 디버깅을 켜고 연결한 뒤 `npm run app:android`
- **광고 (AdMob 보상형)**: 지금은 Google 공식 **테스트** ID를 씁니다
  - 앱 ID: `ios/App/App/Info.plist`의 `GADApplicationIdentifier`, `android/app/src/main/AndroidManifest.xml`의 `com.google.android.gms.ads.APPLICATION_ID`
  - 광고 단위 ID: 빌드 환경변수 `VITE_ADMOB_REWARDED_IOS`, `VITE_ADMOB_REWARDED_ANDROID` (없으면 테스트 광고)
  - 출시 전(M6)에 실제 ID로 바꿉니다
- **지표 수집 (Firebase Analytics)**: `GoogleService-Info.plist`, `google-services.json`을 넣고 `VITE_ANALYTICS=on`으로 빌드한 앱만 보냅니다 ([작업 계획](docs/plans/analytics.md))
- **광고 프리패스 (인앱결제, RevenueCat)**: 빌드 환경변수 `VITE_REVENUECAT_IOS`, `VITE_REVENUECAT_ANDROID`에 공개 SDK 키를 넣습니다. 키가 없는 앱 빌드는 구매 UI를 숨깁니다 ([기획서](docs/plans/iap.md), 계정 작업은 GDD M6)

## M1 튜닝 (URL 파라미터)
플레이하며 감속과 튕김 횟수를 조정하기 위한 파라미터입니다. 예: `?speed=2400&decay=0.4&min=600&n=3`

| 파라미터 | 의미 | 기본값 |
|---|---|---|
| `speed` | 발사 속도 (px/s) | 2200 |
| `decay` | 감속 계수 (1/s) | 0.55 |
| `min` | 최저 속도 (px/s, 이 아래로 줄지 않음) | 520 |
| `n` | 모든 스테이지의 튕김 횟수 N 덮어쓰기 (최대 7) | 스테이지별 |
| `preview` | 모든 스테이지의 점선 미리보기 튕김 수 덮어쓰기 (1~3) | 스테이지 구간별 (1~10: 3, 11~20: 2, 21~: 1) |
| `stage` | 시작 스테이지 번호 | 1 |
| `select` | 타이틀을 건너뛰고 스테이지 선택 화면을 그 스테이지 위치로 열기 (화면 확인용) | 없음 |
| `allclear` | 타이틀을 건너뛰고 전부 클리어 화면 열기 (화면 확인용) | 없음 |
| `theme` | `light` · `dark` · `system` 테마 강제 (저장하지 않음) | OS 설정 |
| `platform` | `app`이면 앱처럼 황금모이 제한 적용 (소모 · 충전 · 광고 카드) | `web` (제한 없음) |
| `analytics` | `log`면 보낼 지표 이벤트를 콘솔에 표시 (`platform=app`과 함께) | 없음 |
| `lang` | `en` · `ko` · `ja` · `zh-Hans` · `zh-Hant` · `es` · `pt-BR` 언어 강제 (저장하지 않음). 개발 서버에서는 `pseudo`로 번역 누락 · 넘침 확인 | 설정 또는 기기 언어 |

`stage`를 주면 타이틀을 건너뛰고 그 스테이지로 바로 들어갑니다 (잠금 무시). 진행 상황은 브라우저 localStorage(`flyingChicken.save`)에 저장됩니다.

## 스테이지 데이터 · 검증
- **에디터** (휴대폰 브라우저용, [계획](docs/plans/stage-editor.md)): 배포 웹의 [/editor/](https://clyne-kim.github.io/flying_chicken/editor/). 편집 · 초안 · 시험 플레이(저장 안 됨) · 설계 규칙 검증 · 난도 문구 수정 · JSON 복사까지이며 게시는 아직 없습니다. 앱 빌드에는 넣지 않습니다
- 스테이지는 `src/stages/stages.json`에 있습니다 (좌표는 논리 해상도 720×1560 기준).
- 곡면 지형은 `curves` 배열: 원형 기둥 `{ "shape": "circle", "c": [x, y], "r": 60 }`, 테두리 볼록 · 오목 `{ "shape": "bump" | "dent", "side": "left", "from": 700, "to": 1000, "depth": 80 }` (GDD 4.2.3)
- `npm run validate:stages`: 모든 스테이지 자동 검증 (최소 별점 튕김 수 = 설계값 B, ★3 해법 존재, N ≥ B + 2, 클리어 각도가 ★3보다 넓음, 직선 명중 불가, ★3에 옥수수 필요, 기믹 등장 순서, 곡면 지형 간격)
- `LEVEL_LAB=candidates.json npm run level:lab`: 후보 스테이지를 분석해 `candidates.out.json`에 최소 튕김과 대표 해법 경로를 저장 (레벨 디자인용)
- `LEVEL_SEARCH=templates.json npm run level:search`: 스테이지 틀의 좌표를 무작위로 바꿔 목표(B, N, ★3 각도 폭, ★3에 옥수수 필요, 물체 간격)를 만족하는 배치를 찾아 `templates.out.json`에 저장 (형식은 `tests/levelSearch.test.ts` 주석)
- **앱에 게시**: `npm run stages:publish` → `public/stages/v1.json`과 `src/stages/publishedRev.json`을 PR로 올려 `main`에 머지하면 앱이 받습니다. `stages.json`만 바꾸면 앱에는 원격 반영되지 않습니다 ([절차](docs/plans/stage-loader.md)). 게시하지 않은 변경이 있으면 `app:build`가 실패합니다
- **설계 규칙**은 `src/stages/rules.ts`, 난도 보고서의 손글 문구는 `src/stages/stageNotes.json`, 울타리 재배치 대기 목록은 `src/stages/fenceRework.json`입니다. 최신 난도 보고서는 배포할 때 [웹](https://clyne-kim.github.io/flying_chicken/difficulty/STAGE_DIFFICULTY.md)에 만들어집니다. 저장소의 `docs/STAGE_DIFFICULTY.md`는 보관용 사본입니다
- B와 ★3 판정은 0.3° 이상 이어진 각도 범위만 셉니다 (사람이 노릴 수 없는 틈 제외)

## 구조
```
src/
  main.ts          # Phaser 게임 설정 (720×1560 세로 설계 영역, EXPAND 스케일: 남는 화면은 늘려서 채움)
  config.ts        # 해상도, 테마와 무관한 색 (캐릭터 · 기믹, GDD 8.3)
  theme.ts         # 라이트/다크 팔레트, OS 설정 따라가기 (GDD 8.3.1)
  core/            # Phaser에 의존하지 않는 순수 로직 (테스트 대상)
    vector.ts      #   벡터 연산
    geometry.ts    #   캡슐/원 광선 충돌
    sim.ts         #   비행 시뮬레이션 + 조준 미리보기 (같은 moveBy 사용)
    solver.ts      #   스테이지 자동 검증 (최소 별점 튕김 수, ★3 · 클리어 각도 폭)
    stage.ts       #   스테이지 데이터 형식, 플레이 영역
  meta/            # 황금모이 · 별점 · 진행 · 로컬 저장 (Phaser 무관, 테스트 대상)
  stages/          # stages.json (1~30) + 로더
  scenes/          # Title → StageSelect → Game → Result, Settings
  ui/              # 공통 UI (버튼 · 카드 · 별 · 황금모이 칩) + 캐릭터 · 기믹 그림 + 스테이지 배경
  i18n/            # 다국어: t() · 언어 감지 · 언어별 글꼴, locales/ 에 7개 언어 문자열
  audio/           # WebAudio 합성 효과음 · 배경 음악, 모바일 오디오 잠금 해제
  platform.ts      # 웹 / 앱 구분 (웹은 황금모이 제한 없음)
  ads.ts           # 보상형 광고: 앱은 AdMob, 웹은 자리표시자
  adIds.ts         # AdMob 광고 단위 ID (환경변수, 없으면 테스트 ID)
  native.ts        # 앱 전용: 상태바, 백그라운드 소리 정지, Android 뒤로 가기
  tuning.ts        # URL 튜닝 파라미터
tests/             # Vitest 단위 테스트
```
