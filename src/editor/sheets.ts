import { ARENA, MAX_BOUNCE_LIMIT, type GimmickId } from '../core/stage';
import type { RawCurve, RawStage } from '../stages/loadStages';
import { checkSheet, type CheckContext } from './checkSheet';
import { button, field, h } from './dom';
import { anchorOf, canRemove, moveTo, setBlock, setCurve, type Addable, type BlockKind, type Ref } from './model';

/** 아래에서 올라오는 시트 (추가 · 속성 · 메뉴) */
export type SheetName = 'add' | 'props' | 'menu' | 'check';

export interface SheetContext {
  readonly stage: RawStage;
  readonly selected: Ref | null;
  readonly outdated: boolean;
  /** 초안이 있는 판 수와, 그중 지금 내용으로 검증을 통과한 판 수 */
  readonly drafted: number;
  readonly verified: number;
  commit(next: RawStage): void;
  select(ref: Ref | null): void;
  add(what: Addable): void;
  remove(): void;
  nudge(dx: number, dy: number): void;
  paste(text: string): void;
  allText(): string;
  discard(): void;
  notify(text: string): void;
  readonly check: CheckContext;
}

const BLOCKS: Record<BlockKind, string> = { wall: '벽', trampoline: '트램펄린', straw: '지푸라기', fence: '울타리' };
const ADDABLE: Record<Addable, string> = { ...BLOCKS, circle: '원 기둥', bump: '볼록', dent: '오목', portal: '포탈 쌍', corn: '옥수수', fox: '여우' };
const GIMMICKS: Record<GimmickId, string> = { trampoline: '트램펄린', straw: '지푸라기', fence: '울타리', portal: '포탈', corn: '옥수수', fox: '여우' };
const SIDES = { top: '위', bottom: '아래', left: '왼쪽', right: '오른쪽' } as const;

const numberInput = (value: number, apply: (v: number) => void): HTMLInputElement => {
  const input = h('input', { type: 'number', inputMode: 'numeric', value: String(value) });
  input.onchange = () => {
    const v = Number(input.value);
    if (input.value.trim() === '' || !Number.isFinite(v)) input.value = String(value);
    else apply(Math.round(v));
  };
  return input;
};

const choice = <T extends string>(options: Record<T, string>, value: T, apply: (v: T) => void): HTMLSelectElement => {
  const el = h('select');
  for (const [k, text] of Object.entries(options) as [T, string][]) el.add(new Option(text, k, false, k === value));
  el.onchange = () => apply(el.value as T);
  return el;
};

const describe = (s: RawStage, ref: Ref): string => {
  switch (ref.kind) {
    case 'egg':
      return '알';
    case 'launch':
      return '발사 위치';
    case 'corn':
      return `옥수수 ${ref.index + 1}`;
    case 'fox':
      return `여우 ${ref.index + 1}`;
    case 'portal':
      return `포탈 ${ref.index + 1}-${ref.end.toUpperCase()}`;
    case 'block':
      return `${BLOCKS[(s.blocks?.[ref.index]?.type ?? 'wall') as BlockKind]} ${ref.index + 1}`;
    case 'curve':
      return `곡면 ${ref.index + 1}`;
  }
};

const allRefs = (s: RawStage): Ref[] => {
  const indexed = (kind: 'block' | 'curve' | 'corn' | 'fox', list: readonly unknown[] | undefined): Ref[] => (list ?? []).map((_, index) => ({ kind, index }));
  return [
    { kind: 'egg' },
    { kind: 'launch' },
    ...indexed('block', s.blocks),
    ...indexed('curve', s.curves),
    ...(s.portals ?? []).flatMap((_, index): Ref[] => [{ kind: 'portal', index, end: 'a' }, { kind: 'portal', index, end: 'b' }]),
    ...indexed('corn', s.corns),
    ...indexed('fox', s.foxes),
  ];
};

