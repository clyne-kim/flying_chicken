import { ARENA, CORN_RADIUS, EGG_RADIUS, FOX_RADIUS, HEN_RADIUS, MAX_BOUNCE_LIMIT, PORTAL_RADIUS, SNOW_RADIUS, FLOWER_RADIUS, curveOutline, type StageDef } from '../core/stage';
import { addedLine, bounceLine, changeLine, draftOf, movedPosition, removedLine, resizedAxis, verifiedBLine } from './editorLogic';
import { stageObjects } from './objects';

/**
 * 휴대폰에서 물체를 옮기거나 블록 크기를 바꾸거나 추가 · 삭제하고 수정 요청 문장을 복사하는 편집기 (배포 웹의 /editor/). 외부 파일 없이 한 장.
 * 편집기는 파일을 고치지 않는다. "게시 요청"은 이슈를 만들 뿐이고(게시 토큰이 없으면 작성 화면만 연다) 반영은 .github/workflows/publish-stage.yml이 한다. 편집기 자체는 규칙 검증 · 각도 폭 계산을 하지 않는다. "✔ 검증"은 게임 페이지(?verify=N, src/verify.ts)로 넘어가 저장한 편집본에 rules.ts를 돌린다.
 */
export interface EditorMeta {
  readonly rev: number;
  readonly commit: string;
}

