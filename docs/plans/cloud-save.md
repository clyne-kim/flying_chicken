# 작업 계획: 클라우드 진행 저장 (iCloud · Play Games)

> 작성 2026-12-04 · 상태: **작업 예정 (M6 출시 준비 단계, 2026-12-05 결정)** · 관련 문서: [GDD 9.8](../GDD.md), [기획 원칙](../PRINCIPLES.md) 4
>
> 다른 세션에서 이 문서만 보고 작업할 수 있도록 정리했다. 작업이 끝나면 GDD 9.8에 구현 결과를 적고 이 문서의 상태를 "완료"로 바꾼다.

## 목표
- 게임에 로그인 화면과 자체 서버 없이, 앱을 다시 설치하거나 같은 플랫폼의 새 기기로 바꿔도 **진행 기록이 남게** 한다.
- 지금은 진행 · 별점 · 아이템 · 설정이 기기의 localStorage(`flyingChicken.save`)에만 있다. 광고 프리패스만 스토어 계정으로 복원된다 ([기획서](iap.md) 5장).
- OS 자동 백업(Android `allowBackup="true"` 등)이 localStorage를 되살리는지는 확인하지 않았으므로 믿지 않는다.

## 범위
| 단계 | 내용 | 시점 |
|---|---|---|
| **1단계 (이번 계획)** | 진행 기록 자동 저장 · 복원 (iOS: iCloud 키-값 저장소, Android: Play Games 저장된 게임) | M6 출시 준비 단계에서 작업, 출시에 포함 |
| 2단계 | 랭킹 · 업적 (Game Center, Play Games Services) | 출시 후 |

- 웹 버전은 지금처럼 localStorage만 쓴다.
- iOS ↔ Android 사이의 이동은 지원하지 않는다.

## 기술 선택
| | iOS | Android |
|---|---|---|
| 저장소 | iCloud 키-값 저장소 (`NSUbiquitousKeyValueStore`) | Play Games Services v2 저장된 게임 (Snapshots) |
| 필요한 계정 | iCloud (Game Center 불필요) | Play Games |
| 로그인하지 않으면 | 변경이 기기에만 남고, 로그인하면 iCloud와 맞춰진다 | 기기에만 저장 |
| 용량 한도 | 전체 1MB · 키 1024개 · 값 하나 1MB | 저장 하나 3MB (표지 이미지 800KB) |

- iOS에서 Game Center 저장 게임 대신 iCloud 키-값 저장소를 쓰는 이유: Game Center를 끈 유저의 기록도 남기고, 구현을 단순하게 하기 위해서다.
- **iOS 플러그인**: 저장소 안에 작은 Swift 플러그인을 만든다. 지금의 `LaunchSplashPlugin`처럼 `ios/App/App/AppDelegate.swift`에 클래스를 두고(새 파일은 Xcode 프로젝트 등록이 필요), `MainViewController.capacitorDidLoad()`에서 `bridge?.registerPluginInstance(...)`로 등록한다.
- **Android 플러그인: 미정.** 아래에서 고른다 (2026-12-04에 저장소 페이지를 읽은 결과이며 기기에서 써 보지 않았다).

