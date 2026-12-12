# 작업 계획: 충전 완료 로컬 알림 + 알림 권한 요청

> 작성 2026-12-01 · 상태: **작업 예정** · 관련 문서: [GDD 9.6](../GDD.md), [기획 원칙](../PRINCIPLES.md) 4
>
> 다른 세션에서 이 문서만 보고 작업할 수 있도록 정리했다. 작업이 끝나면 GDD 9.6에 구현 결과를 적고 이 문서의 상태를 "완료"로 바꾼다.

## 목표
- 충전이 **가득 차는 시각에 기기 알림**을 보내 유저가 다시 들어올 이유를 만든다.
- **서버, 푸시 토큰, FCM/APNs 인증서 없이** 기기 OS에 알림을 예약하는 로컬 알림으로 구현한다.
- 알림 권한은 **필요한 순간에, 미리 설명한 뒤** 요청해서 허용률을 높인다.

## 범위
| 단계 | 내용 | 비고 |
|---|---|---|
| **1단계 (이번 작업)** | 🌾 황금모이 가득 참 알림, 권한 요청 흐름, 설정 On/Off | 황금모이 충전은 이미 있으므로 바로 구현 가능 |
| 2단계 (나중) | 경로보기 아이템 가득 참 알림 | 경로보기 아이템(GDD 4.3.1)을 구현할 때 같은 구조에 추가 |

웹 버전은 황금모이 제한이 없으므로 알림 기능을 모두 끈다 (`USES_DRUMSTICKS`가 false면 아무것도 하지 않음).

## 기술 선택
- 플러그인: **`@capacitor/local-notifications`** (Capacitor 공식, 8.x — 다른 `@capacitor/*` 플러그인과 같은 주 버전)
- 앱이 꺼져 있어도 OS가 예약된 시각에 알림을 띄운다.
- iOS: 별도 Capability 설정 필요 없음 (원격 푸시가 아니므로 Push Notifications Capability 불필요)
- Android 13+: `POST_NOTIFICATIONS` 런타임 권한 필요 (플러그인의 `requestPermissions()`로 요청)
- Android 정확한 알람(`SCHEDULE_EXACT_ALARM`)은 **쓰지 않는다**. 몇 분 늦어도 문제없다 → `allowWhileIdle`만 사용

## 동작 규칙
1. **예약 시점**: 앱이 백그라운드로 갈 때 (`App` 플러그인 `appStateChange`의 `isActive === false`)
   - 조건: 앱 모드 · 설정의 알림 On · OS 권한 허용 · 황금모이가 상한 미만
   - 시각: 지금 + **가득 차기까지 남은 시간**
2. **취소 시점**: 앱이 다시 앞으로 올 때 (`isActive === true`) 예약된 알림을 취소한다. 앱 안에 있으면 알림이 필요 없다.
3. **알림 ID 고정**: 황금모이 알림 ID = `1` (2단계 경로보기 = `2`). 같은 ID로 다시 예약하면 덮어쓰므로 중복이 생기지 않는다. 예약 전에 항상 `cancel` 후 `schedule`.
4. **너무 짧으면 보내지 않음**: 가득 차기까지 **10분 미만**이면 예약하지 않는다 (잠깐 나갔다 오는 유저에게 알림이 오면 귀찮다). 값은 상수로 두고 조정.
5. **밤에는 미룸 (방해 금지 시간)**: 예약 시각이 기기 시간 **22:00 ~ 08:00** 사이면 **08:00**으로 미룬다. 황금모이는 가득 찬 채로 기다리므로 늦게 보내도 손해가 없다.
6. 알림을 누르면 앱이 열린다 (기본 동작). 특정 화면으로 이동하는 처리는 하지 않는다.

