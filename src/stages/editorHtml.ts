import { ARENA, CORN_RADIUS, EGG_RADIUS, FOX_RADIUS, HEN_RADIUS, PORTAL_RADIUS, SNOW_RADIUS, curveOutline, type StageDef } from '../core/stage';
import { changeLine, movedPosition, resizedAxis } from './editorLogic';
import { stageObjects } from './objects';

/**
 * 휴대폰에서 물체를 옮기거나 블록 크기를 바꾸고 수정 요청 문장을 복사하는 편집기 (배포 웹의 /editor/). 외부 파일 없이 한 장.
 * 파일은 고치지 않는다. 규칙 검증 · 각도 폭 계산도 하지 않는다 (요청을 받은 쪽이 한다).
 */
export interface EditorMeta {
  readonly rev: number;
  readonly commit: string;
}

const data = (stages: readonly StageDef[]) =>
  stages.map((s) => ({
    id: s.id,
    objects: stageObjects(s),
    curves: s.curves.flatMap((cv) => (cv.shape === 'circle' ? [] : [curveOutline(cv).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')])),
  }));

const STYLE = `
*{box-sizing:border-box}
body{margin:0;background:#fff4e0;color:#3a2a1e;font:15px/1.4 system-ui,-apple-system,sans-serif}
main{max-width:520px;margin:0 auto;padding:8px 10px calc(24px + env(safe-area-inset-bottom))}
h1{font-size:19px;margin:4px 0}.sub{color:#7a6352;font-size:12px;margin:0 0 6px}
.row{display:flex;gap:6px;align-items:center;margin:6px 0}
button,select{min-height:44px;border-radius:12px;border:1px solid #e6d5b8;background:#fff;color:inherit;font:inherit;padding:0 12px}
select{flex:1}
svg{display:block;width:100%;height:auto;max-height:60vh;max-height:60dvh;touch-action:none;-webkit-user-select:none;user-select:none}
#chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px}#chips button{flex:none}
button[aria-pressed=true]{background:#e8762b;border-color:#e8762b;font-weight:700}
#pad{position:sticky;bottom:0;background:#fff4e0;padding:6px 0 env(safe-area-inset-bottom);border-top:1px solid #e6d5b8}
#pad .row button{flex:1;padding:0}
#size[hidden]{display:none}
#info{font-weight:700;margin:0;min-height:21px;font-variant-numeric:tabular-nums}
textarea{width:100%;min-height:110px;border-radius:12px;border:1px solid #e6d5b8;padding:8px;font:14px/1.5 ui-monospace,monospace;background:#fff;color:inherit}
#copy{flex:1;background:#2e7d32;border-color:#2e7d32;color:#fff;font-weight:700}`;

const SCRIPT = `
const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const FILL = {wall:'#8d6e63',trampoline:'#29b6f6',straw:'#fbc02d',fence:'#d7b899',pillar:'#8d6e63',curve:'#8d6e63',portal:'#8e24aa',corn:'#ffd600',fox:'#ef6c00',snow:'#e3f2fd',egg:'#fff',launch:'#43a047'};
/** 바꾼 것만: "스테이지:이름" → [x, y] 또는 블록의 [x, y, w, h] */
const moved = new Map();
let stage = STAGES[0];
let picked = null;

const el = (tag, attrs, parent, text) => {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k]);
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
};
const original = (o) => o.w ? [o.x, o.y, o.w, o.h] : [o.x, o.y];
const stateOf = (o) => moved.get(stage.id + ':' + o.name) || original(o);
const set = (o, next) => {
  const key = stage.id + ':' + o.name;
  if (next.join() === original(o).join()) moved.delete(key);
  else moved.set(key, next);
  render();
};
const moveTo = (o, x, y) => set(o, [x, y, ...stateOf(o).slice(2)]);
const resize = (dw, dh) => {
  if (!picked || !picked.w) return;
  let [x, y, w, h] = stateOf(picked);
  if (dw) [x, w] = resizedAxis(x, w, dw, ARENA.x, ARENA.x + ARENA.w);
  if (dh) [y, h] = resizedAxis(y, h, dh, ARENA.y, ARENA.y + ARENA.h);
  set(picked, [x, y, w, h]);
};
const nudge = (dx, dy) => {
  if (!picked || picked.fixed) return;
  const [x, y, w, h] = stateOf(picked);
  const [nx, ny] = movedPosition(x, y, dx, dy, w || 0, h || 0);
  moveTo(picked, nx, ny);
};

const shape = (svg, o, [x, y, w, h], ghost) => {
  const on = picked === o;
  const g = el('g', ghost ? {opacity: 0.3, 'pointer-events': 'none'} : {'data-name': o.name}, svg);
  const stroke = on && !ghost ? '#d50000' : '#5d4037';
  const sw = on && !ghost ? 8 : 3;
  let cx = x, cy = y;
  if (o.w) {
    el('rect', {x, y, width: w, height: h, rx: 6, fill: FILL[o.kind], stroke, 'stroke-width': sw}, g);
    if (!ghost) el('rect', {x: x - 14, y: y - 14, width: w + 28, height: h + 28, fill: 'transparent'}, g);
    cx = x + w / 2; cy = y + h / 2;
  } else {
    const r = o.r || RADIUS[o.kind] || 24;
    if (o.kind !== 'curve') el('circle', {cx, cy, r, fill: FILL[o.kind], stroke, 'stroke-width': sw}, g);
    if (!ghost) el('circle', {cx, cy, r: Math.max(r, 45), fill: 'transparent'}, g);
  }
  // 작은 물체는 이름이 덮지 않게 위에 쓴다
  if (!ghost) el('text', {x: cx, y: o.kind === 'corn' ? cy - 28 : cy + 8, 'text-anchor': 'middle', 'font-size': 24, 'font-weight': 700, fill: '#212121', stroke: '#fff', 'stroke-width': 5, 'paint-order': 'stroke', 'pointer-events': 'none'}, g, o.name);
};

const render = () => {
  const svg = $('board');
  svg.textContent = '';
  el('rect', {x: ARENA.x, y: ARENA.y, width: ARENA.w, height: ARENA.h, fill: '#fdf6e3', stroke: '#8d6e63', 'stroke-width': 10}, svg);
  for (let x = 100; x <= 600; x += 100) {
    el('line', {x1: x, y1: ARENA.y, x2: x, y2: ARENA.y + ARENA.h, stroke: '#d9c9a8', 'stroke-width': 2}, svg);
    el('text', {x, y: ARENA.y - 12, 'text-anchor': 'middle', 'font-size': 22, fill: '#7a6352'}, svg, x);
  }
  for (let y = 200; y <= 1300; y += 100) {
    el('line', {x1: ARENA.x, y1: y, x2: ARENA.x + ARENA.w, y2: y, stroke: '#d9c9a8', 'stroke-width': 2}, svg);
    el('text', {x: 18, y: y + 8, 'text-anchor': 'end', 'font-size': 22, fill: '#7a6352'}, svg, y);
  }
  for (const points of stage.curves) el('polygon', {points, fill: FILL.curve}, svg);
  for (const o of stage.objects) {
    if (moved.has(stage.id + ':' + o.name)) shape(svg, o, original(o), true);
    shape(svg, o, stateOf(o), false);
  }
  for (const b of $('chips').children) b.setAttribute('aria-pressed', String(picked !== null && b.textContent === picked.name));
  $('info').textContent = picked === null ? '물체를 눌러 고르세요' : picked.fixed ? picked.name + ' (테두리 곡면은 옮길 수 없음)' : picked.name + ' (' + stateOf(picked).slice(0, 2).join(',') + ')' + (picked.w ? ' 크기 ' + stateOf(picked).slice(2).join('×') : '');
  $('size').hidden = !(picked && picked.w);
  const lines = [];
  for (const s of STAGES) for (const o of s.objects) {
    const to = moved.get(s.id + ':' + o.name);
    if (to) lines.push(changeLine(s.id, o.name, original(o), to));
  }
  $('out').value = lines.length ? lines.concat('(편집기 기준: rev ' + META.rev + ', ' + META.commit + ')').join('\\n') : '';
};

const open = (id) => {
  stage = STAGES.find((s) => s.id === id) || STAGES[0];
  picked = null;
  $('stage').value = String(stage.id);
  history.replaceState(null, '', '#' + stage.id);
  const chips = $('chips');
  chips.textContent = '';
  for (const o of stage.objects) {
    const b = document.createElement('button');
    b.textContent = o.name;
    b.onclick = () => { picked = o; render(); };
    chips.appendChild(b);
  }
  render();
};

const toBoard = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform($('board').getScreenCTM().inverse());
let drag = null;
$('board').addEventListener('pointerdown', (e) => {
  const hit = e.target.closest('[data-name]');
  if (!hit) return;
  picked = stage.objects.find((o) => o.name === hit.getAttribute('data-name'));
  const p = toBoard(e);
  const [x, y] = stateOf(picked);
  drag = picked.fixed ? null : {o: picked, x, y, px: p.x, py: p.y};
  $('board').setPointerCapture(e.pointerId);
  render();
});
$('board').addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = toBoard(e);
  const [x, y] = movedPosition(drag.x, drag.y, p.x - drag.px, p.y - drag.py, stateOf(drag.o)[2] || 0, stateOf(drag.o)[3] || 0);
  moveTo(drag.o, x, y);
});
for (const type of ['pointerup', 'pointercancel']) $('board').addEventListener(type, () => { drag = null; });

for (const s of STAGES) {
  const o = document.createElement('option');
  o.value = String(s.id);
  o.textContent = s.id + '번 스테이지';
  $('stage').appendChild(o);
}
$('stage').onchange = () => open(Number($('stage').value));
$('prev').onclick = () => open(stage.id - 1);
$('next').onclick = () => open(Math.min(STAGES.length, stage.id + 1));
$('left').onclick = () => nudge(-10, 0);
$('right').onclick = () => nudge(10, 0);
$('up').onclick = () => nudge(0, -10);
$('down').onclick = () => nudge(0, 10);
$('narrow').onclick = () => resize(-10, 0);
$('wide').onclick = () => resize(10, 0);
$('short').onclick = () => resize(0, -10);
$('tall').onclick = () => resize(0, 10);
$('undo').onclick = () => { if (picked) set(picked, original(picked)); };
$('reset').onclick = () => { if (confirm('옮긴 것을 모두 되돌릴까요?')) { moved.clear(); render(); } };
$('copy').onclick = async () => {
  const out = $('out');
  if (!out.value) return;
  try { await navigator.clipboard.writeText(out.value); }
  catch { out.select(); document.execCommand('copy'); }
  $('copy').textContent = '복사됨 ✔';
  setTimeout(() => { $('copy').textContent = '요청 복사'; }, 1500);
};
open(Number(location.hash.slice(1)) || 1);`;

export const renderEditorHtml = (stages: readonly StageDef[], meta: EditorMeta): string => {
  // </script>가 데이터에 섞여 문서를 끊지 않게 <를 이스케이프한다
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  const radius = { egg: EGG_RADIUS, launch: HEN_RADIUS, corn: CORN_RADIUS, fox: FOX_RADIUS, snow: SNOW_RADIUS, portal: PORTAL_RADIUS };
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>플라잉치킨 배치 편집기</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>배치 편집기</h1>
<p class="sub">스냅샷 rev ${meta.rev} · ${meta.commit}. 옮긴 뒤 "요청 복사"를 눌러 Claude에게 붙여넣으세요. 여기서는 규칙 검증을 하지 않습니다.</p>
<div class="row"><button id="prev" aria-label="이전">◀</button><select id="stage"></select><button id="next" aria-label="다음">▶</button></div>
<svg id="board" viewBox="-35 150 755 1240"></svg>
<div id="pad">
<p id="info"></p>
<div id="chips"></div>
<div class="row"><button id="left">← 10</button><button id="up">↑ 10</button><button id="down">↓ 10</button><button id="right">→ 10</button><button id="undo">되돌리기</button></div>
<div class="row" id="size" hidden><button id="narrow">가로 −10</button><button id="wide">가로 +10</button><button id="short">세로 −10</button><button id="tall">세로 +10</button></div>
</div>
<textarea id="out" readonly placeholder="물체를 옮기면 수정 요청 문장이 여기에 생깁니다"></textarea>
<div class="row"><button id="copy">요청 복사</button><button id="reset">전체 되돌리기</button></div>
</main>
<script>
const STAGES = ${json(data(stages))};
const META = ${json(meta)};
const ARENA = ${json(ARENA)};
const RADIUS = ${json(radius)};
const movedPosition = ${movedPosition.toString()};
const resizedAxis = ${resizedAxis.toString()};
const changeLine = ${changeLine.toString()};
${SCRIPT}
</script>
</body>
</html>
`;
};
