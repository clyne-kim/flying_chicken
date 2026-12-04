import data from './stageNotes.json';

/**
 * 난도 보고서에 손으로 쓰는 문구. 플레이 데이터(stages.json)와 따로 두어,
 * 문구를 고쳐도 게시 상태 · rev에 영향이 없다. 수치는 적지 않는다 (분석 결과가 대신한다).
 */
export interface StageNotes {
  /** 스테이지 번호 → 직접 플레이로 확인하면 좋은 이유. 확인이 끝나면 지운다 */
  readonly playCheck: Readonly<Record<string, string>>;
  /** 구간 전체에 붙는 이유 */
  readonly ranges: readonly { readonly from: number; readonly to: number; readonly note: string }[];
  /** 아직 직접 플레이해 보지 않은 스테이지 */
  readonly unplayed: { readonly note: string; readonly ids: readonly number[] };
  /** "남은 작업"의 울타리 항목에 덧붙이는 말 */
  readonly fenceTaskNote: string;
  /** "남은 작업"의 그 밖의 항목 */
  readonly tasks: readonly string[];
}

export const STAGE_NOTES: StageNotes = data;
