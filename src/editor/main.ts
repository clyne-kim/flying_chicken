import Phaser from 'phaser';
import { CORN_RADIUS, EGG_RADIUS, FOX_RADIUS, HEN_RADIUS, PORTAL_RADIUS, curveOutline, type StageDef } from '../core/stage';
import { vec, type Vec2 } from '../core/vector';
import { stageRow, type StageRow } from '../stages/difficulty';
import { FENCE_REWORK_PENDING } from '../stages/fenceRework';
import { fenceText, notesText } from '../stages/serialize.mjs';
import { STAGE_NOTES, type StageNotes } from '../stages/stageNotes';
import type { CheckResult } from './check';
import type { CheckReply, CheckRequest } from './check.worker';
import { loadNotes, saveNotes } from './notes';
import { TRIAL_CLOSE, type TrialHost } from './trial';
import type { KeyValueStore } from '../meta/save';
import { parseStage, type RawStage } from '../stages/loadStages';
import raw from '../stages/stages.json';
import { initTheme, palette } from '../theme';
import { isOutdated, loadDrafts, mergedText, parsePasted, pruneDrafts, saveDrafts, withDraft, type Drafts } from './drafts';
import { newHistory, push, redo, undo, type History } from './history';
import { MIN_TOUCH_PX, hitTest } from './hit';
import { addItem, anchorOf, canRemove, moveTo, normalize, removeItem, resizeBlock, sameRef, type Point, type Ref } from './model';
import { EditorScene, type Selection } from './scene';
import { updateResults, type CheckContext } from './checkSheet';
import { renderSheet, type SheetName } from './sheets';
import { fitView, pinch, resizeView, toWorld, type View } from './view';

/**
 * 모바일 웹 스테이지 에디터 (docs/plans/stage-editor.md). 배포 웹의 /editor/ 에만 있고 앱 빌드에는 없다.
 * 게임 저장 · 지표는 쓰지 않는다. 초안만 따로 저장한다.
 */
const originals = raw as unknown as RawStage[];
const SNAP = 10;
const TAP_PX = 8;

const storage = (): KeyValueStore | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

let drafts: Drafts = pruneDrafts(loadDrafts(storage()), originals);
saveDrafts(storage(), drafts);
let id = Math.min(originals.length, Math.max(1, Number(new URLSearchParams(location.search).get('stage')) || 1));
const histories = new Map<number, History<RawStage>>();
let selected: Ref | null = null;
let sheet: SheetName | null = null;
let snap = true;
let saved = true;
let view: View = fitView(1, 1);
let scene: EditorScene;
/** 끌기 중의 미리보기 (손을 떼면 기록에 넣는다) */
let preview: RawStage | null = null;
let lastGood: StageDef;

let notesDraft = loadNotes(storage(), STAGE_NOTES);
const notes = (): StageNotes => notesDraft?.notes ?? STAGE_NOTES;

/** 배포 때 만든 난도 보고서 (main 기준). 없어도 에디터는 동작한다 */
let deployed: readonly StageRow[] = [];

/** 검증 결과는 그때의 전체 초안에만 유효하다 */
let checked: { key: string; id: number; result: CheckResult | null; error: string } | null = null;
let worker: Worker | null = null;
/** 검증을 통과한 판의 그때 내용 */
const passed = new Map<number, string>();
const verifiedCount = (): number => Object.entries(drafts).filter(([k, d]) => passed.get(Number(k)) === JSON.stringify(d.stage)).length;

const draftStages = (): RawStage[] => originals.map((s) => (s.id === id ? history().present : (drafts[s.id]?.stage ?? s)));
const checkKey = (): string => JSON.stringify([id, draftStages()]);
const isRunning = (): boolean => worker !== null;
const checkResult = (): CheckResult | null => (checked && checked.key === checkKey() ? checked.result : null);

