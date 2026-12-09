import type { StageDef } from '../core/stage';

/**
 * 스테이지 물체의 이름과 좌표. 배치 그림(diagram.ts)과 편집기(editorHtml.ts)가 같이 써서
 * "여우2"가 어디서나 같은 물체를 가리키게 한다. 번호는 stages.json에 적힌 순서다.
 */
export type ObjectKind = 'egg' | 'launch' | 'corn' | 'fox' | 'snow' | 'flower' | 'portal' | 'wall' | 'trampoline' | 'straw' | 'fence' | 'vine' | 'pillar' | 'curve';

export interface StageObject {
  readonly name: string;
  readonly kind: ObjectKind;
  /** stages.json의 좌표: 블록은 왼쪽 위, 그 밖은 중심. 테두리 곡면은 라벨 위치 */
  readonly x: number;
  readonly y: number;
  /** 블록만 */
  readonly w?: number;
  readonly h?: number;
  /** 원형 기둥만 */
  readonly r?: number;
  /** 테두리 곡면은 한 점으로 옮길 수 없다 */
  readonly fixed?: boolean;
}

const BLOCK_NAMES = { wall: '벽', trampoline: '트램펄린', straw: '지푸라기', fence: '울타리', vine: '덩굴 문' } as const;

export const stageObjects = (s: StageDef): StageObject[] => {
  const out: StageObject[] = [];
  const count: Record<string, number> = {};
  const next = (base: string): string => `${base}${(count[base] = (count[base] ?? 0) + 1)}`;
  for (const b of s.blocks) out.push({ name: next(BLOCK_NAMES[b.type]), kind: b.type, x: b.x, y: b.y, w: b.w, h: b.h });
  for (const cv of s.curves) {
    if (cv.shape === 'circle') out.push({ name: next('기둥'), kind: 'pillar', x: cv.c.x, y: cv.c.y, r: cv.r });
    else {
      const mid = (cv.from + cv.to) / 2;
      const x = cv.side === 'left' ? 60 : cv.side === 'right' ? 660 : mid;
      const y = cv.side === 'top' ? 220 : cv.side === 'bottom' ? 1340 : mid;
      out.push({ name: next(cv.shape === 'bump' ? '볼록' : '오목'), kind: 'curve', x, y, fixed: true });
    }
  }
  s.portals.forEach((p, i) => {
    const pair = String.fromCharCode(65 + i);
    out.push({ name: `우물${pair}1`, kind: 'portal', x: p.a.x, y: p.a.y }, { name: `우물${pair}2`, kind: 'portal', x: p.b.x, y: p.b.y });
  });
  for (const p of s.corns) out.push({ name: next('옥수수'), kind: 'corn', x: p.x, y: p.y });
  for (const p of s.foxes) out.push({ name: next('여우'), kind: 'fox', x: p.x, y: p.y });
  for (const p of s.snows) out.push({ name: next('눈더미'), kind: 'snow', x: p.x, y: p.y });
  for (const p of s.flowers) out.push({ name: next('꽃'), kind: 'flower', x: p.x, y: p.y });
  out.push({ name: '알', kind: 'egg', x: s.egg.x, y: s.egg.y }, { name: '발사', kind: 'launch', x: s.launch.x, y: s.launch.y });
  return out;
};
