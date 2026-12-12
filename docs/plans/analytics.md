# 지표 수집 (Firebase Analytics)

> 작성 2026-12-04 · 코드 구현, Firebase 프로젝트 연결 전. 이벤트를 바꾸면 이 문서와 `src/analytics/events.ts`를 같이 고친다.

## 1. 목적
| 결정할 것 | 보는 지표 |
|---|---|
| 어느 스테이지의 난이도를 고칠지 | 스테이지별 클리어율, 발사 · 실패 수, 소요 시간, 이탈 |
| 경로보기가 "선택지"로 남아 있는지 (기획 원칙 2) | 도움 카드 → 사용 / 광고 / 닫기, 아이템 없이 클리어한 비율 |
| 황금모이 수치(10개 · 3분)가 적절한지 | 0개가 되는 시점, 광고 완주율, 0개 상태에서 이탈 |
| 광고 프리패스 가격 · 버튼 위치 | 위치별 노출 → 카드 → 구매 결과 |

## 2. 범위
- **앱(iOS · Android)만** 보낸다. 웹 버전은 보내지 않는다.
- 빌드 환경변수 `VITE_ANALYTICS=on`인 앱 빌드에서만 보낸다. 이 스위치는 M6의 동의 처리(GDPR · ATT)를 붙이는 자리이기도 하다. 단 네이티브 SDK의 자동 수집(`first_open`, `session_start` 등)은 설정 파일이 있으면 이 스위치와 별개로 동작하므로, 동의 처리 때 함께 막아야 한다.
- 이름 · 이메일 등 개인 식별 정보와 사용자 ID는 보내지 않는다.
- 알림 지표는 알림 기능(9.6)을 만들 때 더한다.

## 3. 이벤트
"한 판"은 GDD 4.3.1과 같다: 다시 하기 · 설정 왕복은 같은 판, 클리어하거나 스테이지를 나가면 끝. 결과 화면에서 [다시 하기]를 누르면 새 판이다. 참 / 거짓 값은 1 / 0으로 보낸다.

### 3.1 스테이지: 어느 판의 난이도를 고칠까
| 이벤트 | 시점 | 파라미터 | 무엇을 보려고 | 어떤 결정에 쓰나 |
|---|---|---|---|---|
| `stage_start` | 한 판 시작 | `stage`, `layout`, `preview`, `cleared_before` | 스테이지별 도전 수. 클리어율 · 이탈의 분모 | 어디까지 오는지, 어디서 사람이 줄어드는지 |
| `stage_end` | 클리어 또는 스테이지 선택으로 나감 | `stage`, `layout`, `result`(clear / quit), `preview`, `cleared_before`, `shots`, `fails`, `aim_cancels`, `seconds`, `path_used`, `path_declined`, `feed_empty`, 클리어면 `stars`, `bounces`, `min_bounces` | 그 판이 얼마나 어려웠고 어떻게 끝났는지 | 어려운 판(각도 폭이 좁은 판 등) 재배치, ★3 기준 조정 |
| `stage_background` | 판 도중 앱이 백그라운드로 감 | `stage`, `layout`, `shots`, `fails`, `seconds`, `feed_empty` | 판을 끝내지 않고 앱을 떠나는 순간의 상태. 돌아오지 않으면 `stage_end`가 없다 | 이탈이 몰리는 스테이지 · 상황 찾기 |