const runCheck = (): void => {
  worker?.terminate();
  const key = checkKey();
  const forId = id;
  const content = JSON.stringify(history().present);
  const w = new Worker(new URL('./check.worker.ts', import.meta.url), { type: 'module' });
  worker = w;
  const done = (result: CheckResult | null, error: string) => {
    if (worker !== w) return;
    w.terminate();
    worker = null;
    checked = { key, id: forId, result, error };
    if (result && result.problems.length === 0) passed.set(forId, content);
    else passed.delete(forId);
    draw();
    // 문구를 치는 중이면 시트를 다시 만들지 않는다
    if (sheet === 'check' && document.activeElement instanceof HTMLTextAreaElement) updateResults($('sheet'), checkContext());
    else drawSheet();
  };
  w.onmessage = ({ data }: MessageEvent<CheckReply>) => (data.ok ? done(data.result, '') : done(null, data.error));
  w.onerror = (e) => done(null, e.message || '분석을 시작하지 못했습니다');
  w.postMessage({ stages: draftStages(), id: forId, fencePending: [...FENCE_REWORK_PENDING] } satisfies CheckRequest);
  refresh();
};

const difficulty = (): { row: StageRow | null; rowSource: string } => {
  const result = checkResult();
  if (result) return { row: stageRow(parseStage(history().present), result.analysis, notes(), FENCE_REWORK_PENDING), rowSource: '지금 초안' };
  if (drafts[id]) return { row: null, rowSource: '' };
  return { row: deployed.find((r) => r.id === id) ?? null, rowSource: '배포 보고서' };
};

const exportText = (text: string, what: string): void => {
  const area = document.querySelector<HTMLTextAreaElement>('#export')!;
  area.value = text;
  area.hidden = false;
  navigator.clipboard.writeText(text).then(
    () => message(`${what}을 복사했습니다`),
    () => {
      area.select();
      message('자동 복사가 안 됩니다. 아래 글을 길게 눌러 복사하세요');
    },
  );
};

const original = (): RawStage => originals[id - 1]!;
const history = (): History<RawStage> => {
  let h = histories.get(id);
  if (!h) histories.set(id, (h = newHistory(drafts[id]?.stage ?? original())));
  return h;
};
const current = (): RawStage => preview ?? history().present;

const message = (text: string): void => {
  const el = $('message');
  el.textContent = text;
  el.hidden = !text;
};

const selectionOf = (s: StageDef): Selection | null => {
  const ref = selected;
  if (!ref) return null;
  const around = (c: Vec2, r: number): Selection => ({ box: { x: c.x - r, y: c.y - r, w: r * 2, h: r * 2 }, handle: false });
  switch (ref.kind) {
    case 'egg':
      return around(s.egg, EGG_RADIUS + 12);
    case 'launch':
      return around(s.launch, HEN_RADIUS + 8);
    case 'corn':
      return s.corns[ref.index] ? around(s.corns[ref.index]!, CORN_RADIUS + 8) : null;
    case 'fox':
      return s.foxes[ref.index] ? around(s.foxes[ref.index]!, FOX_RADIUS + 10) : null;
    case 'portal':
      return s.portals[ref.index] ? around(s.portals[ref.index]![ref.end], PORTAL_RADIUS + 10) : null;
    case 'block': {
      const b = s.blocks[ref.index];
      return b ? { box: b, handle: true } : null;
    }
    case 'curve': {
      const cv = s.curves[ref.index];
      if (!cv) return null;
      const pts = curveOutline(cv);
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { box: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }, handle: false };
    }
  }
};

