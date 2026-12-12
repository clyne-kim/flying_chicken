# 지표 수집: 출시 준비 (M6)

> 작성 2026-12-04 · [GDD M6](../GDD.md) 작업의 일부. 지표의 정의는 [analytics.md](analytics.md). 코드는 구현했고 **Firebase 프로젝트는 아직 연결 전**이라 전송되는 데이터가 없다.
> 콘솔 화면 이름 · 조건은 바뀔 수 있으니 진행하며 공식 안내를 확인한다.

## 1. 출시 전에 정할 것
설정 파일을 넣기(2.2) 전에 1.1을 먼저 정한다.

### 1.1 동의 처리 (GDPR · ATT)
- **지금 상태**: 우리가 보내는 이벤트는 `VITE_ANALYTICS=on`인 앱 빌드만 보낸다. 하지만 Firebase SDK의 **자동 수집**(`first_open`, `session_start` 등)은 설정 파일이 있으면 이 스위치와 상관없이 동작한다. 동의를 받는 코드는 아직 없다.
- **정할 것**
  - [ ] 어느 지역에서 동의를 받아야 하는지, 동의 전에 수집을 막아야 하는지 (법 · 스토어 정책 확인)
  - [ ] 광고 동의(UMP) 화면과 지표 동의를 함께 처리할지
  - [ ] 막아야 한다면: SDK 자동 수집을 기본 꺼짐으로 설정하고 동의 뒤에 켜는 코드를 추가 ([Android](https://firebase.google.com/docs/analytics/configure-data-collection?platform=android) · [iOS](https://firebase.google.com/docs/analytics/configure-data-collection?platform=ios))
- 결정: _(미정)_

### 1.2 iOS 광고 식별자 (IDFA)
| 선택지 | 특징 |
|---|---|
| 포함 (**지금 상태**, 플러그인 기본값) | 코드 변경 없음. ATT 권한 요청 · 스토어 데이터 수집 항목과 맞춰야 한다 |
| 제외 | 우리가 정의한 이벤트는 광고 식별자를 파라미터로 쓰지 않는다. `capacitor.config.ts`에서 `AnalyticsWithoutAdIdSupport`를 켠다 (플러그인 README, Capacitor CLI 8.3 이상 · Xcode 16.3 이상) |

- AdMob(광고)은 이 선택과 별개다. 지표에서 제외해도 광고의 ATT 처리는 M6에서 필요하다.
- Android 광고 ID 수집을 지표에서 끌지도 같이 확인한다.
- 결정: _(미정)_

### 1.3 웹 버전 수집
- 지금은 **앱만** 보낸다. 웹은 광고 · 아이템이 없어 난이도 지표만 의미가 있다.
- 웹도 보내려면 Firebase 웹 앱 등록, 초기화 코드, 웹 동의 처리가 추가로 필요하다.
- 결정: _(미정, 지금은 앱만)_

## 2. 직접 해야 할 일

### 2.1 Firebase 프로젝트
- [ ] Firebase 프로젝트 생성, Google Analytics 사용 설정
- [ ] iOS 앱 등록 (Bundle ID `app.mhgames.flyingchicken`)
- [ ] Android 앱 등록 (패키지 이름 `app.mhgames.flyingchicken`)

### 2.2 설정 파일
- [ ] `GoogleService-Info.plist` → `ios/App/App/`에 두고 Xcode에서 App 타깃에 추가
- [ ] `google-services.json` → `android/app/`
- [ ] 두 파일은 커밋하지 않는다 (`.gitignore`에 등록됨). 따로 보관한다
- Xcode에서 타깃에 추가하면 프로젝트 파일(`project.pbxproj`)에 참조가 생긴다. 이 변경을 커밋하면 파일이 없는 환경에서는 iOS 빌드가 실패할 수 있다

### 2.3 빌드
- [ ] 저장소를 새로 받았거나 폴더를 옮겼다면 `npm install` 후 `npm run app:build`를 먼저 실행 (iOS 플러그인 링크가 이때 만들어짐)
- [ ] 출시 빌드: `VITE_ANALYTICS=on npm run app:build` (광고 단위 ID · RevenueCat 키 환경변수도 함께, README 참고)
- `npm run app:ios` / `app:android`에도 같은 환경변수를 앞에 붙인다. 빼면 이벤트를 보내지 않는다

### 2.4 수신 확인 (Firebase DebugView, [안내](https://firebase.google.com/docs/analytics/debugview))
- [ ] Android: `adb shell setprop debug.firebase.analytics.app app.mhgames.flyingchicken` (끄기: `.none.`)
- [ ] iOS: Xcode 스킴의 실행 인자에 `-FIRDebugEnabled` (끄기: `-FIRDebugDisabled`)
- [ ] 아래 항목을 실제 기기에서 확인

| 확인할 것 | 2026-12-04 상태 |
|---|---|
| `stage_start`, `stage_background` | Android 에뮬레이터에서 플러그인까지 전달 확인. Firebase 수신은 미확인 |
| `stage_end` (quit), `path_card`, 카드 닫기, `feed_empty`, `feed_empty_card`, `reward_ad_*` | 브라우저 콘솔로만 확인 (이후 `path_card`의 파라미터 이름을 `via` · `item_count`로 바꿈) |
| `stage_end` (clear) | 단위 테스트만 |
| `path_used`, 카드의 다른 선택, `pass_*`, `aim_cancels` | 미확인 |
| 광고 · 결제 화면이 뜰 때 `stage_background`가 함께 찍히는지 | 미확인. 찍힌다면 이탈 분석에서 걸러야 한다 |
| 사용자 속성 `max_stage`, `ad_free` | Android 에뮬레이터에서 플러그인까지 전달 확인 |
| iOS 실행 | 미확인 (시뮬레이터 빌드만) |

- 전송 없이 이벤트만 볼 때: 배포된 웹에서 `?platform=app&analytics=log` (브라우저 콘솔)

### 2.5 맞춤 정의 등록
등록하지 않은 파라미터는 보고서에서 볼 수 없고, 등록 후 반영에 24~48시간이 걸린다 ([안내](https://support.google.com/analytics/answer/14240153)). 표준 속성 한도는 이벤트 범위 측정기준 50개, 측정항목 50개, 사용자 범위 측정기준 25개.

- [ ] 이벤트 범위 측정기준: `stage`, `result`, `placement`, `via`, `action`, `how`, `preview`, `stars`, `cleared_before`, `path_used`, `path_declined`, `feed_empty`, `pass_offer`, `first_time`
- [ ] 측정항목: `shots`, `fails`, `aim_cancels`, `seconds`, `bounces`, `min_bounces`, `total_shots`, `minutes_since_first`, `item_count`, `refills_left`
- [ ] 사용자 범위 측정기준: `max_stage`, `ad_free`
- [ ] **BigQuery 연결 (필수로 결정, 2026-12-12)**: 이벤트 순서 · 소모 속도 분석에 필요. 연결한 시점부터만 쌓이므로 출시 전에 켠다. 데이터셋 위치는 나중에 못 바꾼다. 비용 · 한도 확인 ([monitoring-and-push.md](monitoring-and-push.md) C)

### 2.6 스토어 · 개인정보
- [ ] 개인정보처리방침에 Firebase Analytics 반영 (수집 항목, 목적, 제3자 처리)
- [ ] App Store Connect 앱 개인정보, Play Console 데이터 보안 항목에 반영 (1.1 · 1.2 결정에 맞춘다)
- [ ] Analytics 데이터 보관 기간을 14개월로 설정 (기본 2개월)
- [ ] Crashlytics · FCM(새 스테이지 푸시)도 방침 · 스토어 항목에 반영: [monitoring-and-push.md](monitoring-and-push.md) E
