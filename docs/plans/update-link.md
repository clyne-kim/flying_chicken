# 작업 계획: 새 버전이 나오면 업데이트로 이동

> 작성 2026-12-03 · 상태: **구현 완료 · 실기기 확인 대기 (2026-12-06)** · 관련 문서: [전부 클리어 화면](all-clear.md), GDD M6

## 목표
전부 클리어 화면의 "업데이트를 기다려 주세요" 카드에서, **실제로 새 버전이 있으면** [업데이트] 버튼으로 스토어에 보낸다. 없으면 지금 문구를 그대로 둔다.

## 구현 (2026-12-06)
- **확인:** 앱을 시작할 때 `https://clyne-kim.github.io/flying_chicken/version.json`을 한 번 읽어 `App.getInfo().version`과 비교한다 (`src/meta/appUpdate.ts`, `src/update.ts`). 오프라인 · 조회 실패 · 형식 오류면 아무것도 바꾸지 않는다.
- **안내:** 타이틀에 팝업([업데이트] · [나중에]). [나중에]를 누른 버전은 타이틀에서 다시 띄우지 않는다. 전부 클리어 화면은 "업데이트를 기다려 주세요" 카드 대신 업데이트 버튼을 계속 보인다. 강제 업데이트는 없다.
- **이동:** `version.json`의 `url`을 연다. App Store · Play 스토어 주소만 허용한다. 비어 있으면 안내하지 않는다.
- **웹:** 앱 전용. 배포 웹에서는 `?platform=app&appversion=0.9` (`&os=ios`)로 확인한다.

## 출시 · 업데이트 때 할 일
1. 새 버전의 `versionName`(Android) · `MARKETING_VERSION`(iOS)을 올려 빌드한다.
2. **스토어 심사를 통과해 내려받을 수 있게 된 뒤** `public/version.json`의 그 플랫폼 `latest`를 올려 머지한다.
3. iOS는 App Store 주소가 정해지면 `ios.url`을 채운다 (앱 업데이트 없이 반영).

## 남은 일
- [ ] 실기기(iOS · Android)에서 [업데이트]가 스토어 앱을 여는지 확인. 안 되면 `@capacitor/app-launcher`를 검토한다
- [ ] App Store 주소 채우기 (M6)
- [ ] `update.*` 문구 번역 검수
