import type { StageDef } from '../core/stage';
import { vec } from '../core/vector';

const LAUNCH = vec(360, 1270);

/**
 * M1 테스트 스테이지 (기본 벽만). GDD 5.4 곡선의 1~3스테이지에 해당.
 * N과 감속은 플레이하며 조정한다.
 */
export const TEST_STAGES: readonly StageDef[] = [
  {
    // 튜토리얼: 바로 위의 알을 맞힌다 (직선 허용)
    id: 1,
    bounceLimit: 2,
    designMinBounces: 0,
    launch: LAUNCH,
    egg: vec(360, 520),
    blocks: [],
  },
  {
    // 가운데 가로벽이 직선을 막는다 → 옆벽 1번
    id: 2,
    bounceLimit: 3,
    designMinBounces: 1,
    launch: LAUNCH,
    egg: vec(360, 460),
    blocks: [{ x: 200, y: 760, w: 320, h: 40 }],
  },
  {
    // 왼쪽 위 구석의 알, 왼쪽에 붙은 선반이 막는다 → 오른벽 + 천장 2번
    id: 3,
    bounceLimit: 4,
    designMinBounces: 2,
    launch: LAUNCH,
    egg: vec(150, 330),
    blocks: [{ x: 30, y: 560, w: 370, h: 40 }],
  },
];
