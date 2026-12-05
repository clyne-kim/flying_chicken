import type { StageRow } from '../stages/difficulty';
import type { StageNotes } from '../stages/stageNotes';
import type { CheckResult } from './check';
import { button, field, h } from './dom';
import { setPlayCheck, setUnplayed } from './notes';

/** 검증 · 난도 시트 */
export interface CheckContext {
  readonly id: number;
  readonly running: boolean;
  /** 지금 초안의 검증 결과. 없으면 아직 안 했거나 그 뒤에 고쳤다 */
  readonly result: CheckResult | null;
  readonly error: string;
  /** 보여줄 난도: 검증했으면 지금 초안, 아니면 배포 보고서(원본과 같을 때만) */
  readonly row: StageRow | null;
  readonly rowSource: string;
  readonly notes: StageNotes;
  readonly notesChanged: boolean;
  readonly notesOutdated: boolean;
  readonly fencePending: boolean;
  run(): void;
  editNotes(next: StageNotes): void;
  copyNotes(): void;
  copyFence(): void;
}

const LEVEL = { ok: '✔ 목표 충족', target: '△ 목표 미달', floor: '✖ 하한 미달' } as const;
const list = (items: readonly string[], className = ''): HTMLElement => h('ul', { className }, ...items.map((t) => h('li', {}, t)));
const note = (text: string, className = ''): HTMLElement => h('p', { className: `note ${className}` }, text);

const textArea = (value: string, apply: (v: string) => void): HTMLTextAreaElement => {
  const el = h('textarea', { value });
  el.onchange = () => apply(el.value);
  return el;
};

const verdict = (c: CheckContext): HTMLElement[] => {
  if (c.running) return [note('분석 중…')];
  if (c.error) return [note(`검증하지 못했습니다: ${c.error}`, 'danger')];
  if (!c.result) return [note('이 초안은 아직 검증하지 않았습니다.')];
  const { problems, notices, ms } = c.result;
  return [
    problems.length ? note(`✖ 설계 규칙 ${problems.length}건 위반`, 'ok danger') : note('✔ 설계 규칙 통과', 'ok'),
    list(problems, 'danger'),
    list(notices),
    note(`분석 ${(ms / 1000).toFixed(1)}초. 최종 판정은 PR의 CI입니다.`),
  ];
};

const numbers = (c: CheckContext): HTMLElement[] => {
  const r = c.row;
  if (!r) return [note('난도 수치는 검증하면 계산합니다.')];
  return [
    h('h2', {}, `난도 (${c.rowSource})`),
    note(`★3 폭 ${r.star3Deg.toFixed(1)}° · 클리어 폭 ${r.clearDeg.toFixed(1)}° · ${LEVEL[r.level]}`),
    note(`N ${r.bounceLimit} · B ${r.minBounces} · ${r.gimmicks}`),
    ...(r.reasons.length ? [list(r.reasons)] : []),
  ];
};

const notesEditor = (c: CheckContext): HTMLElement[] => {
  const n = c.notes;
  const unplayed = h('input', { type: 'checkbox', checked: n.unplayed.ids.includes(c.id) });
  unplayed.onchange = () => c.editNotes(setUnplayed(n, c.id, unplayed.checked));
  const common = h(
    'details',
    {},
    h('summary', {}, '여러 판에 붙는 문구 · 남은 작업'),
    h(
      'div',
      { className: 'fields' },
      ...n.ranges.map((range, i) =>
        field(`${range.from}~${range.to}번 확인 이유`, textArea(range.note, (v) => c.editNotes({ ...n, ranges: n.ranges.map((r, k) => (k === i ? { ...r, note: v.trim() } : r)) })), true),
      ),
      field('미플레이 표시 문구', textArea(n.unplayed.note, (v) => c.editNotes({ ...n, unplayed: { ...n.unplayed, note: v.trim() } })), true),
      field('울타리 작업에 덧붙이는 말', textArea(n.fenceTaskNote, (v) => c.editNotes({ ...n, fenceTaskNote: v.trim() })), true),
      field('남은 작업 (한 줄에 하나)', textArea(n.tasks.join('\n'), (v) => c.editNotes({ ...n, tasks: v.split('\n').map((t) => t.trim()).filter(Boolean) })), true),
    ),
  );
  return [
    h('h2', {}, '문구 수정'),
    ...(c.notesOutdated ? [note('문구 초안을 만든 뒤 원본이 바뀌었습니다.', 'danger')] : []),
    h('div', { className: 'fields' }, field(`${c.id}번 확인 이유`, textArea(n.playCheck[String(c.id)] ?? '', (v) => c.editNotes(setPlayCheck(n, c.id, v))), true), field('아직 직접 플레이 안 함', unplayed, true)),
    common,
    h(
      'div',
      { className: 'row' },
      button(c.notesChanged ? 'stageNotes.json 복사 (수정됨)' : 'stageNotes.json 복사', () => c.copyNotes()),
      ...(c.fencePending ? [button('이 번호를 뺀 울타리 목록 복사', () => c.copyFence())] : []),
    ),
    h('textarea', { id: 'export', hidden: true, readOnly: true }),
  ];
};

export const checkSheet = (c: CheckContext): HTMLElement[] => {
  const run = button(c.running ? '분석 중…' : '검증 실행', () => c.run());
  run.disabled = c.running;
  return [h('div', { className: 'row' }, run), ...verdict(c), ...numbers(c), ...notesEditor(c)];
};
