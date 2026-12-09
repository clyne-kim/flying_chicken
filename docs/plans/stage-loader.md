# 작업 계획: 스테이지 원격 로더

> 작성 2026-12-05 · 상태: **코드 구현 · 머지(PR #60) · 실기기 확인 전** · 관련 문서: [GDD 5.5](../GDD.md), [지표 수집](analytics.md), [업데이트로 이동](update-link.md)

## 목표
앱 업데이트 없이 **기존 스테이지(1~60)를 수정**해 배포한다. 로더가 없는 앱은 원격 갱신을 받을 수 없으므로 첫 출시(M6) 빌드에 넣는다.

## 범위
| 변경 | 원격 갱신 |
|---|---|
| 기존 판의 배치 · N · B 수정 | 가능 |
| 61번 이후 추가 | 3농장을 담은 앱 (`MAX_STAGES` 90, `v3.json`)은 가능. 이전 앱은 불가 ([3농장 출시](farm3-rollout.md)) |
| 새 기믹 · 필드, 물리 · 판정 변경 | 불가 (앱 업데이트) |

웹 빌드는 늘 내장본을 쓴다 (`main`의 스테이지 확인용). 원격 갱신은 앱 모드(`PLATFORM === 'app'`, 웹의 `?platform=app` 포함)에서만 한다.

## 설계

### 파일
| 파일 | 내용 |
|---|---|
| `src/stages/stages.json` | 작업본. 앱 · 웹에 내장 (지금과 같은 배열) |
| `public/stages/v1.json` | 게시본 `{ schema, rev, stages }`. GitHub Pages로 서비스 |
| `src/stages/publishedRev.json` | 빌드 시점의 게시 `rev` (내장본의 rev) |

작업본과 게시본을 나눠, 스테이지를 머지해 웹에서 확인한 뒤 따로 게시한다.

- 2026-12-06: 눈더미(`snows`) 필드가 생겨 `schema` 2 · `public/stages/v2.json`으로 올렸다. `v1.json`은 이전 앱용으로 그대로 둔다. 아래 표의 `v1.json`은 지금 `v2.json`을 뜻한다.

### 적용 흐름 (앱)
1. 시작할 때: 캐시가 이 빌드의 검사를 통과하고 `rev`가 내장본보다 크면 캐시, 아니면 내장본. 실행 중에는 바뀌지 않는다.
2. 백그라운드(제한 8초): 게시본을 받아 검사를 통과하고 `rev`가 내장본보다 크면 캐시에 저장. 실패하면 기존 캐시 유지.
3. 새 데이터는 **다음 실행부터** 쓴다. 앱이 메모리에 남아 있으면 완전히 다시 켤 때까지 반영되지 않는다.

콘솔에 `[stages] using …`, `[stages] refresh: …`를 남긴다.

### 검사 (`stageFile.ts`)
파일 전체가 맞아야 쓴다: `schema` 일치, 번호가 1부터 순서대로, 개수는 내장본 이상 · 60 이하, 모르는 필드 · 기믹 · 블록 종류 없음, 숫자 형식, 좌표가 플레이 영역 안. **클리어 가능 여부는 앱이 확인하지 않는다.** CI가 맡는다.

### 호환
- 이전 앱이 다르게 해석할 변경(필드 추가, 물리 · 충돌 판정 변경)은 `STAGE_SCHEMA`와 게시 파일 이름(`v2.json`)을 올린다. `tools/publish-stages.mjs`의 `SCHEMA`도 같이 바꾼다. `v1.json`은 그대로 남겨 이전 앱이 계속 읽게 한다.
- 앱을 업데이트해 내장본의 `rev`가 캐시 이상이 되면 내장본을 쓴다.

### 기록
- 별점과 진행은 번호 기준으로 유지한다.
- 최소 별점 튕김 수(`bestBounces`)는 배치 식별값(`layoutKey`)과 함께 저장하고, 배치가 바뀌면 다음 클리어 기록으로 덮는다. 다시 깨기 전까지는 이전 배치의 기록이 남으므로, 랭킹에 쓸 때 `bestLayouts`를 비교한다.
- `SAVE_VERSION`은 올리지 않는다 (올리면 진행이 지워진다). `bestLayouts`가 없는 저장도 읽는다.
- 지표 `stage_start` · `stage_end` · `stage_background`에 `layout`을 보낸다.

## 게시 절차
1. `stages.json`을 고치는 PR: CI 통과 → 머지 → 배포 웹에서 확인. **기본 미리보기만으로 직접 클리어** ([원칙 1](../PRINCIPLES.md)).
2. 배포 후 [난도 보고서](https://clyne-kim.github.io/flying_chicken/difficulty/)에서 수치를 확인한다 (머지 전에는 `npm run docs:difficulty` → `dist/difficulty/`).
3. `npm run stages:publish` → 게시본 · `publishedRev.json`을 PR로 올려 머지한다.
4. 배포 후 최대 10분쯤(Pages 캐시) 지나면 앱이 받고, 그다음 실행부터 쓴다.

**스토어 빌드는 게시된 상태에서만 만든다.** `app:build`는 작업본과 게시본이 다르면 실패한다 (내장본의 내용과 `rev`가 어긋나지 않게). 게시 전의 판을 실기기에서 확인할 때는 로컬에서 `stages:publish` 후 빌드하고, 그 변경은 커밋하지 않으며 배포하지 않는다.

되돌리기: `stages.json`을 이전 내용으로 고치고 다시 게시한다 (`rev`는 계속 올라간다). `rev`를 낮추면 이미 받은 앱에 반영되지 않는다.

배포(`deploy.yml`)는 lint · 테스트를 통과해야 진행한다. `publishedStages.test.ts`는 게시본이 작업본과 다른 판도 지금 코드에서 풀리는지 확인한다 (설계 규칙 전체가 아니라 B · ★3 · 클리어 폭 · 직선 명중).

## 스테이지 수정 방법 (2026-12-05 결정)
전용 에디터는 두지 않고, AI 에이전트에게 번호와 원하는 방향을 요청해 위 게시 절차를 따른다. 모바일 웹 에디터를 만들었다가(PR #64 · #65) 삭제했다. 다시 필요하면 git 기록에서 되살릴 수 있다.

## 남은 일
- [x] **게시 주소 확정** (2026-12-05): `https://clyne-kim.github.io/flying_chicken/stages/v1.json`. 첫 출시는 자체 도메인을 쓰지 않는다. 앱에 고정되므로 저장소 · 계정 이름을 바꾸거나 Pages를 끄면 설치된 앱의 원격 갱신이 끊긴다
- [ ] 실기기(iOS · Android)에서 받기 → 다시 켜기 → 반영, 비행기 모드 시작 확인
- [x] 배포된 `stages/v1.json` 응답 확인 (2026-12-05): `application/json`, `access-control-allow-origin: *` (`capacitor://localhost`, `https://localhost` Origin 헤더로 요청). 앱에서의 실제 받기는 위 실기기 확인에 포함
- [ ] 스토어 심사 지침에서 데이터 원격 갱신에 문제가 없는지 확인
- [ ] `main` 브랜치 보호 (지금은 없어 PR 없이 게시할 수 있다)
- [x] 61번 이후 추가 (3농장, 2026-12-09, [farm3-rollout.md](farm3-rollout.md)): `schema 3` · `v3.json`, 이전 앱용 `v2.json`은 1~60만
- 후속: 새 버전 알림([update-link.md](update-link.md))의 버전 정보와 합칠지
