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
  readonly notesOutdated: boolean;
  readonly fencePending: boolean;
  run(): void;
  /** 지금 문구에 변경을 적용한다. 시트는 다시 그리지 않는다 */
  editNotes(change: (notes: StageNotes) => StageNotes): void;
  copyNotes(): void;
  copyFence(): void;
}

const LEVEL = { ok: '✔ 목표 충족', target: '△ 목표 미달', floor: '✖ 하한 미달' } as const;
const list = (items: readonly string[], className = ''): HTMLElement => h('ul', { className }, ...items.map((t) => h('li', {}, t)));
const note = (text: string, className = ''): HTMLElement => h('p', { className: `note ${className}` }, text);

/** 치는 대로 저장한다: 포커스가 빠질 때 화면을 바꾸면 누르려던 버튼이 사라진다 */
const textArea = (value: string, apply: (v: string) => void): HTMLTextAreaElement => {
  const el = h('textarea', { value });
  el.oninput = () => apply(el.value);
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
  unplayed.onchange = () => c.editNotes((cur) => setUnplayed(cur, c.id, unplayed.checked));
  const text = (name: string, value: string, change: (cur: StageNotes, v: string) => StageNotes) =>
    field(name, textArea(value, (v) => c.editNotes((cur) => change(cur, v))), true);
  const common = h(
    'details',
    {},
    h('summary', {}, '여러 판에 붙는 문구 · 남은 작업'),
    h(
      'div',
      { className: 'fields' },
      ...n.ranges.map((range, i) =>
        text(`${range.from}~${range.to}번 확인 이유`, range.note, (cur, v) => ({ ...cur, ranges: cur.ranges.map((r, k) => (k === i ? { ...r, note: v.trim() } : r)) })),
      ),
      text('미플레이 표시 문구', n.unplayed.note, (cur, v) => ({ ...cur, unplayed: { ...cur.unplayed, note: v.trim() } })),
      text('울타리 작업에 덧붙이는 말', n.fenceTaskNote, (cur, v) => ({ ...cur, fenceTaskNote: v.trim() })),
      text('남은 작업 (한 줄에 하나)', n.tasks.join('\n'), (cur, v) => ({ ...cur, tasks: v.split('\n').map((t) => t.trim()).filter(Boolean) })),
    ),
  );
  return [
    h('h2', {}, '문구 수정'),
    ...(c.notesOutdated ? [note('문구 초안을 만든 뒤 원본이 바뀌었습니다.', 'danger')] : []),
    h(
      'div',
      { className: 'fields' },
      text(`${c.id}번 확인 이유`, n.playCheck[String(c.id)] ?? '', (cur, v) => setPlayCheck(cur, c.id, v)),
      field('아직 직접 플레이 안 함', unplayed, true),
    ),
    common,
    h('div', { className: 'row' }, button('stageNotes.json 복사', () => c.copyNotes()), ...(c.fencePending ? [button('이 번호를 뺀 울타리 목록 복사', () => c.copyFence())] : [])),
    h('textarea', { id: 'export', hidden: true, readOnly: true }),
  ];
};

/** 입력란은 두고 검증 결과 · 난도만 바꾼다 */
export const updateResults = (el: HTMLElement, c: CheckContext): void => {
  el.querySelector('#verdict')?.replaceChildren(...verdict(c));
  el.querySelector('#numbers')?.replaceChildren(...numbers(c));
  const run = el.querySelector<HTMLButtonElement>('#run');
  if (run) {
    run.disabled = c.running;
    run.textContent = c.running ? '분석 중…' : '검증 실행';
  }
};

export const checkSheet = (c: CheckContext): HTMLElement[] => {
  const run = button(c.running ? '분석 중…' : '검증 실행', () => c.run());
  run.id = 'run';
  run.disabled = c.running;
  return [h('div', { className: 'row' }, run), h('div', { id: 'verdict' }, ...verdict(c)), h('div', { id: 'numbers' }, ...numbers(c)), ...notesEditor(c)];
};
