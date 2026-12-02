/**
 * 울타리를 부수지 않고도 ★3이 되는 스테이지 (GDD 5.3 규칙 5, 11.1 TODO). 재배치가 끝나면 목록에서 지운다.
 * 이 목록의 스테이지는 규칙을 어기고 있어야 하며, 고쳐졌는데 목록에 남아 있으면 `tests/stages.test.ts`가 실패해 지우게 한다.
 * 난도 문서(`docs/STAGE_DIFFICULTY.md`) 생성기도 이 목록을 "남은 작업"으로 적는다.
 */
export const FENCE_REWORK_PENDING: ReadonlySet<number> = new Set([32, 34, 36, 39, 40, 41, 43, 46, 48, 50, 51, 52, 53, 55, 56, 58, 60]);