/** 화면(그림 · 선택 표시 · 상단 상태)을 지금 상태에 맞춘다 */
const draw = (): void => {
  try {
    lastGood = parseStage(current());
    message('');
  } catch (e) {
    message(`그릴 수 없는 값입니다: ${(e as Error).message}`);
  }
  scene.showStage(lastGood);
  scene.showSelection(selectionOf(lastGood));
  const h = history();
  $<HTMLButtonElement>('undo').disabled = h.past.length === 0;
  $<HTMLButtonElement>('redo').disabled = h.future.length === 0;
  const changed = drafts[id] !== undefined;
  const count = Object.keys(drafts).length;
  const result = checkResult();
  const state = isRunning() ? '분석 중' : result ? (result.problems.length ? `✖ 위반 ${result.problems.length}` : '✔ 통과') : '미검증';
  $('status').textContent = [
    !saved ? '⚠ 저장 실패' : changed ? '초안 저장됨' : '원본과 같음',
    isOutdated(drafts[id], original()) ? '⚠ 원본이 바뀜' : `이 판 ${state}`,
    count ? `수정 ${count}판 중 ${verifiedCount()}판 통과` : '',
  ]
    .filter(Boolean)
    .join('\n');
  $('status').style.whiteSpace = 'pre-line';
  const anchor = selected ? anchorOf(current(), selected) : null;
  $('hint').textContent = anchor ? `x ${anchor[0]}  y ${anchor[1]}` : '';
};

const checkContext = (): CheckContext => ({
  id,
  running: isRunning(),
  result: checkResult(),
  error: checked && checked.key === checkKey() ? checked.error : '',
  ...difficulty(),
  notes: notes(),
  notesOutdated: notesDraft !== null && notesDraft.base !== JSON.stringify(STAGE_NOTES),
  fencePending: FENCE_REWORK_PENDING.has(id),
  run: runCheck,
  editNotes: (change) => {
    const out = saveNotes(storage(), STAGE_NOTES, notesDraft, change(notes()));
    notesDraft = out.draft;
    updateResults($('sheet'), checkContext());
    if (!out.saved) message('문구를 저장하지 못했습니다');
  },
  copyNotes: () => exportText(notesText(notes()), 'stageNotes.json'),
  copyFence: () => exportText(fenceText([...FENCE_REWORK_PENDING].filter((x) => x !== id)), 'fenceRework.json'),
});

