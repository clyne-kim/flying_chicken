import type { KeyValueStore } from '../meta/save';
import type { StageNotes } from '../stages/stageNotes';

/** 난도 보고서 손글 문구의 초안 (docs/plans/stage-editor.md) */
export const NOTES_KEY = 'flyingChicken.editor.notes';

export interface NotesDraft {
  /** 편집을 시작한 원본의 JSON */
  readonly base: string;
  readonly notes: StageNotes;
}

const isText = (v: unknown): v is string => typeof v === 'string';

const isNotes = (n: Partial<StageNotes> | undefined): n is StageNotes =>
  !!n &&
  !!n.playCheck &&
  Object.values(n.playCheck).every(isText) &&
  Array.isArray(n.ranges) &&
  n.ranges.every((r) => Number.isInteger(r.from) && Number.isInteger(r.to) && isText(r.note)) &&
  isText(n.unplayed?.note) &&
  Array.isArray(n.unplayed?.ids) &&
  n.unplayed.ids.every(Number.isInteger) &&
  isText(n.fenceTaskNote) &&
  Array.isArray(n.tasks) &&
  n.tasks.every(isText);

/** 원본과 같아진 초안(직접 올려 반영됨)은 읽지 않는다 */
export const loadNotes = (store: KeyValueStore | null, original: StageNotes): NotesDraft | null => {
  try {
    const d = JSON.parse(store?.getItem(NOTES_KEY) ?? '') as Partial<NotesDraft>;
    return isText(d.base) && isNotes(d.notes) && JSON.stringify(d.notes) !== JSON.stringify(original) ? { base: d.base, notes: d.notes } : null;
  } catch {
    return null;
  }
};

/** 원본과 같아지면 초안을 비운다. 저장하지 못하면 saved: false */
export const saveNotes = (store: KeyValueStore | null, original: StageNotes, prev: NotesDraft | null, notes: StageNotes): { draft: NotesDraft | null; saved: boolean } => {
  const base = JSON.stringify(original);
  const draft = JSON.stringify(notes) === base ? null : { base: prev?.base ?? base, notes };
  try {
    store?.setItem(NOTES_KEY, draft ? JSON.stringify(draft) : '');
    return { draft, saved: store !== null };
  } catch {
    return { draft, saved: false };
  }
};

/** 스테이지의 확인 이유. 비우면 지운다 */
export const setPlayCheck = (n: StageNotes, id: number, text: string): StageNotes => {
  const rest = Object.fromEntries(Object.entries(n.playCheck).filter(([k]) => k !== String(id)));
  const value = text.trim();
  if ((n.playCheck[String(id)] ?? '') === value) return n;
  const next = value ? { ...rest, [String(id)]: value } : rest;
  // 번호 순서를 유지해야 파일에서 바뀐 줄만 보인다 (정수 키는 객체가 번호 순으로 늘어놓는다)
  return { ...n, playCheck: next };
};

export const setUnplayed = (n: StageNotes, id: number, unplayed: boolean): StageNotes => {
  if (n.unplayed.ids.includes(id) === unplayed) return n;
  const ids = unplayed ? [...n.unplayed.ids, id].sort((a, b) => a - b) : n.unplayed.ids.filter((x) => x !== id);
  return { ...n, unplayed: { ...n.unplayed, ids } };
};