const itemFields = (c: SheetContext, ref: Ref): HTMLElement[] => {
  const s = c.stage;
  if (ref.kind === 'block') {
    const b = s.blocks?.[ref.index];
    if (!b) return [];
    const set = (patch: Partial<typeof b>) => c.commit(setBlock(s, ref.index, patch));
    return [
      field('종류', choice(BLOCKS, (b.type ?? 'wall') as BlockKind, (type) => set({ type })), true),
      ...(['x', 'y', 'w', 'h'] as const).map((k) => field({ x: 'x', y: 'y', w: '너비', h: '높이' }[k], numberInput(b[k], (v) => set({ [k]: v })))),
    ];
  }
  if (ref.kind === 'curve') {
    const cv = s.curves?.[ref.index];
    if (!cv) return [];
    const set = (next: RawCurve) => {
      const result = setCurve(s, ref.index, next);
      if (result) c.commit(result);
      else {
        c.select(ref);
        c.notify('만들 수 없는 곡면 값입니다 (범위 · 깊이를 확인하세요)');
      }
    };
    if (cv.shape === 'circle') {
      return [
        field('중심 x', numberInput(cv.c[0], (v) => set({ ...cv, c: [v, cv.c[1]] }))),
        field('중심 y', numberInput(cv.c[1], (v) => set({ ...cv, c: [cv.c[0], v] }))),
        field('반지름', numberInput(cv.r, (v) => set({ ...cv, r: v }))),
      ];
    }
    const vertical = cv.side === 'left' || cv.side === 'right';
    return [
      field('모양', choice({ bump: '볼록', dent: '오목' }, cv.shape, (shape) => set({ ...cv, shape }))),
      field(
        '붙는 면',
        choice(SIDES, cv.side, (side) => {
          // 방향이 바뀌면 그 면의 가운데에 같은 길이로 놓는다
          const toVertical = side === 'left' || side === 'right';
          if (toVertical === vertical) return set({ ...cv, side });
          const mid = toVertical ? ARENA.y + ARENA.h / 2 : ARENA.x + ARENA.w / 2;
          const half = Math.min(cv.to - cv.from, toVertical ? ARENA.h : ARENA.w) / 2;
          set({ ...cv, side, from: Math.round(mid - half), to: Math.round(mid + half) });
        }),
      ),
      field('시작', numberInput(cv.from, (v) => set({ ...cv, from: v }))),
      field('끝', numberInput(cv.to, (v) => set({ ...cv, to: v }))),
      field('깊이', numberInput(cv.depth, (v) => set({ ...cv, depth: v }))),
    ];
  }
  const a = anchorOf(s, ref);
  if (!a) return [];
  return [
    field('x', numberInput(a[0], (v) => c.commit(moveTo(s, ref, [v, a[1]])))),
    field('y', numberInput(a[1], (v) => c.commit(moveTo(s, ref, [a[0], v])))),
  ];
};

