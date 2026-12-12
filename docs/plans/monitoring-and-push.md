# 작업 계획: 크래시 모니터링 · 소모 속도 지표 · 새 스테이지 푸시

> 작성 2026-12-12 · 상태: **작업 예정 (출시 전, M6)** · 관련: [지표 수집](analytics.md) · [지표 출시 준비](analytics-release.md) · [스테이지 원격 로더](stage-loader.md) · [로컬 알림](local-notifications.md) · [GDD M6](../GDD.md)
>
> 작업을 **하나씩, 다른 세션에서** 이어가도록 쪼갠 문서다. 각 작업(A~E)은 "해야 할 것 → 완료 기준" 순서이고, 끝내면 체크하고 GDD M6 목록도 같이 맞춘다.

## 결정 (2026-12-12)
| 주제 | 결정 |
|---|---|
| 지표 | **Firebase Analytics** (+ BigQuery 내보내기) |
| 크래시 · 오류 | **Firebase Crashlytics**. Sentry는 쓰지 않는다 |
| 새 스테이지 푸시 | **FCM 토픽 구독** 방식, 발송 자동화(GitHub Actions)까지 출시 전에 한다 |
| 푸시 대상 | 전부 클리어하고 "새 스테이지가 나오면 알려 달라"고 한 유저만 |
| 개인정보 | 방침 · 스토어 데이터 수집 항목에 Crashlytics · FCM 반영 |
| 사용자 식별 | 이름 · 이메일 · 사용자 ID는 계속 보내지 않는다 |

이 결정은 [로컬 알림](local-notifications.md)의 "원격 푸시 하지 않음"을 **새 스테이지 알림에 한해** 바꾼다. 서버와 푸시 토큰 저장소는 여전히 두지 않는다 (토픽이므로 토큰을 우리가 받지 않는다).

## 순서와 의존
```
A. Firebase 프로젝트 · 동의 결정 ─┬─ B. Crashlytics ─┐
 (analytics-release 2.1~2.2, 1.1)  ├─ C. 소모 속도 지표 ├─ E. 개인정보 · 스토어 항목
                                   └─ D. 새 스테이지 푸시 ┘
```
- **A가 먼저다.** 설정 파일(`GoogleService-Info.plist`, `google-services.json`)과 동의 방침이 없으면 B · C · D를 기기에서 확인할 수 없다.
- B · C · D는 서로 독립이라 어떤 순서로 해도 된다. 추천: B → C → D (D는 iOS 계정 작업이 있어 마지막).
- 출시 직전의 E는 B · C · D에서 실제로 넣은 SDK 기준으로 최종 확인한다.

## 공통 규칙 (모든 작업)
- 작업은 워크트리(`.claude/worktrees/<이름>`)에서 `origin/main` 기준 브랜치로 시작한다. 브랜치 접두사 `feat/`, `docs/` 등.
- 두 설정 파일 · `.p8` 키 · 서비스 계정 JSON은 **커밋하지 않는다** (`.gitignore`에 설정 파일 두 개는 등록됨. `.p8` · JSON은 추가할지 확인).
- 이 문서와 `docs/GDD.md`(M6 목록), `analytics.md`는 코드와 같은 PR에서 고친다.
- 크래시 · 푸시 · 지표 모듈은 `analytics.ts`처럼 **실패해도 게임에 전달하지 않는다** (`try/catch`, 웹에서는 아무것도 안 함).
- 이 저장소는 공개 저장소다. 개발자 웹사이트 이름 · 주소 · 계정 정보는 문서에 적지 않는다 ("개발자 웹사이트 저장소"로만 쓴다).

---

## A. Firebase 프로젝트 · 설정 파일 · 동의 결정 (선행)
세부 절차는 [analytics-release.md](analytics-release.md) 2.1~2.3. 아래는 이번 결정으로 **더해지는 것**만 적는다.