const drawSheet = (): void => {
  const el = $('sheet');
  el.hidden = sheet === null;
  document.querySelectorAll<HTMLButtonElement>('[data-sheet]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sheet === sheet)));
  if (sheet === null) return;
  renderSheet(el, sheet, {
    stage: current(),
    selected,
    outdated: isOutdated(drafts[id], original()),
    commit,
    select,
    add: (what) => {
      const added = addItem(current(), what, [Math.round(view.center.x / SNAP) * SNAP, Math.round(view.center.y / SNAP) * SNAP]);
      selected = added.ref;
      sheet = null;
      commit(added.stage);
    },
    remove: () => {
      if (!selected || !canRemove(selected)) return;
      const next = removeItem(current(), selected);
      selected = null;
      commit(next);
    },
    nudge: (dx, dy) => {
      const a = selected && anchorOf(current(), selected);
      if (selected && a) commit(moveTo(current(), selected, [a[0] + dx, a[1] + dy]));
    },
    paste: (text) => {
      try {
        const next = parsePasted(text, id);
        selected = null;
        commit(next);
        message('붙여넣은 스테이지를 적용했습니다');
      } catch (e) {
        message(`적용하지 않았습니다: ${(e as Error).message}`);
      }
    },
    allText: () => mergedText(originals, drafts),
    discard: () => {
      drafts = withDraft(drafts, original(), original());
      saved = saveDrafts(storage(), drafts);
      histories.delete(id);
      selected = null;
      refresh();
    },
    notify: message,
    drafted: Object.keys(drafts).length,
    verified: verifiedCount(),
    check: checkContext(),
  });
};

const refresh = (): void => {
  draw();
  drawSheet();
};

/** 편집 한 번: 기록에 넣고 초안을 저장한다 */
function commit(next: RawStage): void {
  preview = null;
  const h = history();
  const value = next === h.present ? next : normalize(next);
  if (JSON.stringify(value) !== JSON.stringify(h.present)) {
    histories.set(id, push(h, value));
    persist();
  }
  refresh();
}

const persist = (): void => {
  drafts = withDraft(drafts, original(), history().present);
  saved = saveDrafts(storage(), drafts);
};

function select(ref: Ref | null): void {
  selected = ref;
  refresh();
}

const go = (next: number): void => {
  id = Math.min(originals.length, Math.max(1, next));
  $<HTMLSelectElement>('stage').value = String(id);
  selected = null;
  preview = null;
  refresh();
};

// ---------------------------------------------------------------- 터치

type Gesture =
  | { kind: 'idle' }
  | { kind: 'press'; start: Vec2; hits: Ref[] }
  | { kind: 'drag'; start: Vec2; ref: Ref; from: Point; base: RawStage; resize: boolean }
  | { kind: 'pan'; start: Vec2; view: View }
  | { kind: 'pinch'; from: [Vec2, Vec2]; view: View }
  /** 두 손가락을 하나씩 떼는 동안은 아무것도 하지 않는다 */
  | { kind: 'done' };

const pointers = new Map<number, Vec2>();
let gesture: Gesture = { kind: 'idle' };

const showView = (next: View): void => {
  view = next;
  scene.showView(view, window.devicePixelRatio || 1);
};

const handleAt = (p: Vec2): boolean => {
  const sel = selectionOf(lastGood);
  if (!sel?.handle) return false;
  const w = toWorld(view, p);
  return Math.hypot(w.x - sel.box.x - sel.box.w, w.y - sel.box.y - sel.box.h) <= MIN_TOUCH_PX / 2 / view.scale;
};

const snapPoint = ([x, y]: Point): Point => (snap ? [Math.round(x / SNAP) * SNAP, Math.round(y / SNAP) * SNAP] : [x, y]);

/** 끌기 시작: 선택한 것이 있으면 어디를 끌든 그것이 움직인다 (손가락이 가리지 않게) */
const startDrag = (start: Vec2, hits: Ref[]): Gesture => {
  const resize = selected?.kind === 'block' && handleAt(start);
  const ref = selected ?? hits[0];
  if (!ref) return { kind: 'pan', start, view };
  selected = ref;
  // 시트는 닫지 않는다: 끄는 중에 화면 크기가 바뀌면 그림이 손가락 밑에서 움직인다
  const base = history().present;
  let from = anchorOf(base, ref)!;
  if (resize && ref.kind === 'block') {
    const b = base.blocks![ref.index]!;
    from = [b.x + b.w, b.y + b.h];
  }
  return { kind: 'drag', start, ref, from, base, resize };
};

const bindTouch = (el: HTMLElement): void => {
  const local = (e: PointerEvent): Vec2 => {
    const r = el.getBoundingClientRect();
    return vec(e.clientX - r.left, e.clientY - r.top);
  };
  const two = (): [Vec2, Vec2] => [...pointers.values()].slice(0, 2) as [Vec2, Vec2];
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, local(e));
    if (pointers.size === 1) gesture = { kind: 'press', start: local(e), hits: hitTest(lastGood, toWorld(view, local(e)), view.scale) };
    else if (pointers.size === 2) {
      // 두 번째 손가락이 닿으면 끌던 것은 되돌리고 확대 · 이동으로
      preview = null;
      draw();
      gesture = { kind: 'pinch', from: two(), view };
    }
  });
  el.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (gesture.kind === 'press' && Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) > TAP_PX) gesture = startDrag(gesture.start, gesture.hits);
    if (gesture.kind === 'pinch' && pointers.size >= 2) showView(pinch(gesture.view, gesture.from, two()));
    else if (gesture.kind === 'pan') {
      const { start, view: v } = gesture;
      showView({ ...v, center: vec(v.center.x - (p.x - start.x) / v.scale, v.center.y - (p.y - start.y) / v.scale) });
    } else if (gesture.kind === 'drag') {
      const { start, ref, from, base, resize } = gesture;
      const to = snapPoint([from[0] + (p.x - start.x) / view.scale, from[1] + (p.y - start.y) / view.scale]);
      preview = resize && ref.kind === 'block' ? resizeBlock(base, ref.index, to) : moveTo(base, ref, to);
      draw();
    }
  });
  const end = (e: PointerEvent, cancelled: boolean): void => {
    if (!pointers.delete(e.pointerId)) return;
    if (gesture.kind === 'press' && !cancelled) {
      const { hits } = gesture;
      // 이미 선택한 것을 다시 누르면 겹친 다음 것
      const at = hits.findIndex((h) => sameRef(h, selected));
      select(hits.length ? hits[(at + 1) % hits.length]! : null);
    } else if (gesture.kind === 'drag') {
      if (cancelled || !preview) {
        preview = null;
        refresh();
      } else commit(preview);
    }
    gesture = pointers.size ? { kind: 'done' } : { kind: 'idle' };
  };
  el.addEventListener('pointerup', (e) => end(e, false));
  el.addEventListener('pointercancel', (e) => end(e, true));
};

