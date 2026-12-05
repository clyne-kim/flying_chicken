import type { RawStage } from '../stages/loadStages';

/** 에디터 화면(부모)과 시험 플레이(iframe) 사이의 약속 */
export interface TrialHost {
  editorTrial?: RawStage;
}
export const TRIAL_CLOSE = 'flyingChicken.trial.close';