const props = (c: SheetContext): HTMLElement[] => {
  const s = c.stage;
  const refs = allRefs(s);
  const index = refs.findIndex((r) => JSON.stringify(r) === JSON.stringify(c.selected));
  const picker = h('select');
  picker.add(new Option('스테이지 전체', '-1'));
  refs.forEach((r, i) => picker.add(new Option(describe(s, r), String(i))));
  picker.value = String(index);
  picker.onchange = () => c.select(refs[Number(picker.value)] ?? null);
  const head = h('div', { className: 'fields' }, field('대상', picker, true));

  if (c.selected && index >= 0) {
    const nudges = h(
      'div',
      { className: 'row' },
      button('←', () => c.nudge(-1, 0)),
      button('↑', () => c.nudge(0, -1)),
      button('↓', () => c.nudge(0, 1)),
      button('→', () => c.nudge(1, 0)),
      ...(canRemove(c.selected) ? [button(c.selected.kind === 'portal' ? '포탈 쌍 삭제' : '삭제', () => c.remove(), 'danger')] : []),
    );
    return [head, nudges, h('div', { className: 'fields' }, ...itemFields(c, c.selected))];
  }

  const number = (key: 'bounceLimit' | 'designMinBounces', name: string) =>
    field(
      name,
      numberInput(s[key], (v) => {
        const next = { ...s, [key]: Math.max(0, Math.min(MAX_BOUNCE_LIMIT, v)) };
        if (next.designMinBounces > next.bounceLimit) {
          c.select(null);
          c.notify('B는 N보다 클 수 없습니다');
        } else c.commit(next);
      }),
    );
  const corn = h('input', { type: 'checkbox', checked: s.requiresCorn === true });
  corn.onchange = () => c.commit({ ...s, requiresCorn: corn.checked });
  const note = h('input', { type: 'text', value: s.note ?? '' });
  note.onchange = () => c.commit({ ...s, note: note.value });
  return [
    head,
    h(
      'div',
      { className: 'fields' },
      number('bounceLimit', 'N (튕김 한도)'),
      number('designMinBounces', 'B (★3 튕김 수)'),
      field('★3에 옥수수 필요', corn),
      field('소개 기믹', choice({ '': '없음', ...GIMMICKS }, s.newGimmick ?? '', (v) => c.commit({ ...s, newGimmick: v === '' ? null : v }))),
      field('메모', note, true),
    ),
  ];
};

const menu = (c: SheetContext): HTMLElement[] => {
  const area = h('textarea', { placeholder: '스테이지 하나의 JSON', spellcheck: false });
  const copy = (text: string, what: string) => () => {
    area.value = text;
    navigator.clipboard.writeText(text).then(
      () => c.notify(`${what}을(를) 복사했습니다`),
      () => {
        area.select();
        c.notify('자동 복사가 안 됩니다. 아래 글을 길게 눌러 복사하세요');
      },
    );
  };
  return [
    h('p', { className: 'note' }, '게시 기능은 아직 없습니다. 복사해 GitHub에 올리면 CI가 판정합니다.'),
    ...(c.drafted > c.verified ? [h('p', { className: 'note danger' }, `수정한 ${c.drafted}판 중 ${c.drafted - c.verified}판은 지금 내용으로 검증을 통과하지 않았습니다.`)] : []),
    ...(c.outdated ? [h('p', { className: 'note danger' }, '이 초안을 만든 뒤 원본이 바뀌었습니다. 확인 후 초안을 버리거나 이어서 고치세요.')] : []),
    h(
      'div',
      { className: 'row' },
      button('이 판 JSON 복사', copy(JSON.stringify(c.stage), '이 스테이지')),
      button('stages.json 전체 복사', copy(c.allText(), 'stages.json 전체')),
    ),
    area,
    h(
      'div',
      { className: 'row' },
      button('붙여넣은 글 적용', () => c.paste(area.value)),
      button('이 판 초안 버리기', () => {
        if (window.confirm('이 스테이지의 초안을 버리고 원본으로 되돌립니다. 되돌릴 수 없습니다.')) c.discard();
      }, 'danger'),
    ),
  ];
};

export const renderSheet = (el: HTMLElement, name: SheetName, c: SheetContext): void => {
  if (name === 'add') {
    el.replaceChildren(h('h2', {}, '화면 가운데에 추가'), h('div', { className: 'grid' }, ...(Object.entries(ADDABLE) as [Addable, string][]).map(([k, text]) => button(text, () => c.add(k)))));
  } else if (name === 'props') el.replaceChildren(...props(c));
  else if (name === 'check') {
    const open = el.querySelector('details')?.open ?? false;
    el.replaceChildren(...checkSheet(c.check));
    el.querySelector('details')!.open = open;
  }
  else {
    // 다시 그려도 붙여넣던 글은 남긴다
    const typed = el.querySelector('textarea')?.value ?? '';
    el.replaceChildren(...menu(c));
    el.querySelector('textarea')!.value = typed;
  }
};