## 권한 요청 흐름
- **첫 실행 때 묻지 않는다.** 이유를 모르는 상태에서 OS 팝업이 뜨면 거절률이 높고, iOS는 한 번 거절하면 앱에서 다시 물을 수 없다.
- **요청하는 순간**: 황금모이를 **처음으로 0개까지 다 썼을 때** (0개 광고 카드가 처음 뜰 때)
  1. 게임 안 안내 카드(pre-prompt)를 먼저 보여준다: "🌾 황금모이가 가득 차면 알려드릴까요?" [알림 받기] [괜찮아요]
  2. [알림 받기]를 누른 경우에만 OS 권한 요청 (`LocalNotifications.requestPermissions()`)
  3. OS에서 허용 → 설정 `notify = true` / 거절 → `notify = false`
  4. [괜찮아요] → 다시 묻지 않는다 (저장 데이터에 "물어봤음" 기록). 설정 화면에서 직접 켤 수 있다.
- **설정 화면 토글**: 효과음 · 음악 · 진동 아래에 "알림" 추가
  - 켤 때 OS 권한이 없으면 권한 요청. 이미 OS에서 거절된 상태(`denied`)면 "기기 설정에서 알림을 허용해 주세요" 안내를 잠깐 띄운다.
  - 끄면 예약된 알림을 바로 취소한다.

## 작업 목록

### 1. 의존성 · 네이티브 설정
- [ ] `npm install @capacitor/local-notifications` → `npm run app:build` (cap sync)
- [ ] Android 알림 작은 아이콘: 흰색 단색 PNG(투명 배경)를 `android/app/src/main/res/drawable*/ic_stat_chicken.png`로 넣고, `capacitor.config.ts`의 `plugins.LocalNotifications.smallIcon`에 지정. (없으면 기본 아이콘이 흰 네모로 보일 수 있음. 앱 아이콘이 M6 작업이라 임시 아이콘으로 시작해도 됨)
- [ ] Android 알림 채널은 플러그인 기본 채널을 쓴다 (필요하면 `createChannel`로 "충전 알림" 채널 생성)

### 2. 순수 로직 (`src/meta/goldenFeed.ts`) — 테스트 가능하게
- [ ] `msToFull(s, now): number | null` 추가: 가득 차기까지 남은 ms (상한 이상이면 null)
  - = `msToNext` + (상한 − 현재 개수 − 1) × 충전 간격
- [ ] 알림 시각 계산 함수 (새 파일 `src/meta/notifyTime.ts` 등): `fullNotifyAt(fullAt: number, now: number): number | null`
  - 10분 미만이면 null, 22:00 ~ 08:00이면 다음 08:00으로 (기기 로컬 시간 기준)
- [ ] `tests/meta.test.ts` (또는 새 테스트 파일)에 단위 테스트: 상한 / 0개 / 중간 개수, 10분 경계, 21:59 · 22:00 · 07:59 · 08:00 경계, 자정 넘김

### 3. 저장 데이터 (`src/meta/save.ts`)
- [ ] `Settings`에 `notify: boolean` 추가 (기본 false)
- [ ] 저장에 `notifyAsked: boolean` 추가 (권한을 물어봤는지, 기본 false)
- [ ] `parseSave`에서 없으면 기본값. **필드 추가만이므로 `SAVE_VERSION`은 올리지 않는다** (올리면 진행 상황이 지워짐)
- [ ] `store`에 읽기 · 쓰기 함수 추가, 저장 테스트 보강

### 4. 알림 모듈 (새 파일 `src/notifications.ts`)
- [ ] `isNativeApp()`이 아니거나 `USES_DRUMSTICKS`가 false면 모든 함수가 아무것도 하지 않음
- [ ] `permissionState()`, `requestPermission()`, `scheduleGoldenFeedFull()`, `cancelGoldenFeedFull()`
- [ ] 플러그인 호출은 모두 `try/catch` — 실패해도 게임은 계속 (광고 모듈 `src/ads.ts`와 같은 방식)
- [ ] 알림 문구는 예약 시점의 현재 언어로 `tr()`에서 가져온다

### 5. 앱 상태 연결 (`src/native.ts`)
- [ ] 기존 `appStateChange` 리스너에 추가: 백그라운드 → `scheduleGoldenFeedFull()`, 앞으로 → `cancelGoldenFeedFull()`