| 후보 | 장점 | 걱정 |
|---|---|---|
| [modbender/capacitor-play-games](https://github.com/modbender/capacitor-play-games) 0.5.0 | Capacitor 8, 저장된 게임 지원 | 방치된 패키지의 포크, 별 1개, 빌드 검증 위주, Android 전용 |
| [byVik/capacitor-plugins](https://github.com/byVik/capacitor-plugins) play-games 0.1.1 | Capacitor 8, 저장된 게임 지원 | 별 0개, 로그인 상태 기능을 현재 패키지로 다시 검증하지 않았다고 밝힘, Android 전용 |
| 직접 작성 (`play-services-games-v2`) | 필요한 기능만, `LaunchSplashPlugin.java`처럼 `MainActivity`에서 등록 | 작성 · 유지 부담 |

## 동작 규칙
1. **기기 저장이 기본**: localStorage 저장은 그대로 두고 클라우드는 덧붙인다. 로그인 실패 · 취소 · 오프라인이어도 게임은 바로 시작한다. 게임 화면에서 로그인을 반복해서 요구하지 않는다.
2. **저장하는 값**: `v`(`SAVE_VERSION`)와 `progress`(`best`, `bestBounces`, `seenIntros`, `seenFarms`)만. `goldenFeed`, `pathItems`, `pathRefills`는 복제 악용을 막기 위해, `adFree`는 스토어가 기준이라, `settings`는 기기별 값이라 제외한다.
3. **합치기**: 항상 읽고 → 합치고 → 쓴다. 클라우드 값으로 기기 값을 덮어쓰지 않는다.
   - `best`: 스테이지별 높은 별점
   - `bestBounces`: 스테이지별 낮은 튕김 수
   - `seenIntros`, `seenFarms`: 합집합
   - **첫 쓰기는 클라우드를 확인한 뒤에**: 재설치 · 새 기기에서는 "클라우드가 비어 있음"과 "아직 도착하지 않음"이 똑같이 보일 수 있다. 확인 전에 쓰면 거의 빈 기록이 유일한 클라우드 사본을 덮어쓸 수 있다. 확인 전에는 기기에만 저장한다.
   - 확인 방법은 **미정**이다 (작업 목록 1). iOS의 [키-값 설계 안내](https://developer.apple.com/library/content/documentation/General/Conceptual/iCloudDesignGuide/Chapters/DesigningForKey-ValueDataIniCloud.html)(2015년 보관 문서)에서는 내려받기 완료를 알려 주는 신호를 찾지 못했다. 클라우드가 정말 빈 새 유저가 언제부터 쓸 수 있는지도 함께 정해야 한다. Android는 오프라인 · 첫 읽기 전의 쓰기를 어떻게 막을지 정한다.
4. **저장 버전**
   - 클라우드의 `v`가 지금 버전과 다르면 합치지 않는다 (`parseSave`와 같은 기준).
   - 앱 버전이 낮은 기기는 자기보다 높은 `v`의 클라우드 값을 덮어쓰지 않는다.
   - 앞으로 버전을 올릴 때, 뜻이 같은 형식 변경이면 변환 코드를 넣는다. v2처럼 별점 기준이 바뀌어 기록을 버려야 하면 이전 클라우드 값도 버린다.
5. **쓰는 때**: 진행 기록이 바뀐 때와 앱이 백그라운드로 갈 때. `store`의 `commit()`은 발사할 때마다 불리므로 거기에 바로 연결하지 않는다.
6. **읽는 때**: 앱 시작과 앱이 앞으로 올 때. 시작은 기다리지 않는다. 늦게 도착한 기록을 합치면 타이틀 · 스테이지 선택 화면을 다시 그린다. 진행 중인 판은 끊지 않는다.
   - iOS는 외부 변경 알림(`didChangeExternallyNotification`)도 받는다. 계정 변경 알림이 오면 어떻게 할지는 아래 확인 항목에서 정한다.
7. **실패 처리**: 앱에서만 동작하고, 플러그인 호출은 모두 `try/catch`로 감싼다 (`src/purchases.ts`와 같은 방식).
8. **초기화**: 앱에는 진행 초기화가 없다 (초기화 버튼은 웹 QA 전용). 그래서 앱의 진행 기록은 늘기만 하고, 클라우드 삭제 기능은 만들지 않는다. 앱에 초기화를 넣게 되면 이 규칙을 다시 정한다.

## 작업 목록

### 1. 결정
- [x] 1단계는 M6 출시 준비 단계에서 작업해 출시에 포함한다 (2026-12-05)
- [ ] Android 플러그인 선택
- [ ] 첫 쓰기를 허용하는 조건 (동작 규칙 3). 이 결정 전에는 클라우드 쓰기를 구현하지 않는다
- [ ] 클라우드 쪽 충돌 처리 단위 확인: 키마다 최신 값이 남는다면 스테이지별로 키를 나누는 방식을 검토

### 2. 순수 로직 (`src/meta/`)
- [ ] 클라우드 데이터 만들기 · 읽기 (깨진 값은 무시), 합치기 함수
- [ ] 단위 테스트: 합치기 규칙, 빈 클라우드, 깨진 값, 낮은 `v` · 높은 `v`

### 3. 연결
- [ ] 클라우드 모듈 (새 파일 `src/cloudSave.ts`): 플러그인은 여기서만 쓴다
- [ ] `store`에 합친 진행 기록을 반영하는 함수
- [ ] 시작 · 앞으로 올 때 읽기, 진행 변경 · 백그라운드에서 쓰기 (`src/native.ts`의 `appStateChange`)

### 4. iOS
- [ ] Swift 플러그인 (읽기 · 쓰기 · 외부 변경 알림). 키는 짧은 ASCII 문자열
- [ ] iCloud 키-값 저장소 권한(`com.apple.developer.ubiquity-kvstore-identifier`) 추가. Xcode · 개발자 계정 절차는 공식 안내 확인

### 5. Android ([설정 안내](https://developer.android.com/games/pgs/console/setup))
- [ ] Google Cloud에서 Play Games Services API 사용 설정
- [ ] Play Console에서 Play Games Services 구성, 저장된 게임 사용 설정 (메뉴 위치는 공식 안내 확인)
- [ ] OAuth 동의 화면 (`games`, `games_lite`, `drive.appdata`)
- [ ] Android OAuth 클라이언트 (패키지 이름 + SHA-1, 출시용 · 디버그용)
- [ ] 테스터 등록, 출시 전에 Play Games Services 설정 게시
- [ ] 플러그인 연결, SDK 초기화 · 로그인

### 6. 문서 · 정책
- [ ] 개인정보처리방침 · 스토어 데이터 수집 항목에 클라우드 저장 반영 여부 확인
- [ ] GDD 9.8에 구현 결과 기록

## 확인 방법
- [ ] `npm test`, `npm run lint`, `npm run typecheck` 통과
- [ ] 실제 기기 (iOS · Android): 진행 → 앱 삭제 → 재설치 → 기록 복원
- [ ] 같은 계정의 두 기기에서 서로 다른 스테이지를 진행한 뒤 합쳐지는지
- [ ] 로그인하지 않은 상태 · 오프라인에서 바로 시작하고 기기 저장이 유지되는지, 나중에 로그인하면 올라가는지
- [ ] 새로 설치한 뒤 클라우드 기록이 도착하기까지 걸리는 시간
- [ ] 새로 설치하고 클라우드 기록이 도착하기 전에 바로 스테이지를 클리어해도 클라우드의 기존 기록이 남는지
- [ ] 새로 설치한 뒤 오프라인에서 플레이하고 온라인이 되어도 기존 기록이 남는지
- [ ] iCloud · Play Games 계정을 바꾸거나 끈 경우의 동작 (지금 규칙대로면 이전 계정의 기록이 새 계정에 합쳐진다. 허용할지 결정)

## 완료 기준
- 두 플랫폼의 실제 기기에서 재설치 후 진행 기록이 복원된다.
- 클라우드를 쓸 수 없어도 게임의 시작과 진행에 차이가 없다.
- 합치기 함수와 기기의 기록은 어떤 순서로 합쳐도 별점이 낮아지거나 열린 스테이지가 닫히지 않는다.
- 새로 설치한 기기가 클라우드의 기존 기록을 덮어써 잃게 하지 않는다.

## 하지 않는 것
- 자체 서버, 게임 계정, 로그인 화면
- iOS ↔ Android 기록 이전 (백업 코드 방식 포함)
- 아이템 · 설정 동기화
- 랭킹 · 업적 (2단계에서 따로 기획)

## 2단계 메모 (랭킹 · 업적)
- 로그인하지 않아도 게임은 그대로 한다. 나중에 로그인하면 기기에 쌓인 기록을 올린다.
- 순위 기준은 그때 정한다. `bestBounces`와 별점은 이미 쌓이고 있다 (GDD 11.1).
- 참고: Google의 [Play Games Level Up](https://developer.android.com/games/playgames/continuity-requirements)은 선택 참여 프로그램이며, 참여 조건에 클라우드 저장(예외 있음)과 업적 10개 이상이 있다 (2026-12-04 확인). 참여할지는 따로 판단한다.
