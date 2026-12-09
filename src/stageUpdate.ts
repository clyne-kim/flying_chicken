/**
 * 새 스테이지 도착 안내 (docs/plans/stage-loader.md). 원격으로 받은 스테이지가 지금 쓰는 것보다 많을 때만 알린다.
 * 받은 것은 다시 켜야 쓰이므로, 안내 버튼은 앱(웹뷰)을 다시 불러온다.
 * 저장소 · 네트워크 · 화면은 밖에서 다룬다 (update.ts와 같은 모양).
 */

export interface StageSummary {
  readonly rev: number;
  readonly count: number;
}

/** 안내할지: 받은 것이 지금 쓰는 것보다 rev가 높고 스테이지가 늘었을 때만. 배치 수정 · 버그 수정은 조용히 적용된다 */
export const hasNewStages = (active: StageSummary, next: StageSummary): boolean => next.rev > active.rev && next.count > active.count;

let pending = false;
const listeners = new Set<() => void>();

/** 새 스테이지를 받았음을 알린다. 이번 실행 동안만 유지된다 (다시 켜면 받은 것이 곧 지금 쓰는 것이다) */
export const announceNewStages = (): void => {
  if (pending) return;
  pending = true;
  listeners.forEach((fn) => fn());
};

export const newStagesReady = (): boolean => pending;

/** 안내가 늦게 도착했을 때 알림. 돌려주는 함수로 해제한다 */
export const onNewStages = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** 앱을 다시 불러와 받은 스테이지로 시작한다. 진행은 바로바로 저장되므로 잃는 것이 없다 */
export const applyNewStages = (): void => {
  window.location.reload();
};
