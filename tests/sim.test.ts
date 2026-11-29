import { describe, expect, it } from 'vitest';
import { createFlight, moveBy, previewPath, step, DEFAULT_PARAMS, type FlightEvent } from '../src/core/sim';
import { ARENA, HEN_RADIUS, buildWorld, type StageDef } from '../src/core/stage';
import { vec } from '../src/core/vector';
import { TEST_STAGES } from '../src/stages/testStages';

const emptyStage = (bounceLimit: number): StageDef => ({
  id: 0,
  bounceLimit,
  designMinBounces: 0,
  launch: vec(360, 1200),
  egg: vec(-1000, -1000), // 닿지 않는 위치
  blocks: [],
});

const runToEnd = (stage: StageDef, dir = vec(1, -1)) => {
  const world = buildWorld(stage);
  let flight = createFlight(stage.launch, dir, stage.bounceLimit);
  const events: FlightEvent[] = [];
  for (let i = 0; i < 20_000 && flight.status === 'flying'; i++) {
    const r = step(flight, world);
    flight = r.flight;
    events.push(...r.events);
  }
  return { flight, events };
};

describe('flight', () => {
  it('reflects off the right wall', () => {
    const world = buildWorld(emptyStage(3));
    const f = createFlight(vec(360, 800), vec(1, 0), 3);
    const { flight, events } = moveBy(f, world, 400, true);
    expect(events[0]?.kind).toBe('bounce');
    expect(events[0]?.point.x).toBeCloseTo(ARENA.x + ARENA.w - HEN_RADIUS, 1);
    expect(flight.dir.x).toBeCloseTo(-1);
  });

  it('vanishes on the wall hit after N bounces', () => {
    for (const n of [0, 1, 3, 5]) {
      const { flight, events } = runToEnd(emptyStage(n));
      expect(flight.status).toBe('vanished');
      expect(events.filter((e) => e.kind === 'bounce')).toHaveLength(n);
    }
  });

  it('slows down but never below minSpeed', () => {
    const { flight } = runToEnd(emptyStage(5));
    expect(flight.speed).toBeGreaterThanOrEqual(DEFAULT_PARAMS.minSpeed);
    expect(flight.speed).toBeLessThan(DEFAULT_PARAMS.launchSpeed);
  });
});

describe('preview matches the real flight', () => {
  const dirs = [vec(-0.6, -0.8), vec(0.3, -1), vec(1, -0.2), vec(-0.05, -1)];

  for (const stage of TEST_STAGES) {
    for (const dir of dirs) {
      it(`stage ${stage.id} dir (${dir.x}, ${dir.y})`, () => {
        const world = buildWorld(stage);
        const preview = previewPath(world, stage.launch, dir, stage.bounceLimit);
        const { events } = runToEnd(stage, dir);
        // 미리보기의 꺾인 점(시작점 제외)은 실제 비행의 이벤트 지점과 같아야 한다
        const shown = preview.end === 'tail' ? preview.points.slice(1, -1) : preview.points.slice(1);
        shown.forEach((p, i) => {
          const e = events[i];
          expect(e).toBeDefined();
          expect(p.x).toBeCloseTo(e!.point.x, 6);
          expect(p.y).toBeCloseTo(e!.point.y, 6);
        });
      });
    }
  }
});