### 6. UI
- [ ] 권한 안내 카드 (pre-prompt): 황금모이 0개 광고 카드가 처음 뜰 때 한 번 (`GameScene` 쪽 0개 처리 위치). 광고 버튼과 겹치지 않게 배치하거나 광고 카드보다 먼저 보여준다
- [ ] 설정 화면 (`src/scenes/SettingsScene.ts`) 토글에 "알림" 추가. 앱 모드에서만 표시. 지금 토글 위치(680 · 800 · 920) 아래로 화면이 넘치지 않는지 확인
- [ ] 7개 언어 문자열 추가 (`src/i18n/locales/*.ts`)
  - `settings.notify` — 알림
  - `notify.prompt.title` / `notify.prompt.body` — "황금모이가 가득 차면 알려드릴까요?"
  - `notify.prompt.yes` / `notify.prompt.no` — 알림 받기 / 괜찮아요
  - `notify.denied` — 기기 설정에서 알림을 허용해 주세요
  - `notify.goldenFeed.title` / `notify.goldenFeed.body` — 예: "🌾 황금모이가 가득 찼어요!" / "엄마닭이 알을 기다리고 있어요."
- [ ] `?lang=pseudo`로 넘침 확인, `tests/i18n.test.ts`가 새 키 누락을 잡는지 확인

## 확인 방법
- [ ] `npm test`, `npm run lint`, `npm run typecheck` 통과
- [ ] 웹(`npm run dev`, `?platform=app` 포함)에서 오류 없이 알림 관련 UI가 안 보이는지 (웹에는 알림 없음)
- [ ] **iOS 시뮬레이터**: 권한 안내 → 허용 → 황금모이를 쓰고 홈으로 → 알림 도착 확인
  - 테스트 편의: 개발 빌드에서만 충전 간격을 줄이는 방법(예: URL/환경변수)이나 "10분 미만 무시" 규칙을 끄는 개발 옵션을 두면 기다리지 않아도 된다
- [ ] **Android 에뮬레이터 (API 33 이상)**: 같은 흐름 + `POST_NOTIFICATIONS` 권한 팝업 확인, 작은 아이콘 표시 확인
- [ ] 앱으로 돌아오면 예약된 알림이 취소되는지 (돌아온 뒤 예정 시각이 지나도 알림이 오지 않음)
- [ ] 설정에서 끄면 알림이 오지 않는지, OS에서 거절한 상태에서 켜면 안내가 뜨는지
- [ ] 22시 이후에 가득 차는 경우 08:00으로 미뤄지는지 (단위 테스트로 확인, 기기에서는 선택)

## 완료 기준
- 실제 앱(시뮬레이터 · 에뮬레이터)에서 황금모이를 쓰고 나가면, 가득 차는 시각에 7개 언어 중 현재 언어로 알림이 온다.
- 첫 실행에는 권한을 묻지 않고, 황금모이를 처음 다 썼을 때 안내 → OS 권한 순서로 묻는다.
- 설정에서 알림을 끄고 켤 수 있다.
- GDD 9.6에 구현 결과를 기록한다.

## 2단계 메모 (경로보기 아이템 구현 시)
- 경로보기 아이템은 구현되었다 (GDD 4.3.1): 상한 3개, 1시간마다 1개 충전. `store.pathItems()` / `store.msToNextPathItem()`, 가득 차기까지 남은 시간은 `msToFull`과 같은 방식으로 `PATH_ITEM`으로 계산한다.
- 알림 ID `2`로 같은 구조를 재사용한다.
- 황금모이와 경로보기가 비슷한 시각(예: 30분 이내)에 가득 차면 **알림 하나로 합친다** ("황금모이와 경로보기가 모두 가득 찼어요!"). 알림이 연달아 오면 꺼 버리는 유저가 많다.
- 권한 안내 카드 문구를 경로보기 기준으로 바꿀지 그때 정한다.

## 하지 않는 것
- 원격 푸시 (FCM / APNs), 푸시 토큰 수집, 서버. 단 **새 스테이지 알림만** 예외로 FCM 토픽 구독 방식으로 한다 ([monitoring-and-push.md](monitoring-and-push.md) D). 토큰은 우리가 받지 않고 서버도 두지 않는다
- 이벤트 · 마케팅 알림, 반복 알림 ("며칠째 안 들어왔어요" 류) — 필요해지면 따로 기획
