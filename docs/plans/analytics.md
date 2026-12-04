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
"한 판"은 GDD 4.3.1과 같다: 다시 하기 · 설정 왕복은 같은 판, 클리어하거나 스테이지를 나가면 끝. 참 / 거짓 값은 1 / 0으로 보낸다.

| 이벤트 | 시점 | 파라미터 |
|---|---|---|
| `stage_start` | 한 판 시작 | `stage`, `preview`(기본 점선 튕김 수), `cleared_before` |
| `stage_end` | 클리어 또는 스테이지 선택으로 나감 | `stage`, `result`(clear / quit), `preview`, `cleared_before`, `shots`, `fails`, `aim_cancels`, `seconds`, `path_used`, `path_declined`, `feed_empty`, 클리어면 `stars`(이번 발사), `bounces`, `min_bounces` |
| `stage_background` | 판 도중 앱이 백그라운드로 감 | `stage`, `shots`, `fails`, `seconds`, `feed_empty` |
| `feed_empty` | 발사해서 황금모이가 0개가 됨 | `stage`, `total_shots`, `minutes_since_first`, `first_time` |
| `feed_empty_card` | 0개 카드가 보임 (한 판에 한 번) | `stage`, `pass_offer` |
| `reward_ad_tap` | 광고 버튼 누름 | `placement`(feed / path), `stage` |
| `reward_ad_result` | 광고 끝 | `placement`, `stage`, `result`(rewarded / cancelled / failed) |
| `path_card` | 경로보기 카드가 열림 | `stage`, `via`(suggest / button), `item_count`, `refills_left`, `pass_offer` |
| `path_card_action` | 카드에서 고름 | `stage`, `via`, `action`(use / ad / refill / close / pass) |
| `path_used` | 경로보기가 켜짐 | `stage`, `via`, `how`(owned / ad / pass), `refills_left` |
| `pass_offer` | 설정에 구매 버튼이 보임 (앱 실행당 한 번) | `placement`(settings) |
| `pass_card` | 구매 카드가 열림 | `placement`(feed / path / settings) |
| `pass_buy_tap` | 구매 버튼 누름 | `placement` |
| `pass_buy_result` | 구매 끝 | `placement`, `result`(purchased / cancelled / pending / failed) |
| `pass_restore_result` | 복원 끝 | `placement`, `result`(restored / none / failed) |

사용자 속성: `max_stage`(클리어한 가장 높은 스테이지), `ad_free`(1 / 0).

D1 · D7 잔존율과 세션은 Firebase 자동 수집을 쓴다.

### 읽는 법
- `seconds`: 스테이지 화면에서 일시정지 · 카드 · 소개 팝업이 없던 시간 (조준 · 비행 · 대기).
- 판 도중 이탈: `stage_start`는 있는데 `stage_end`가 없다. 마지막 `stage_background`로 그때 상태를 본다.
- 0개에서 이탈: `feed_empty_card` 뒤에 광고 · 구매 없이 `stage_background` / `stage_end`(`feed_empty` = 1).
- `stage_background`는 한 판에 여러 번 올 수 있다 (돌아오면 판이 이어진다).
- `total_shots` · `minutes_since_first`는 지표 수집이 들어간 버전을 처음 실행한 때부터 센다.
- `pass_offer`가 보이는 곳: `feed_empty_card.pass_offer`, `path_card.pass_offer`, `pass_offer`(설정).

## 4. 코드
- `src/analytics/events.ts`: 이벤트 이름 · 파라미터 타입
- `src/analytics/analytics.ts`: `track()`. 플러그인 `@capacitor-firebase/analytics`는 여기서만 쓴다. 실패해도 게임에 영향이 없다
- `src/analytics/stageRun.ts`: 한 판의 누적 값 (순수 로직, 테스트 대상)
- **확인 방법**: 배포된 웹에서 `?platform=app&analytics=log`를 붙이면 보낼 이벤트를 브라우저 콘솔에 찍는다 (전송하지 않음)

## 5. 출시 준비
직접 해야 할 계정 작업, 수신 확인, 출시 전에 정할 것(동의 처리 · IDFA · 웹 수집)은 [analytics-release.md](analytics-release.md)에 있다 (GDD M6).

## 참고
- [이벤트 수집 한도](https://support.google.com/analytics/answer/9267744) · [이름 규칙 · 예약어](https://support.google.com/analytics/answer/13316687) · [맞춤 정의](https://support.google.com/analytics/answer/14240153)