- [ ] Firebase 프로젝트 생성, iOS · Android 앱 등록 (`app.mhgames.flyingchicken`), 설정 파일 두 개를 제자리에 둔다 (analytics-release 2.1~2.2)
- [ ] **동의 결정** (analytics-release 1.1 · 1.2): Analytics · Crashlytics · FCM이 모두 여기에 걸린다
  - [ ] 동의 전에 수집을 막을 지역 / 전체 범위 결정 (GDPR · ATT)
  - [ ] 막는다면 **세 SDK 모두** 기본 꺼짐으로 두고 동의 뒤에 켠다:
    - Analytics: Android `firebase_analytics_collection_enabled=false`(Manifest meta-data), iOS `FIREBASE_ANALYTICS_COLLECTION_ENABLED=NO`(Info.plist)
    - Crashlytics: Android `firebase_crashlytics_collection_enabled=false`, iOS `FirebaseCrashlyticsCollectionEnabled=NO`, 동의 뒤 `setEnabled({ enabled: true })`
    - FCM 토픽 구독은 사용자가 알림에 동의한 뒤에만 한다 (D의 권한 흐름이 곧 동의)
  - 정확한 키 이름은 각 [Firebase 공식 안내](https://firebase.google.com/docs/analytics/configure-data-collection)를 확인하고 쓴다
- [ ] Analytics **데이터 보관 기간**을 14개월로 올린다 (기본은 2개월. 관리 → 데이터 설정 → 데이터 보관). 소모 속도처럼 긴 흐름을 보려면 필요하다
- [ ] 완료 기준: 실기기에서 Firebase 콘솔 DebugView에 이벤트가 보인다 (analytics-release 2.4)

---

## B. Crashlytics 연동 + 전역 오류 핸들러

### B.1 SDK · 빌드 설정
- [ ] `npm install @capacitor-firebase/crashlytics` (Analytics 플러그인과 같은 주 버전) → `npm run app:build`
- [ ] `capacitor.config.ts`의 SwiftPM 패키지 이름 충돌 설정에 Crashlytics 플러그인도 필요한지 확인 (Analytics 플러그인에는 `symlink: true`를 이미 둠. 플러그인 README 확인)
- [ ] **Android**: Crashlytics Gradle 플러그인을 `android/build.gradle` · `android/app/build.gradle`에 추가 (플러그인 README 순서대로). `google-services.json`이 없으면 이 플러그인이 적용되지 않으므로 빌드가 깨지지 않는지도 확인 (지금 `build.gradle`에 파일 유무 분기가 있음)
- [ ] **iOS**: Firebase Crashlytics를 SwiftPM으로 링크 (플러그인이 처리). 아래 B.2의 심볼 업로드를 설정

### B.2 iOS 크래시 심볼(dSYM) 업로드
- [ ] Xcode App 타깃 → Build Settings → **Debug Information Format**을 Release에서 `DWARF with dSYM File`로
- [ ] Build Phases에 **Run Script** 추가: Firebase Crashlytics의 `run` 스크립트를 실행 ([공식 안내](https://firebase.google.com/docs/crashlytics/get-deobfuscated-reports?platform=ios)에서 SwiftPM용 경로 · Input Files를 그대로 복사). SPM 구성이라 CocoaPods용 경로와 다르다
- [ ] 이 Run Script 설정은 `project.pbxproj` 변경이므로 커밋해도 설정 파일이 없는 환경에서 빌드가 실패하지 않는지 확인 (analytics-release 2.2의 주의와 같음)
- [ ] 확인: Release 아카이브를 TestFlight에 올려 일부러 낸 크래시가 콘솔에 **심볼이 풀린 상태로** 보이는지. "Missing dSYM" 경고가 없어야 한다
- [ ] Bitcode는 없으므로 App Store 다운로드 dSYM 수동 업로드는 평소엔 필요 없다. 심볼이 안 풀리면 App Store Connect에서 dSYM을 받아 `upload-symbols`로 올린다

### B.3 JS 오류를 Crashlytics로 보내기 (핵심)
이 앱은 Phaser WebView라 크래시 대부분이 JS에서 나고, Crashlytics는 JS 오류를 **자동으로 모른다**. 직접 연결해야 한다.

- [ ] 새 모듈 `src/monitor.ts` (`analytics.ts`와 같은 모양: 앱 + `VITE_ANALYTICS=on` 빌드에서만 전송, 웹은 아무것도 안 함, 모든 호출 `try/catch`)
- [ ] `main.ts` 가장 앞에서 `window.addEventListener('error')`, `'unhandledrejection'`을 연결하고 `recordException`으로 보낸다. Phaser가 삼키는 오류가 있는지(씬 `create`/`update` 예외) 확인한다
- [ ] **폭주 방지**: 같은 메시지는 실행당 1번, 전체 실행당 최대 20건 (루프에서 매 프레임 오류가 나면 Crashlytics 한도를 넘는다)
- [ ] **breadcrumb 로그**(`log`): 장면 전환, 스테이지 시작 · 끝, 광고 · 결제 결과, 원격 스테이지 `refresh` 결과 정도만. 로그는 크래시 보고서에 붙는다
- [ ] **custom key**(`setCustomKey`): `stage`, `layout`, `stages_rev`(원격 스테이지 `rev`), `platform`, `lang`. 장면이 바뀔 때 갱신
- [ ] **기록할 비치명 오류**(지금은 콘솔에만 남는 것): 원격 스테이지 검사 실패 · 캐시 폴백(`stage-loader.md`), 저장 데이터 파싱 실패, 결제 · 광고 실패(`failed`), 클라우드 저장 실패
- [ ] 개인정보 규칙: 로그 · key에 이름, 이메일, 계정 ID, 영수증을 넣지 않는다. 사용자 ID(`setUserId`)는 설정하지 않는다
- [ ] 확인용 `?platform=app&crash=log`: 보내지 않고 콘솔에만 찍는다 (`?analytics=log`와 같은 방식. 개발 서버 전용 분기를 만들지 않는다)
- [ ] 테스트용 강제 크래시(`crash()`)는 **커밋하지 않는 임시 코드**로 실기기에서만 확인한다
- [ ] 단위 테스트: 중복 · 폭주 제한 로직은 순수 함수로 빼서 `tests/`에서 확인

### B.4 JS 스택을 읽기 위한 소스맵 (알려진 약점)
Crashlytics는 JS 소스맵을 풀어 주지 않는다 (Sentry와 달리). 번들이 압축된 상태의 스택은 읽기 어렵다.
- [ ] Vite 빌드에서 `build.sourcemap: 'hidden'`을 켜고, 맵 파일은 앱 번들에 넣지 않고 **빌드 산출물(CI 아티팩트)로 따로 보관**한다. `app:build`는 `cap sync`로 `dist`를 앱에 복사하므로, 맵이 앱에 들어가지 않게 복사 전에 제거하는 단계가 필요하다
- [ ] 보고서의 스택을 `source-map` 등으로 직접 풀어 보는 절차를 이 문서에 적는다 (출시 후 첫 오류를 볼 때 쓴다)
- [ ] 이게 번거로우면 대안: 출시 빌드에서 함수 이름이 남도록 `keepNames`(esbuild) 옵션을 검토한다 (번들 크기 증가 확인)

### B.5 감지 · 알림 설정
- [ ] Crashlytics 콘솔 → 알림에서 **새 이슈 · 회귀 · 급증(velocity)** 메일 알림을 켠다 (Firebase 프로젝트 멤버 이메일)
- [ ] 출시 첫 주는 crash-free 사용자 비율을 매일 콘솔에서 확인한다 (목표 99% 이상, 숫자는 출시 후 조정)
- [ ] (후순위) 텔레그램 연동은 서버 코드(Cloud Functions)가 생기므로 **지금은 하지 않는다**. 메일이 부족하다고 느끼면 그때 다시 정한다

완료 기준: 실기기(iOS · Android)에서 강제 크래시와 JS 오류가 콘솔에 올라오고, iOS는 심볼이 풀려 보이며, 알림 메일이 온다. `npm test` · `lint` · `typecheck` 통과.

---

## C. 소모 속도 · 구매 지표 (Firebase Analytics 보강)
[analytics.md](analytics.md)에 **3.8**로 정의를 더했다. 코드를 바꿀 때는 `events.ts`와 `analytics.md`를 같이 고친다.

목적: ① 유저 분포 ② 구매 유저 수와 구매 시점 ③ 콘텐츠를 얼마나 빨리 소모하는지.

- [ ] **설치 시점 기록**: 저장 데이터(`src/meta/save.ts`)에 `firstOpenAt`(ms) 추가. 없으면 첫 실행 때 지금 시각으로 채운다. **필드 추가만이므로 `SAVE_VERSION`은 올리지 않는다** (올리면 진행이 지워짐). 출시 후에는 소급할 수 없으니 **출시 빌드에 반드시 들어가야 한다**
  - 이 값은 기기 안에만 두고 서버로 보내지 않는다. 이벤트에는 "설치 후 며칠"(`day`)만 보낸다
  - 클라우드 저장([cloud-save.md](cloud-save.md))이 들어가면 기기를 바꿀 때 값이 어떻게 합쳐지는지(더 이른 값 유지) 같이 정한다
- [ ] **이벤트 추가 · 확장** (이름 · 파라미터는 구현 세션에서 확정, 한도 이벤트당 25개 · 문자열 100자)
  - `stage_end`(clear)에 `day` 추가 → 스테이지 N을 설치 후 며칠에 깼는지
  - `all_clear` (새 이벤트, 앱 실행당이 아니라 **마지막 번호당 1회**): `stage`(마지막 번호), `day`, `total_shots`, `stages_rev` → 콘텐츠를 다 쓴 유저와 시점
  - `pass_buy_result`, `pass_buy_tap`, `pass_card`에 `stage` 추가 → 어느 판에서 막혀 사는지
  - 푸시 관련 `notify_prompt`, `notify_result` → D에서 같이 정의
- [ ] 사용자 속성: `max_stage`, `ad_free`는 있음. `all_clear`(1 / 0)를 더할지 검토 (대기 유저를 콘솔 대상 그룹으로 보려고)
- [ ] **맞춤 정의 등록**에 새 파라미터 추가 (`day`, `all_clear.stage` 등. analytics-release 2.5 목록 갱신). 등록 후 반영에 24~48시간
- [ ] **BigQuery 내보내기 연결** (analytics-release 2.5의 "권장"을 **필수로 바꿈**)
  - 연결한 시점부터만 쌓이므로 **출시 전에 켠다**
  - 데이터셋 위치는 **나중에 바꿀 수 없다**. 서울(`asia-northeast3`) 등 위치를 정하고 연결한다
  - 일별 내보내기부터 시작한다 (스트리밍은 비용이 붙을 수 있음. 비용 · 무료 한도는 공식 안내 확인)
- [ ] **보는 방법 문서화**: 아래 질문별 BigQuery 쿼리를 이 문서나 `analytics.md`에 남긴다
  - 국가 · 언어별 유저 수: Analytics 기본 보고서(인구통계)로 충분, 추가 코드 없음
  - 구매 전환: `pass_buy_result(purchased)` ÷ `pass_card`. **정확한 구매자 · 매출은 RevenueCat이 정답**이고 Firebase는 교차 확인용 (환불 · 복원 · 앱 삭제를 못 잡음)
  - 소모 속도: `stage_end`(clear, `cleared_before`=0)의 `day`별 최고 스테이지, `all_clear`까지 걸린 `day` 분포
- [ ] 단위 테스트: `day` 계산(자정 경계, 시계 되돌림 시 음수 방지), `firstOpenAt` 파싱

완료 기준: 실기기 DebugView에 새 이벤트가 보이고, BigQuery에 다음 날 데이터가 들어오며, 위 세 질문의 쿼리가 실제로 답을 낸다.

---

## D. 새 스테이지 푸시 (FCM 토픽 + 발송 자동화)

### D.0 동작 개요
1. 유저가 전부 클리어하면 "업데이트를 기다려 주세요" 카드([all-clear.md](all-clear.md))에서 **"새 스테이지가 나오면 알려드릴까요?"**를 묻는다 (OS 권한 전에 우리 카드로 먼저 — [로컬 알림](local-notifications.md)의 pre-prompt와 같은 방식)
2. 동의하면 OS 알림 권한을 요청하고, 허용되면 토픽을 구독한다.
3. 새 스테이지를 게시하고 Pages가 반영되면, GitHub Actions가 토픽으로 푸시를 보낸다.
4. 알림을 누르면 앱이 열리고, 스테이지를 받아 **바로 적용**한다.

### D.1 토픽 설계 (구현 세션에서 확정)
- 대기 토픽 하나: `waiting_s<게시 schema>` (예: `waiting_s3`). 게시 schema별로 나누는 이유: 61번 이후를 못 받는 **이전 앱 유저에게 알리면 안 되기** 때문 ([farm3-rollout.md](farm3-rollout.md))
- 언어 토픽: `lang_ko`, `lang_en` … (7개 언어). 발송은 **언어마다 한 번**, 조건 `'waiting_s3' in topics && 'lang_ko' in topics`로 보낸다 (FCM 조건은 토픽 5개까지)
- **구독 해제**: 유저가 새 스테이지를 받아 전부 클리어가 풀리면(해제 시점은 "받은 스테이지 수 > 구독 당시 수") `unsubscribeFromTopic`. 새로 전부 클리어하면 다시 묻지 않고 **이미 동의했으면 자동으로 다시 구독**
- 토픽 이름은 `[a-zA-Z0-9-_.~%]`만 쓴다. 한 번 바꾸면 이미 구독한 유저가 끊기므로 출시 전에 확정
- 동의 상태는 저장 데이터에 `notifyNewStages`(+ 물어봤는지 `notifyStagesAsked`)로 둔다. **필드 추가만, `SAVE_VERSION` 유지**

### D.2 SDK · 앱 코드
- [ ] `npm install @capacitor-firebase/messaging` → `npm run app:build`
- [ ] `src/notifications.ts`(로컬 알림 계획의 모듈과 같은 파일에 둘지, `push.ts`로 나눌지 결정)에 `requestPush()`, `subscribeWaiting()`, `unsubscribeWaiting()`. 앱 모드 · 네이티브에서만 동작, 전부 `try/catch`
- [ ] OS 권한은 로컬 알림(황금모이)과 **같은 권한**이다. 요청 순서 · 거절 처리를 한 곳에서 관리하고, 설정 화면의 "알림" 토글을 둘이 공유하는지(하나로 합침, 추천) 따로 두는지 정한다. 끄면 토픽을 구독 해제하고 로컬 알림도 취소한다
- [ ] 7개 언어 문자열: 권한 안내 카드, 설정 문구. **푸시 본문 자체는 서버(Actions)에서 언어별로 보내므로** 발송 스크립트에 7개 언어 문구를 둔다 (앱의 `tr()`과 어긋나지 않게 같은 표현으로)
- [ ] `notificationActionPerformed` 리스너: 푸시를 눌러 열렸으면 스테이지 새로 받기(`refresh`)를 끝까지 기다린 뒤 `applyNewStages()`로 다시 불러온다. 지금 로더는 "다음 실행부터 적용"이라, 시작 직후에는 옛 스테이지로 시작하기 때문. 받기가 8초 안에 안 끝나면 그냥 연다
- [ ] 지표: `notify_prompt`(카드 노출), `notify_result`(accepted / declined / os_denied), 푸시로 열렸는지(`open_source`=push)를 `track`으로
- [ ] 단위 테스트: 구독 해제 · 재구독 판단 로직(순수 함수), 저장 데이터 파싱

### D.3 Android 설정
- [ ] `AndroidManifest.xml`에 `<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />` 선언 (Android 13+ 런타임 권한, 플러그인의 `requestPermissions()`로 요청)
- [ ] 알림 작은 아이콘 `ic_stat_chicken`(흰 단색 PNG, 투명 배경)과 기본 채널 meta-data (`com.google.firebase.messaging.default_notification_icon` · `..._channel_id`). 로컬 알림 계획의 아이콘과 같은 것을 쓴다
- [ ] 알림 채널 "새 스테이지"를 만든다 (중요도 기본, 소리 있음)
- [ ] 확인: Android 13+ 에뮬레이터에서 권한 팝업 → 허용 → 토픽 구독 → 콘솔의 **테스트 메시지**로 도착 → 눌러서 열기. 거절한 경우 구독하지 않는지

### D.4 iOS 설정 (직접 해야 할 일)
- [ ] **APNs 인증 키(.p8) 발급**: developer.apple.com → Certificates, Identifiers & Profiles → Keys → `+` → Apple Push Notifications service (APNs) 체크. **한 번만 내려받을 수 있다.** Key ID와 Team ID를 적어 둔다. 키는 한 개로 모든 앱 · 샌드박스/프로덕션이 된다 (계정당 개수 제한 있음)
- [ ] **Firebase에 업로드**: Firebase 콘솔 → 프로젝트 설정 → Cloud Messaging → Apple 앱 구성 → APNs 인증 키 업로드 (Key ID · Team ID 입력)
- [ ] **Push Notifications Capability**: Xcode → App 타깃 → Signing & Capabilities → `+ Capability` → Push Notifications. (`App.entitlements`에 `aps-environment`가 생김. 개발 서명에서는 development, 배포 서명에서는 production으로 자동 전환됨)
- [ ] Background Modes → Remote notifications는 **조용한 푸시를 쓸 때만** 필요하다. 이번 계획(눈에 보이는 알림)에는 필요 없다
- [ ] AppDelegate에 FCM 토큰 · APNs 토큰 전달 코드가 필요한지 플러그인 README로 확인해 추가 (SwiftPM 구성 기준)
- [ ] `.p8` 키는 저장소에 넣지 않고 따로 보관한다
- [ ] 확인: **실제 iPhone**에서 (APNs는 시뮬레이터로 검증하기 어렵다) 권한 → 구독 → 콘솔 테스트 메시지 도착 → 눌러서 열기. TestFlight(프로덕션 APNs) 빌드에서도 한 번 확인

### D.5 발송 자동화 (GitHub Actions)
새 워크플로 `.github/workflows/notify-stages.yml`.

- [ ] **트리거**: `deploy.yml`(Pages 배포, `main` push마다 실행)이 성공한 뒤 (`workflow_run`). 스테이지는 사람이 올린 PR이나 편집기 게시 요청(`publish-stage.yml`)이 `main`에 머지되며 올라오는데, 어느 쪽이든 `deploy.yml`이 돈다. 머지한 주체(사람 · 토큰)와 상관없이 같은 경로로 잡히는지 구현 때 확인한다. `public/stages/v*.json`의 스테이지 **개수가 직전 커밋보다 늘었을 때만** 진행한다 (배치 수정 · 버그 수정은 안내 없이 조용히 적용되므로 푸시도 보내지 않는다. `stageUpdate.ts`의 `hasNewStages` 규칙과 같게)
- [ ] **반영 대기**: Pages 캐시로 최대 10분쯤 걸린다. 게시된 주소를 반복 확인(예: 1분 간격, 최대 20분)해서 `rev`가 새 값이 된 **다음에** 보낸다. 안 되면 보내지 않고 실패로 끝낸다
- [ ] **인증**: Firebase 서비스 계정(역할: Firebase Cloud Messaging API 관리자 수준 이상 최소 권한) JSON을 저장소 secret(`FCM_SERVICE_ACCOUNT`)에 넣고, 실행 시 짧게 쓰는 액세스 토큰을 받아 [FCM HTTP v1](https://firebase.google.com/docs/cloud-messaging/send-message) `projects/<id>/messages:send`를 호출한다. secret 값이 로그에 나오지 않게 한다 (공개 저장소)
- [ ] **발송**: 언어 7번(D.1의 조건 토픽). 본문 예: 제목 "새 스테이지가 열렸어요!", 본문 "엄마닭이 새 농장에서 기다리고 있어요." (최종 문구는 구현 때 7개 언어로)
- [ ] **안전장치**
  - `workflow_dispatch`(수동 실행) + `dry_run`(FCM의 `validate_only`)를 둔다
  - 같은 `rev`로 두 번 보내지 않는다 (재실행 방지. 보낸 `rev`를 아티팩트 · 태그 · 릴리스 중 하나에 기록)
  - 푸시는 **스테이지당 한 번**, 하루 최대 1회로 제한한다
  - 메인 브랜치 보호(PR + CI)는 그대로. 이 워크플로는 저장소에 쓰지 않는다
- [ ] 기존 "#번호 배포완료" 텔레그램 알림과의 관계는 구현 때 정한다 (푸시 발송 결과도 같은 곳에 알릴지)
- [ ] 확인: 개발용 토픽(`waiting_s3_test`)을 만들어 본인 기기만 구독시키고 dry run → 실제 발송 순으로 검증한 뒤 실제 토픽으로 전환

### D.6 문서
- [ ] [로컬 알림](local-notifications.md) "하지 않는 것"의 첫 줄을 이 문서로 연결 (이번 PR에서 처리)
- [ ] [stage-loader.md](stage-loader.md)에 "푸시로 열렸을 때 바로 적용" 흐름을 더한다
- [ ] GDD 9.6에 구현 결과를 기록한다

완료 기준: 실기기(iOS · Android)에서 전부 클리어 → 동의 → 구독, 새 스테이지 게시 후 Actions가 자동으로 푸시를 보내고, 눌러 열면 새 스테이지가 바로 보인다. 거절 · 설정에서 끔 · 이전 앱 버전에는 오지 않는다.

---

## E. 개인정보처리방침 · 스토어 데이터 수집 항목
방침 페이지는 **개발자 웹사이트 저장소**에서 관리한다 (이 저장소에는 적지 않음). 내용 정리는 이 문서에, 수정은 그 저장소 작업 흐름대로 한다.

### E.1 방침에 더할 내용
- [ ] **Firebase Crashlytics**: 앱이 오류로 종료될 때 크래시 보고서(기기 모델 · OS 버전, 앱 버전, 메모리 · 저장공간 상태, 오류 로그와 스택, Firebase 설치 식별자)를 수집한다. 목적은 오류 수정. 이름 · 이메일 등은 수집하지 않는다. 처리자: Google. 보관 기간은 Crashlytics 기본값(공식 안내 확인 후 기재)
- [ ] **Firebase Cloud Messaging**: 새 스테이지 알림을 받기로 한 경우 기기 푸시 식별자가 알림 전달에 쓰인다. 토픽(대기 · 언어)으로 구독한다. 앱 설정에서 끄면 구독이 해제된다
- [ ] Firebase Analytics 항목에 **BigQuery 내보내기**와 보관 기간(14개월)을 반영
- [ ] 동의 · 철회 방법(설정에서 알림 끄기, 기기 설정에서 광고 추적 끄기 등)

### E.2 App Store (앱 개인정보 항목)
- [ ] 진단(Diagnostics) → **충돌 데이터(Crash Data)**: 수집함, 앱 기능/분석 목적, 사용자에게 연결 안 됨, 추적에 쓰지 않음 (사용자 ID를 설정하지 않으므로)
- [ ] 푸시 · Analytics 항목의 **기기 ID** 선택 여부를 Firebase / FCM 공식 안내와 Apple 정의로 확인
- [ ] Xcode 개인정보 보고서(Product → Archive → Generate Privacy Report)로 SDK의 `PrivacyInfo.xcprivacy`와 앱 선언이 맞는지 확인

### E.3 Google Play (데이터 보안)
- [ ] 앱 정보 및 성능 → **비정상 종료 로그** · **진단**: 수집함, 앱 기능 / 분석 목적, 전송 중 암호화, 삭제 요청 가능 여부 답변
- [ ] 기기 또는 기타 ID(푸시 식별자 · Firebase 설치 ID): 수집 여부 · 목적
- [ ] Google이 "서비스 제공자"로 처리하는 경우 "공유"로 세지 않는 조건을 Play 안내로 확인한 뒤 체크

### E.4 확인
- [ ] 방침 내용, 스토어 두 곳의 답변, 앱의 실제 동작(동의 전 수집 여부)이 서로 같다
- [ ] GDPR · ATT 결정(A)이 반영되었다

---

## 하지 않는 것
- Sentry
- 사용자 계정 · 사용자 ID · 서버 저장 토큰 (토픽 구독만 쓴다)
- Cloud Functions 기반 알림 연동 (지금은 메일 알림으로 시작)
- 마케팅 · 반복 푸시 ("며칠째 안 들어왔어요" 류). 새 스테이지 알림만
- 웹 버전의 크래시 · 푸시 수집