| 파라미터 | 뜻 | 수집하는 이유 |
|---|---|---|
| `stage` | 스테이지 번호 | 모든 분석의 기준. 클리어 각도 폭 · B · N([난도 보고서](https://clyne-kim.github.io/flying_chicken/difficulty/))과 맞춰 보면 설계 지표가 실제 난이도를 예측하는지 알 수 있다 |
| `layout` | 스테이지 배치 식별값 (배치 · N · B가 바뀌면 달라짐) | 원격 갱신([계획](stage-loader.md)) 전후의 같은 번호 판을 섞지 않기 위해 |
| `preview` | 기본 점선 튕김 수 (3 / 2 / 1) | 점선이 줄어드는 구간(11, 21)에서 난이도가 얼마나 뛰는지 (기획 원칙 3) |
| `cleared_before` | 판을 시작할 때 이미 깬 스테이지인지 | 재플레이(★3 도전)를 첫 도전과 섞지 않기 위해. 난이도는 0인 판으로 본다 |
| `result` | 클리어 / 나감 | 클리어율 |
| `shots` | 이 판의 발사 수 (성공한 발사 포함) | 체감 난이도. 황금모이를 얼마나 쓰게 하는 판인지 |
| `fails` | 엄마닭이 사라진 횟수 | 막히는 정도. 도움 제안 기준(5연속 실패)이 적절한지 |
| `aim_cancels` | 닭 가까이에서 손을 떼 발사를 취소한 횟수 | 1~3스테이지에서 많으면 조작을 헷갈려 한다는 신호 → 튜토리얼 · 취소 영역 조정 |
| `seconds` | 일시정지 · 카드 · 소개 팝업이 없던 시간 | 발사 수는 적어도 오래 고민하는 판 찾기 |
| `path_used` | 이 판에서 경로보기를 썼는지 | 아이템 없이도 깨는지 (기획 원칙 1 · 2), 아이템 사용률 |
| `path_declined` | 경로보기 카드를 [괜찮아요] · 뒤로 가기로 닫은 적이 있는지 | 도움을 거절한 사람이 계속하는지, 나가는지 |
| `feed_empty` | 판이 끝날 때(백그라운드로 갈 때) 발사할 황금모이가 없는지 | 난이도 때문에 나갔는지, 황금모이가 없어서 나갔는지 구분 |
| `stars` | 이번 발사로 받은 별 (최고 기록 아님) | "클리어는 쉽게, ★3은 어렵게"(GDD 4.4)가 맞는지 |
| `bounces`, `min_bounces` | 이번 발사의 별점 튕김 수와 B | B보다 얼마나 여유 있게 깨는지 → N · ★2 기준 조정 |

### 3.2 경로보기: 아이템이 "선택지"로 남아 있는가
| 이벤트 | 시점 | 파라미터 | 무엇을 보려고 | 어떤 결정에 쓰나 |
|---|---|---|---|---|
| `path_card` | 경로보기 카드가 열림 | `stage`, `via`, `item_count`, `refills_left`, `pass_offer` | 도움 제안이 얼마나 자주 뜨는지, 스스로 찾는지 | 제안 기준(5연속 실패), 버튼 발견성 |
| `path_card_action` | 카드에서 고름 | `stage`, `via`, `action`(use / ad / refill / close / pass) | 사용 · 광고 · 거절의 비율 | 카드 문구 · 제안 방식 조정 |
| `path_used` | 경로보기가 켜짐 | `stage`, `via`, `how`(owned / ad / pass), `refills_left` | 어느 판에서, 어떤 방법으로 얻어 쓰는지 | 보유 상한(3) · 충전 시간(1시간) · 하루 3회 한도 조정 |

- `via`: `suggest`(5연속 실패 제안) / `button`(직접 누름). 강요로 느끼는지 보려면 둘을 나눠 본다.
- `item_count`, `refills_left`: 카드가 열릴 때의 보유 수와 남은 즉시 충전 횟수. `path_used.refills_left`는 쓴 뒤의 값. 둘 다 0이면 한도에 막힌 것.
- `action`: `ad`는 광고 버튼을 누른 것이고 끝까지 봤다는 뜻이 아니다. `refill`은 프리패스 사용자의 즉시 충전, `pass`는 프리패스 보기.

### 3.3 황금모이 · 광고: 10개 · 3분이 적절한가
| 이벤트 | 시점 | 파라미터 | 무엇을 보려고 | 어떤 결정에 쓰나 |
|---|---|---|---|---|
| `feed_empty` | 발사해서 황금모이가 0개가 됨 | `stage`, `total_shots`, `minutes_since_first`, `first_time` | 처음 지급한 10개가 언제 바닥나는지, 어느 판에서 자주 바닥나는지 | 최초 지급량 · 상한 · 충전 시간 |
| `feed_empty_card` | 0개 카드가 보임 (한 판에 한 번) | `stage`, `pass_offer` | 광고 · 구매를 권할 기회의 수, 그 뒤의 이탈 | 광고 보상량(10개), 카드 구성 |
| `reward_ad_tap` | 광고 버튼 누름 | `placement`(feed / path), `stage` | 광고를 보겠다고 고르는 비율 | 보상의 매력, 광고 위치 |
| `reward_ad_result` | 광고 끝 | `placement`, `stage`, `result`(rewarded / cancelled / failed) | 완주 · 중도 닫기 · 로드 실패 | 실패가 많으면 광고 설정 점검, 광고 수익 추정 |

- `first_time`: 처음 0개가 된 것인지. 첫 경험 시점을 따로 보기 위해.
- `total_shots`, `minutes_since_first`: 그때까지의 발사 수와 지난 시간(분).
- 광고 노출 수 · 수익은 AdMob 콘솔에서 본다.

### 3.4 광고 프리패스: 가격과 버튼 위치
| 이벤트 | 시점 | 파라미터 | 무엇을 보려고 | 어떤 결정에 쓰나 |
|---|---|---|---|---|
| `pass_offer` | 설정에 구매 버튼이 보임 (앱 실행당 한 번) | `placement`(settings) | 설정 쪽 노출 | 위치별 비교 |
| `pass_card` | 구매 카드가 열림 | `placement`(feed / path / settings) | 어느 위치의 버튼을 누르는지 | 버튼 위치 · 문구 |
| `pass_buy_tap` | 구매 버튼 누름 | `placement` | 카드(가격 · 설명)를 보고 사려는 비율 | 가격(4,400원), 카드 설명 |
| `pass_buy_result` | 구매 끝 | `placement`, `result`(purchased / cancelled / pending / failed) | 결제 창에서의 포기 · 실패 | 가격, 결제 오류 점검 |
| `pass_restore_result` | 복원 끝 | `placement`, `result`(restored / none / failed) | 복원이 잘 되는지 | 복원 오류 점검 |

- 카드 안의 노출은 `feed_empty_card.pass_offer`, `path_card.pass_offer`가 1인 것을 센다.
- 매출은 RevenueCat 대시보드를 먼저 본다.

### 3.5 사용자 속성 · 자동 수집
| 항목 | 값 | 수집하는 이유 |
|---|---|---|
| `max_stage` | 클리어한 가장 높은 스테이지 | 진행도별로 지표를 나눠 보기 (초반 / 후반 사용자) |
| `ad_free` | 프리패스 보유 (1 / 0) | 프리패스 사용자는 황금모이 · 광고 흐름이 달라 따로 본다 |
| 자동 수집 | `first_open`, `session_start` 등 | D1 · D7 잔존율, 세션 |

### 3.6 주요 지표 계산
| 지표 | 계산 |
|---|---|
| 스테이지 클리어율 (첫 도전) | `stage_end`(clear) 수 ÷ `stage_start` 수, 둘 다 `cleared_before` = 0. 사람 기준으로도 본다 (한 번이라도 클리어한 사용자 ÷ 시작한 사용자) |
| 스테이지 이탈 | `stage_end`(quit) + `stage_end`가 없는 `stage_start` |
| 클리어까지 발사 수 | 클리어한 `stage_end`의 `shots` (`cleared_before` = 0). 앞서 나간 판의 발사는 따로 더해야 한다 |
| ★3 비율 | `stars` = 3인 클리어 ÷ 전체 클리어 |
| 아이템 없이 클리어한 비율 | `path_used` = 0인 클리어 ÷ 전체 클리어 (경로보기가 있는 11스테이지부터) |
| 도움 제안 수락률 | `path_used`(`via` = suggest) ÷ `path_card`(`via` = suggest) |
| 광고 완주율 | `reward_ad_result`(rewarded) ÷ `reward_ad_tap`, `placement`별 |
| 구매 흐름 | 노출 → `pass_card` → `pass_buy_tap` → `pass_buy_result`(purchased), `placement`별. 노출 단위가 위치마다 달라(판당 / 카드당 / 실행당) 위치끼리 비교할 때 주의 |

### 3.7 읽는 법 · 주의
- 판 도중 이탈: `stage_start`는 있는데 `stage_end`가 없다. 마지막 `stage_background`로 그때 상태를 본다. 앱을 다시 켜면 새 `stage_start`가 생기므로 판 수만 보면 클리어율이 낮게 나올 수 있다.
- 0개에서 이탈: `feed_empty_card` 뒤에 광고 · 구매 없이 `stage_background` / `stage_end`(`feed_empty` = 1).
- `stage_end`의 `feed_empty`는 클리어 보상을 준 **뒤**의 상태다. 최초 클리어는 +1을 받으므로 항상 0이다. 마지막 황금모이로 깼는지는 `feed_empty` 이벤트로 본다.
- `stage_background`는 한 판에 여러 번 올 수 있다 (돌아오면 판이 이어진다). 광고 · 결제 화면에서도 찍히는지는 확인 전이다 ([analytics-release.md](analytics-release.md) 2.4).
- `total_shots` · `minutes_since_first`는 지표 수집이 들어간 버전을 처음 실행한 때부터 센다.

### 3.8 소모 속도 · 구매 시점 (2026-12-12 결정, 구현 전)
유저 분포 · 구매자 수 · 콘텐츠 소모 속도를 보기 위한 추가 정의다. 이벤트 이름 · 파라미터는 구현 세션에서 확정하고, 확정하면 `events.ts`와 이 절을 같이 고친다. 상세 작업은 [monitoring-and-push.md](monitoring-and-push.md) C.

| 보고 싶은 것 | 방법 |
|---|---|
| 국가 · 언어 · 기기 분포 | Firebase 자동 수집(인구통계 보고서). 추가 코드 없음 |
| 구매자 수 · 매출 | **RevenueCat이 정답.** Firebase는 `pass_buy_result`(purchased) ÷ `pass_card`로 전환율만 본다 |
| 어느 판에서 막혀 사는지 | `pass_card` · `pass_buy_tap` · `pass_buy_result`에 `stage` 추가 |
| 설치 후 며칠에 어디까지 깼는지 | 저장 데이터에 `firstOpenAt`(기기 안에만), `stage_end`(clear)에 `day`(설치 후 일수) 추가 |
| 전부 깬 유저와 시점 | `all_clear` 이벤트 (마지막 번호당 1회: `stage`, `day`, `total_shots`) |
| 깊은 분석 | BigQuery 내보내기 (출시 전에 연결) |

- `firstOpenAt`은 출시 빌드에 들어가야 한다 (출시 뒤에는 소급 불가). `SAVE_VERSION`은 올리지 않는다.
- 사용자 ID · 이름 · 이메일은 계속 보내지 않는다.

## 4. 코드
- `src/analytics/events.ts`: 이벤트 이름 · 파라미터 타입
- `src/analytics/analytics.ts`: `track()`. 플러그인 `@capacitor-firebase/analytics`는 여기서만 쓴다. 실패해도 게임에 영향이 없다
- `src/analytics/stageRun.ts`: 한 판의 누적 값 (순수 로직, 테스트 대상)
- **확인 방법**: 배포된 웹에서 `?platform=app&analytics=log`를 붙이면 보낼 이벤트를 브라우저 콘솔에 찍는다 (전송하지 않음)

## 5. 출시 준비
직접 해야 할 계정 작업, 수신 확인, 출시 전에 정할 것(동의 처리 · IDFA · 웹 수집)은 [analytics-release.md](analytics-release.md)에 있다 (GDD M6).

## 참고
- [이벤트 수집 한도](https://support.google.com/analytics/answer/9267744) · [이름 규칙 · 예약어](https://support.google.com/analytics/answer/13316687) · [맞춤 정의](https://support.google.com/analytics/answer/14240153)