// ---------------------------------------------------------------- 시작

const start = (): void => {
  const board = $('board');
  const ratio = window.devicePixelRatio || 1;
  const size = () => ({ w: Math.max(1, board.clientWidth), h: Math.max(1, board.clientHeight) });
  const { w, h } = size();
  scene = new EditorScene(() => {
    const select_ = $<HTMLSelectElement>('stage');
    for (const s of originals) select_.add(new Option(`${s.id}번`, String(s.id)));
    // 시트 · 키보드로 크기가 바뀌어도 확대해 둔 상태는 유지한다
    new ResizeObserver(() => {
      const next = size();
      game.scale.resize(next.w * ratio, next.h * ratio);
      showView(resizeView(view, next.w, next.h));
    }).observe(board);
    bindTouch($('touch'));
    showView(fitView(size().w, size().h));
    go(id);
  });
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'canvas',
    backgroundColor: palette().background,
    // 화면 픽셀 크기로 그리고 CSS 크기로 줄인다 (선명하게)
    scale: { mode: Phaser.Scale.NONE, width: w * ratio, height: h * ratio, zoom: 1 / ratio },
    audio: { noAudio: true },
    input: { mouse: false, touch: false, keyboard: false },
    scene: [scene],
  });
  initTheme(() => draw());

  $('prev').onclick = () => go(id - 1);
  $('next').onclick = () => go(id + 1);
  $<HTMLSelectElement>('stage').onchange = (e) => go(Number((e.target as HTMLSelectElement).value));
  const step = (fn: typeof undo) => () => {
    histories.set(id, fn(history()));
    persist();
    refresh();
  };
  $('undo').onclick = step(undo);
  $('redo').onclick = step(redo);
  $('snap').onclick = () => {
    snap = !snap;
    $('snap').setAttribute('aria-pressed', String(snap));
  };
  const closeTrial = () => {
    $('trial').querySelector('iframe')?.remove();
    $('trial').hidden = true;
  };
  $('play').onclick = () => {
    try {
      parseStage(history().present);
    } catch (e) {
      message(`시험할 수 없는 값입니다: ${(e as Error).message}`);
      return;
    }
    (window as Window & TrialHost).editorTrial = history().present;
    const frame = document.createElement('iframe');
    frame.title = '시험 플레이';
    frame.src = './play.html';
    $('trial').append(frame);
    $('trial').hidden = false;
  };
  $('trialclose').onclick = closeTrial;
  window.addEventListener('message', (e) => {
    if (e.origin === window.location.origin && e.data === TRIAL_CLOSE) closeTrial();
  });
  void fetch('../difficulty/difficulty.json')
    .then((r) => (r.ok ? (r.json() as Promise<{ rows: StageRow[] }>) : Promise.reject(new Error())))
    .then((report) => {
      deployed = report.rows;
      if (sheet === 'check') drawSheet();
    })
    .catch(() => undefined);
  document.querySelectorAll<HTMLButtonElement>('[data-sheet]').forEach((b) => {
    b.onclick = () => {
      const name = b.dataset.sheet as SheetName;
      sheet = sheet === name ? null : name;
      drawSheet();
    };
  });
  $('message').onclick = () => message('');
};

start();
