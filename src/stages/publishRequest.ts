import type { StageDef } from '../core/stage';
import type { Vec2 } from '../core/vector';
import { applyDraft, type Draft } from './draft';
import { DEFAULT_LAUNCH, parseStage, type RawStage } from './loadStages';
import { stageObjects } from './objects';
import { verifyStage, type VerifyResult } from './verify';

/**
 * 편집기의 "게시 요청" 이슈를 stages.json에 반영하는 계산 (.github/workflows/publish-stage.yml).
 * 이슈 본문은 밖에서 온 글자이므로 데이터로만 읽고, 하나라도 맞지 않으면 던진다.
 */

/** 본문의 ```json 블록에서 초안 목록을 꺼낸다 */
export const parseRequest = (body: string): Draft[] => {
  const text = /```json\s*\n([\s\S]*?)\n\s*```/.exec(body)?.[1];
  if (!text) throw new Error('이슈 본문에 json 블록이 없습니다');
  const { drafts } = JSON.parse(text) as { drafts?: unknown };
  if (!Array.isArray(drafts) || drafts.length === 0) throw new Error('수정 내용이 없습니다');
  const ids = (drafts as Draft[]).map((d) => d.stageId);
  if (new Set(ids).size !== ids.length) throw new Error('같은 판의 수정이 두 번 들어 있습니다');
  return drafts as Draft[];
};

const point = (v: Vec2): [number, number] => [v.x, v.y];

/** 고친 StageDef를 stages.json 형식으로. 원래 항목의 키 순서와 생략을 지킨다 */
export const toRawStage = (before: RawStage, s: StageDef): RawStage => {
  const out: Record<string, unknown> = { ...before };
  const list = (key: string, values: readonly unknown[]) => {
    if (values.length) out[key] = values;
    else if (!Array.isArray(out[key]) || (out[key] as unknown[]).length) delete out[key];
  };
  out.bounceLimit = s.bounceLimit;
  out.designMinBounces = s.designMinBounces;
  out.egg = point(s.egg);
  if (before.launch || s.launch.x !== DEFAULT_LAUNCH.x || s.launch.y !== DEFAULT_LAUNCH.y) out.launch = point(s.launch);
  list('blocks', s.blocks.map(({ x, y, w, h, type }) => (type === 'wall' ? { x, y, w, h } : { x, y, w, h, type })));
  list('curves', s.curves.map((c) => (c.shape === 'circle' ? { shape: c.shape, c: point(c.c), r: c.r } : { shape: c.shape, side: c.side, from: c.from, to: c.to, depth: c.depth })));
  list('portals', s.portals.map((p) => ({ a: point(p.a), b: point(p.b) })));
  list('corns', s.corns.map(point));
  list('foxes', s.foxes.map(point));
  list('snows', s.snows.map(point));
  list('flowers', s.flowers.map(point));
  return out as unknown as RawStage;
};

/** 초안 하나를 적용하고 편집기의 "✔ 검증"과 같은 규칙으로 검사한다 */
export const applyRequest = (before: RawStage, draft: Draft): { raw: RawStage; result: VerifyResult } => {
  const stage = parseStage(before);
  // 추가한 물체는 원래 좌표가 없으므로, 같은 것이 이미 있으면 두 번 보낸 요청으로 본다
  const existing = new Set(stageObjects(stage).map((o) => [o.kind, o.x, o.y, o.w ?? '', o.h ?? ''].join()));
  for (const a of draft.added) {
    const [x, y, w, h] = a.state;
    if (existing.has([a.kind, x, y, w ?? '', h ?? ''].join())) throw new Error(`${a.name}과 같은 물체가 이미 있습니다. 편집기를 새로고침하세요`);
    if (!a.state.every((v) => Number.isFinite(v))) throw new Error(`${a.name}의 좌표가 숫자가 아닙니다`);
  }
  const edited = applyDraft(stage, draft);
  const result = verifyStage(edited);
  const raw = toRawStage(before, { ...edited, designMinBounces: result.b ?? edited.designMinBounces });
  parseStage(raw);
  return { raw, result };
};

const summary = (r: VerifyResult): string => `B ${r.b}, N ${r.n}, ★3 약 ${r.star3Deg.toFixed(1)}°, 클리어 약 ${r.clearDeg.toFixed(1)}°`;

/** stageNotes.json의 해당 판 확인 문구에서 수치를 바꾼다 (없으면 붙인다). 다른 줄은 그대로 둔다 */
export const updatedNotes = (text: string, id: number, r: VerifyResult): string => {
  const old = (JSON.parse(text) as { playCheck: Record<string, string> }).playCheck[String(id)];
  const numbers = /\(B [^()]*클리어 약 [^()]*\)/;
  const next = old === undefined ? `편집기에서 배치 수정 (${summary(r)}). 직접 플레이 확인` : numbers.test(old) ? old.replace(numbers, `(${summary(r)})`) : `${old} · 편집기에서 수정 (${summary(r)})`;
  if (old === undefined) return text.replace('"playCheck": {\n', `"playCheck": {\n    "${id}": ${JSON.stringify(next)},\n`);
  return text.replace(`"${id}": ${JSON.stringify(old)}`, () => `"${id}": ${JSON.stringify(next)}`);
};

/** GDD의 "계획 · 결과" 표에서 해당 판의 B · N · ★3 폭 · 클리어 폭을 바꾼다. 그런 줄이 없으면 그대로 */
export const updatedGdd = (text: string, id: number, r: VerifyResult): string =>
  text.replace(new RegExp(`^(\\| ${id} \\|.*\\|) \\d+ \\| \\d+ \\| 약 [\\d.]+° \\| 약 [\\d.]+° \\|$`, 'm'), `$1 ${r.b} | ${r.n} | 약 ${r.star3Deg.toFixed(1)}° | 약 ${r.clearDeg.toFixed(1)}° |`);

export const report = (id: number, r: VerifyResult): string =>
  [`### ${id}번: ${r.passed ? '통과' : '규칙 위반'} (${summary(r)})`, ...r.checks.filter((c) => !c.ok).map((c) => `- ${c.name}: ${c.detail ?? ''}`)].join('\n');