const data = (stages: readonly StageDef[]) =>
  stages.map((s) => {
    // 테두리 곡면의 모양은 그 물체에 붙인다 (삭제하면 같이 사라지게). 순서는 stageObjects의 곡면 순서와 같다
    const outlines = s.curves.filter((cv) => cv.shape !== 'circle').map((cv) => curveOutline(cv).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
    let next = 0;
    return { id: s.id, n: s.bounceLimit, b: s.designMinBounces, objects: stageObjects(s).map((o) => (o.fixed ? { ...o, points: outlines[next++] } : o)) };
  });

const STYLE = `
*{box-sizing:border-box}
/* 연타해도 확대되지 않게 (두 손가락 확대 · 스크롤은 그대로) */
*{touch-action:manipulation}
button{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.hold{touch-action:none}
body{margin:0;background:#fff4e0;color:#3a2a1e;font:15px/1.4 system-ui,-apple-system,sans-serif}
main{max-width:520px;margin:0 auto;padding:8px 10px calc(24px + env(safe-area-inset-bottom))}
h1{font-size:19px;margin:4px 0}.sub{color:#7a6352;font-size:12px;margin:0 0 6px}
.row{display:flex;gap:6px;align-items:center;margin:6px 0}
button,select{min-height:44px;border-radius:12px;border:1px solid #e6d5b8;background:#fff;color:inherit;font:inherit;padding:0 12px}
select{flex:1}
svg{display:block;width:100%;height:auto;max-height:50vh;max-height:50dvh;touch-action:none;-webkit-user-select:none;user-select:none}
#chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px}#chips button{flex:none}
button:disabled{opacity:.4}
button[aria-pressed=true]{background:#e8762b;border-color:#e8762b;font-weight:700}
#pad{position:sticky;bottom:0;background:#fff4e0;padding:6px 0 env(safe-area-inset-bottom);border-top:1px solid #e6d5b8}
#pad .row button{flex:1;padding:0}
#size[hidden]{display:none}
#bounceInfo{flex:1;margin:0;font-weight:700;text-align:center}#bounceInfo small{display:block;font-weight:400;color:#7a6352}
#bounceInfo.warn small{color:#b3261e}
#head{display:flex;gap:8px;align-items:center}
#verify{margin-left:auto;flex:none}#test{flex:none;background:#e8762b;border-color:#e8762b;font-weight:700}
#info{font-weight:700;margin:0;min-height:21px;font-variant-numeric:tabular-nums}
textarea{width:100%;min-height:110px;border-radius:12px;border:1px solid #e6d5b8;padding:8px;font:14px/1.5 ui-monospace,monospace;background:#fff;color:inherit}
#token{flex:1;min-width:0}
#publish,#copy{flex:1;background:#2e7d32;border-color:#2e7d32;color:#fff;font-weight:700}`;

const SCRIPT = `
const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const FILL = {wall:'#8d6e63',trampoline:'#29b6f6',straw:'#fbc02d',fence:'#d7b899',pillar:'#8d6e63',curve:'#8d6e63',portal:'#8e24aa',corn:'#ffd600',fox:'#ef6c00',snow:'#e3f2fd',flower:'#f48fb1',vine:'#2e7d32',egg:'#fff',launch:'#43a047'};
/** 추가할 수 있는 것: [이름, 종류, 가로, 세로, 반지름] */
const ADDABLE = [['벽','wall',200,40],['트램펄린','trampoline',200,40],['지푸라기','straw',200,40],['울타리','fence',200,40],['옥수수','corn'],['여우','fox'],['눈더미','snow'],['꽃','flower'],['덩굴 문','vine',200,40],['우물','portal'],['기둥','pillar',0,0,50]];
/** 바꾼 것만: "스테이지:이름" → [x, y] 또는 블록의 [x, y, w, h] */
const moved = new Map();
/** 없앤 원래 물체: "스테이지:이름" */
const removed = new Set();
/** 새로 넣은 물체: 스테이지 번호 → 목록 */
const added = new Map();
/** 바꾼 튕김 한도: 스테이지 번호 → N */
const bounces = new Map();
/** 이름 번호는 삭제해도 다시 쓰지 않는다 */
const issued = new Map();
let stage = STAGES[0];
let picked = null;

const el = (tag, attrs, parent, text) => {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs) node.setAttribute(k, attrs[k]);
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
};
const keyOf = (o, s = stage) => s.id + ':' + o.name;
const objectsOf = (s) => s.objects.concat(added.get(s.id) || []);
const original = (o) => o.w ? [o.x, o.y, o.w, o.h] : [o.x, o.y];
const stateOf = (o, s = stage) => moved.get(keyOf(o, s)) || original(o);
const set = (o, next) => {
  if (next.join() === original(o).join()) moved.delete(keyOf(o));
  else moved.set(keyOf(o), next);
  render();
};
const editable = () => picked !== null && !picked.fixed && !removed.has(keyOf(picked));
const moveTo = (o, x, y) => set(o, [x, y, ...stateOf(o).slice(2)]);
const resize = (dw, dh) => {
  if (!editable() || !picked.w) return;
  let [x, y, w, h] = stateOf(picked);
  if (dw) [x, w] = resizedAxis(x, w, dw, ARENA.x, ARENA.x + ARENA.w);
  if (dh) [y, h] = resizedAxis(y, h, dh, ARENA.y, ARENA.y + ARENA.h);
  set(picked, [x, y, w, h]);
};
const nudge = (dx, dy) => {
  if (!editable()) return;
  const [x, y, w, h] = stateOf(picked);
  const [nx, ny] = movedPosition(x, y, dx, dy, w || 0, h || 0);
  moveTo(picked, nx, ny);
};

/** 우물은 짝(A1 · A2)이 함께 움직여야 하는 단위라 삭제 · 되돌리기를 같이 한다 */
const group = (o) => o.kind === 'portal' ? objectsOf(stage).filter((p) => p.kind === 'portal' && p.name.slice(0, -1) === o.name.slice(0, -1)) : [o];
const nextNumber = (base, kind) => {
  const key = stage.id + ':' + base;
  const used = issued.has(key) ? issued.get(key) : kind === 'portal' ? stage.objects.filter((o) => o.kind === 'portal').length / 2 : stage.objects.filter((o) => o.name.startsWith(base)).length;
  issued.set(key, used + 1);
  return used + 1;
};
const add = ([base, kind, w, h, r]) => {
  const list = added.get(stage.id) || [];
  // 겹쳐 쌓이지 않게 조금씩 비껴 놓는다
  const shift = (list.length % 8) * 40;
  const n = nextNumber(base, kind);
  let made;
  if (kind === 'portal') {
    const pair = String.fromCharCode(64 + n);
    made = [{name: '우물' + pair + '1', kind, x: 200 + shift, y: 780, added: true}, {name: '우물' + pair + '2', kind, x: 520 - shift, y: 780, added: true}];
  } else {
    const o = {name: base + n, kind, x: 360 - (w || 0) / 2, y: 700 + shift, added: true};
    if (w) { o.w = w; o.h = h; }
    if (r) o.r = r;
    made = [o];
  }
  added.set(stage.id, list.concat(made));
  picked = made[0];
  renderChips();
  render();
};
const removePicked = () => {
  if (!picked || picked.kind === 'egg' || picked.kind === 'launch') return;
  for (const o of group(picked)) {
    if (o.added) {
      added.set(stage.id, added.get(stage.id).filter((x) => x !== o));
      moved.delete(keyOf(o));
    } else {
      removed.add(keyOf(o));
      moved.delete(keyOf(o));
    }
  }
  if (picked.added) picked = null;
  renderChips();
  render();
};
const undo = () => {
  if (!picked) return;
  if (removed.has(keyOf(picked))) for (const o of group(picked)) removed.delete(keyOf(o));
  else moved.delete(keyOf(picked));
  render();
};

const shape = (svg, o, [x, y, w, h], ghost) => {
  const on = picked === o;
  const g = el('g', ghost ? {opacity: 0.3, 'pointer-events': 'none'} : {'data-name': o.name}, svg);
  const stroke = on && !ghost ? '#d50000' : o.added ? '#2e7d32' : '#5d4037';
  const sw = on && !ghost ? 8 : o.added ? 6 : 3;
  let cx = x, cy = y;
  if (o.points) el('polygon', {points: o.points, fill: FILL.curve, stroke: on ? '#d50000' : 'none', 'stroke-width': 8}, g);
  if (w) {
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

const renderChips = () => {
  const chips = $('chips');
  chips.textContent = '';
  for (const o of objectsOf(stage)) {
    const b = document.createElement('button');
    b.textContent = o.name;
    b.dataset.name = o.name;
    b.onclick = () => { picked = o; render(); };
    chips.appendChild(b);
  }
};

const describe = () => {
  if (picked === null) return '물체를 눌러 고르세요';
  if (removed.has(keyOf(picked))) return picked.name + ' 삭제됨 (되돌리기로 복구)';
  if (picked.fixed) return picked.name + ' (테두리 곡면은 삭제만 가능)';
  const [x, y, w, h] = stateOf(picked);
  return picked.name + ' (' + x + ',' + y + ')' + (w ? ' 크기 ' + w + '×' + h : '');
};

const lines = () => {
  const out = [];
  for (const s of STAGES) {
    if (limitOf(s) !== s.n) out.push(bounceLine(s.id, s.n, limitOf(s)));
    const vb = verified(s);
    if (vb && vb.b !== s.b) out.push(verifiedBLine(s.id, s.b, vb.b));
    for (const o of objectsOf(s)) {
      if (removed.has(keyOf(o, s))) out.push(removedLine(s.id, o.name, original(o)));
      else if (o.added) out.push(addedLine(s.id, o.name, stateOf(o, s), o.r));
      else if (moved.has(keyOf(o, s))) out.push(changeLine(s.id, o.name, original(o), moved.get(keyOf(o, s))));
    }
  }
  return out;
};

/** 편집 상태는 저장해 둔다 (테스트를 하고 돌아와도 남게) */
const STORE = 'flyingChicken.editor';
const limitOf = (s) => bounces.has(s.id) ? bounces.get(s.id) : s.n;
const draft = (s) => draftOf(s.id, objectsOf(s).map((o) => ({name: o.name, kind: o.kind, r: o.r, added: o.added, removed: removed.has(keyOf(o, s)), original: original(o), state: stateOf(o, s)})), {from: s.n, to: limitOf(s)});
const save = () => {
  const drafts = STAGES.map(draft).filter((d) => d.bounce || d.changes.length + d.removed.length + d.added.length);
  try { localStorage.setItem(STORE, JSON.stringify(drafts)); } catch {}
};
/** 고친 판이 아니면 원본 B, 고쳤으면 ✔ 검증이 같은 편집본에서 잰 B. 아직 안 쟀거나 그 뒤에 또 고쳤으면 null */
const edited = (s) => { const d = draft(s); return d.changes.length + d.removed.length + d.added.length > 0; };
/** 배치만 본다 (튕김 한도 N을 바꿔도 B는 그대로) */
const layoutSig = (s) => JSON.stringify({...draft(s), bounce: undefined});
const verified = (s) => {
  if (!edited(s)) return {b: s.b, passed: null};
  try {
    const v = JSON.parse(localStorage.getItem('flyingChicken.verified') || '{}')[s.id];
    if (v && typeof v.b === 'number' && v.sig === layoutSig(s)) return {b: v.b, passed: v.passed};
  } catch {}
  return null;
};
/** 저장한 초안을 되살린다. 원래 좌표가 달라진 항목(그 사이 스테이지가 바뀜)은 버리고 그 수를 돌려준다 */
const restore = () => {
  let drafts = [];
  try { drafts = JSON.parse(localStorage.getItem(STORE) || '[]'); } catch {}
  let dropped = 0;
  for (const d of drafts) {
    const s = STAGES.find((x) => x.id === d.stageId);
    if (!s) continue;
    const match = (c) => {
      const o = s.objects.find((x) => x.name === c.name);
      if (o && original(o).join() === c.from.join()) return o;
      dropped++;
      return null;
    };
    if (d.bounce) { if (d.bounce.from === s.n) bounces.set(s.id, d.bounce.to); else dropped++; }
    for (const c of d.changes) { const o = match(c); if (o) moved.set(keyOf(o, s), c.to); }
    for (const c of d.removed) { const o = match(c); if (o) removed.add(keyOf(o, s)); }
    const there = (a) => s.objects.some((o) => o.kind === a.kind && original(o).join() === a.state.join());
    added.set(s.id, d.added.filter((a) => !there(a)).map((a) => {
      const [x, y, w, h] = a.state;
      const o = {name: a.name, kind: a.kind, x, y, added: true};
      if (w) { o.w = w; o.h = h; }
      if (a.r) o.r = a.r;
      // 이름 번호를 이어서 쓴다
      const base = a.kind === 'portal' ? '우물' : a.name.replace(/[0-9]+$/, '');
      const n = a.kind === 'portal' ? a.name.charCodeAt(2) - 64 : Number(a.name.slice(base.length));
      issued.set(s.id + ':' + base, Math.max(n, issued.get(s.id + ':' + base) || 0));
      return o;
    }));
  }
  return dropped;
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
  for (const o of objectsOf(stage)) {
    if (removed.has(keyOf(o))) { shape(svg, o, original(o), true); continue; }
    if (moved.has(keyOf(o)) && !o.added) shape(svg, o, original(o), true);
    shape(svg, o, stateOf(o), false);
  }
  for (const b of $('chips').children) {
    b.setAttribute('aria-pressed', String(picked !== null && b.dataset.name === picked.name));
    b.style.textDecoration = removed.has(stage.id + ':' + b.dataset.name) ? 'line-through' : '';
  }
  const n = limitOf(stage);
  // 별 3단계가 모두 나오려면 N이 ★3 기준보다 2 이상 커야 한다 (GDD 5.1)
  const v = verified(stage);
  const b = v ? v.b : stage.b;
  const short = n < b + 2;
  $('bounceInfo').className = short || (v && v.passed === false) ? 'warn' : '';
  $('bounceInfo').textContent = '튕김 ' + n + (n === stage.n ? '' : ' (원래 ' + stage.n + ')');
  const hint = document.createElement('small');
  hint.textContent = !v ? '★3 기준 원래 ' + stage.b + '번 · 고쳤으니 ✔ 검증으로 새 B 확인'
    : '★3 기준 ' + b + '번' + (b !== stage.b ? ' (검증 · 원래 ' + stage.b + ')' : '') + (short ? ' · 규칙상 ' + (b + 2) + ' 이상' : '') + (v.passed === true ? ' · 규칙 통과' : v.passed === false ? ' · 규칙 위반' : '');
  $('bounceInfo').appendChild(hint);
  $('less').disabled = n <= 1;
  $('more').disabled = n >= MAX_N;
  $('info').textContent = describe();
  $('size').hidden = !(editable() && picked.w);
  $('remove').disabled = picked === null || picked.kind === 'egg' || picked.kind === 'launch' || removed.has(keyOf(picked));
  const out = lines();
  $('out').value = out.length ? out.concat('(편집기 기준: rev ' + META.rev + ', ' + META.commit + ')').join('\\n') : '';
  save();
};

const open = (id) => {
  stage = STAGES.find((s) => s.id === id) || STAGES[0];
  picked = null;
  $('stage').value = String(stage.id);
  history.replaceState(null, '', '#' + stage.id);
  renderChips();
  render();
};

const toBoard = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform($('board').getScreenCTM().inverse());
let drag = null;
$('board').addEventListener('pointerdown', (e) => {
  const hit = e.target.closest('[data-name]');
  if (!hit) return;
  picked = objectsOf(stage).find((o) => o.name === hit.getAttribute('data-name'));
  const p = toBoard(e);
  const [x, y] = stateOf(picked);
  drag = picked.fixed ? null : {o: picked, x, y, px: p.x, py: p.y};
  $('board').setPointerCapture(e.pointerId);
  render();
});
$('board').addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = toBoard(e);
  const [, , w, h] = stateOf(drag.o);
  const [x, y] = movedPosition(drag.x, drag.y, p.x - drag.px, p.y - drag.py, w || 0, h || 0);
  moveTo(drag.o, x, y);
});
for (const type of ['pointerup', 'pointercancel']) $('board').addEventListener(type, () => { drag = null; });

for (const s of STAGES) {
  const o = document.createElement('option');
  o.value = String(s.id);
  o.textContent = s.id + '번 스테이지';
  $('stage').appendChild(o);
}
ADDABLE.forEach((a, i) => {
  const o = document.createElement('option');
  o.value = String(i);
  o.textContent = a[0];
  $('add').appendChild(o);
});
$('add').onchange = () => { if ($('add').value !== '') add(ADDABLE[Number($('add').value)]); $('add').value = ''; };
$('remove').onclick = removePicked;
const setLimit = (d) => {
  const n = Math.max(1, Math.min(MAX_N, limitOf(stage) + d));
  if (n === stage.n) bounces.delete(stage.id);
  else bounces.set(stage.id, n);
  render();
};
$('less').onclick = () => setLimit(-1);
$('more').onclick = () => setLimit(1);
$('test').onclick = () => {
  try { localStorage.setItem('flyingChicken.playtest', JSON.stringify(draft(stage))); }
  catch { alert('저장 공간을 쓸 수 없어 테스트할 수 없습니다'); return; }
  location.href = '../?playtest=' + stage.id;
};
$('verify').onclick = () => {
  try { localStorage.setItem('flyingChicken.verify', JSON.stringify(draft(stage))); }
  catch { alert('저장 공간을 쓸 수 없어 검증할 수 없습니다'); return; }
  location.href = '../?verify=' + stage.id;
};
$('stage').onchange = () => open(Number($('stage').value));
$('prev').onclick = () => open(stage.id - 1);
$('next').onclick = () => open(Math.min(STAGES.length, stage.id + 1));
/** 누르는 즉시 한 번, 계속 누르고 있으면 반복 */
const hold = (id, action) => {
  const button = $(id);
  let timer = 0;
  const stop = () => { clearTimeout(timer); timer = 0; };
  const repeat = (wait) => { timer = setTimeout(() => { action(); repeat(80); }, wait); };
  button.classList.add('hold');
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    stop();
    action();
    repeat(400);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) button.addEventListener(type, stop);
  window.addEventListener('blur', stop);
  button.addEventListener('contextmenu', (e) => e.preventDefault());
  // 키보드로 누른 경우만 (손가락 · 마우스는 위의 pointerdown에서 이미 처리했다)
  button.onclick = (e) => { if (e.detail === 0) action(); };
};
hold('left', () => nudge(-10, 0));
hold('right', () => nudge(10, 0));
hold('up', () => nudge(0, -10));
hold('down', () => nudge(0, 10));
hold('narrow', () => resize(-10, 0));
hold('wide', () => resize(10, 0));
hold('short', () => resize(0, -10));
hold('tall', () => resize(0, 10));
$('undo').onclick = undo;
$('reset').onclick = () => {
  if (!confirm('바꾼 것을 모두 되돌릴까요?')) return;
  moved.clear(); removed.clear(); added.clear(); issued.clear(); bounces.clear();
  picked = null;
  renderChips();
  render();
};
/** 게시 토큰(Issues 쓰기)이 있으면 이슈를 바로 만들고, 없으면 이슈 작성 화면을 연다 */
const TOKEN = 'flyingChicken.publishToken';
const REPO = 'clyne-kim/flying_chicken';
const token = () => { try { return localStorage.getItem(TOKEN) || ''; } catch { return ''; } };
const showToken = () => { $('tokenState').textContent = token() ? '(저장됨)' : '(없음)'; };
$('tokenForm').onsubmit = (e) => {
  e.preventDefault();
  const value = $('token').value.trim();
  if (!value) return;
  try { localStorage.setItem(TOKEN, value); } catch { alert('저장 공간을 쓸 수 없습니다'); return; }
  $('token').value = '';
  showToken();
};
$('forget').onclick = () => {
  try { localStorage.removeItem(TOKEN); } catch {}
  showToken();
};
showToken();
$('publish').onclick = async () => {
  const text = $('out').value;
  if (!text) return;
  const drafts = STAGES.map(draft).filter((d) => d.bounce || d.changes.length + d.removed.length + d.added.length);
  const body = text + '\\n\\n\`\`\`json\\n' + JSON.stringify({drafts}) + '\\n\`\`\`\\n';
  const stages = drafts.map((d) => d.stageId + '번').join(', ');
  const title = '[stage-publish] ' + stages + ' (rev ' + META.rev + ' 기준)';
  const secret = token();
  if (!secret) {
    location.href = 'https://github.com/' + REPO + '/issues/new?title=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
    return;
  }
  if (!confirm(stages + ' 수정을 게시할까요? 설치된 앱에도 반영됩니다.')) return;
  $('publish').disabled = true;
  $('published').textContent = '요청을 보내는 중…';
  try {
    const res = await fetch('https://api.github.com/repos/' + REPO + '/issues', {method: 'POST', headers: {Authorization: 'Bearer ' + secret, Accept: 'application/vnd.github+json'}, body: JSON.stringify({title, body})});
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403 || res.status === 404 ? '토큰이 틀렸거나 만료됐거나 권한이 없습니다 (' + res.status + ')' : 'GitHub 오류 ' + res.status);
    const issue = await res.json();
    const link = document.createElement('a');
    link.href = issue.html_url;
    link.textContent = '#' + issue.number + ' 진행 보기';
    $('published').textContent = '게시를 요청했습니다. ';
    $('published').appendChild(link);
  } catch (e) {
    $('published').textContent = '요청 실패: ' + e.message;
  }
  $('publish').disabled = false;
};
$('copy').onclick = async () => {
  const out = $('out');
  if (!out.value) return;
  try { await navigator.clipboard.writeText(out.value); }
  catch { out.select(); document.execCommand('copy'); }
  $('copy').textContent = '복사됨 ✔';
  setTimeout(() => { $('copy').textContent = '요청 복사'; }, 1500);
};
const dropped = restore();
open(Number(location.hash.slice(1)) || 1);
if (dropped) $('info').textContent = '스테이지가 바뀌어 저장해 둔 수정 ' + dropped + '건을 버렸습니다';
// 뒤로 가기로 돌아온 경우에도 선택 상태가 맞게
window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });`;

export const renderEditorHtml = (stages: readonly StageDef[], meta: EditorMeta): string => {
  // </script>가 데이터에 섞여 문서를 끊지 않게 <를 이스케이프한다
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  const radius = { egg: EGG_RADIUS, launch: HEN_RADIUS, corn: CORN_RADIUS, fox: FOX_RADIUS, snow: SNOW_RADIUS, flower: FLOWER_RADIUS, portal: PORTAL_RADIUS };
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
<p class="sub">스냅샷 rev ${meta.rev} · ${meta.commit}. 고친 뒤 "게시 요청"을 누르면 검증을 거쳐 자동 게시됩니다 (아래 게시 토큰이 없으면 GitHub 이슈를 직접 제출). 설계 상담은 "요청 복사"로 Claude에게 붙여넣으세요. 규칙 검증은 "✔ 검증"(편집본을 설계 규칙으로 검사하고, 새로 잰 B를 아래에 반영)을 누르세요.</p>
<div class="row"><button id="prev" aria-label="이전">◀</button><select id="stage"></select><button id="next" aria-label="다음">▶</button></div>
<div class="row"><button id="less" aria-label="튕김 줄이기">튕김 −</button><p id="bounceInfo"></p><button id="more" aria-label="튕김 늘리기">튕김 +</button></div>
<svg id="board" viewBox="-35 150 755 1240"></svg>
<div id="pad">
<div id="head"><p id="info"></p><button id="verify">✔ 검증</button><button id="test">▶ 테스트</button></div>
<div id="chips"></div>
<div class="row"><button id="left">← 10</button><button id="up">↑ 10</button><button id="down">↓ 10</button><button id="right">→ 10</button><button id="undo">되돌리기</button></div>
<div class="row" id="size" hidden><button id="narrow">가로 −10</button><button id="wide">가로 +10</button><button id="short">세로 −10</button><button id="tall">세로 +10</button></div>
<div class="row"><select id="add" aria-label="추가"><option value="">＋ 추가…</option></select><button id="remove">삭제</button></div>
</div>
<textarea id="out" readonly placeholder="물체를 고치면 수정 요청 문장이 여기에 생깁니다"></textarea>
<div class="row"><button id="publish">게시 요청</button><button id="copy">요청 복사</button><button id="reset">전체 되돌리기</button></div>
<p id="published" role="status"></p>
<details><summary>게시 토큰 <span id="tokenState"></span></summary>
<p class="sub">flying_chicken 저장소의 Issues 쓰기 권한만 준 토큰을 넣으세요. 이 브라우저에 저장되고, 저장하면 "게시 요청"이 바로 게시를 시작합니다.</p>
<form id="tokenForm" class="row"><input id="token" type="password" autocomplete="off" aria-label="게시 토큰"><button>저장</button><button type="button" id="forget">지우기</button></form>
</details>
</main>
<script>
const STAGES = ${json(data(stages))};
const META = ${json(meta)};
const ARENA = ${json(ARENA)};
const RADIUS = ${json(radius)};
const MAX_N = ${MAX_BOUNCE_LIMIT};
const bounceLine = ${bounceLine.toString()};
const verifiedBLine = ${verifiedBLine.toString()};
const movedPosition = ${movedPosition.toString()};
const resizedAxis = ${resizedAxis.toString()};
const changeLine = ${changeLine.toString()};
const addedLine = ${addedLine.toString()};
const removedLine = ${removedLine.toString()};
const draftOf = ${draftOf.toString()};
${SCRIPT}
</script>
</body>
</html>
`;
};
