import { describe, expect, it } from 'vitest';
import { createFlight, dirFromAngle, moveBy, previewBouncesFor, previewDropAt, previewPath, step, DEFAULT_PARAMS, MAX_FREE_BOUNCES, type FlightEvent } from '../src/core/sim';
import { ARENA, HEN_RADIUS, PORTAL_RADIUS, buildWorld, portalPairAt, type StageDef } from '../src/core/stage';
import { vec, type Vec2 } from '../src/core/vector';
import { STAGES } from '../src/stages/loadStages';

const stageWith = (over: Partial<StageDef>): StageDef => ({
  id: 0,
  bounceLimit: 3,
  designMinBounces: 0,
  requiresCorn: false,
  newGimmick: null,
  launch: vec(360, 1200),
  egg: vec(-1000, -1000), // 닿지 않는 위치
  blocks: [],
  curves: [],
  portals: [],
  corns: [],
  foxes: [],
  snows: [],
  flowers: [],
  ...over,
});

const runToEnd = (stage: StageDef, dir: Vec2 = vec(1, -1)) => {
  const world = buildWorld(stage);
  let flight = createFlight(stage.launch, dir, stage.bounceLimit, DEFAULT_PARAMS);
  const events: FlightEvent[] = [];
  for (let i = 0; i < 40_000 && flight.status === 'flying'; i++) {
    const r = step(flight, world);
    flight = r.flight;
    events.push(...r.events);
  }
  return { flight, events };
};

describe('flight', () => {
  it('reflects off the right wall', () => {
    const world = buildWorld(stageWith({}));
    const { flight, events } = moveBy(createFlight(vec(360, 800), vec(1, 0), 3), world, 400, true);
    expect(events[0]?.kind).toBe('bounce');
    expect(events[0]?.kind === 'bounce' && events[0].point.x).toBeCloseTo(ARENA.x + ARENA.w - HEN_RADIUS, 1);
    expect(flight.dir.x).toBeCloseTo(-1);
  });

  it('vanishes on the wall hit after N bounces', () => {
    for (const n of [0, 1, 3, 5]) {
      const { flight, events } = runToEnd(stageWith({ bounceLimit: n }));
      expect(flight.status).toBe('vanished');
      expect(events.filter((e) => e.kind === 'bounce')).toHaveLength(n);
    }
  });

  it('slows down but never below minSpeed', () => {
    const { flight } = runToEnd(stageWith({ bounceLimit: 5 }));
    expect(flight.speed).toBeGreaterThanOrEqual(DEFAULT_PARAMS.minSpeed);
    expect(flight.speed).toBeLessThan(DEFAULT_PARAMS.launchSpeed);
  });
});

describe('gimmicks', () => {
  it('trampoline restores launch speed on bounce', () => {
    const stage = stageWith({ blocks: [{ x: 600, y: 190, w: 90, h: 1180, type: 'trampoline' }], launch: vec(100, 800) });
    const world = buildWorld(stage);
    let f = { ...createFlight(stage.launch, vec(1, 0), 3), speed: 800 };
    let boosted = false;
    for (let i = 0; i < 200 && !boosted; i++) {
      const r = step(f, world);
      f = r.flight;
      boosted = r.events.some((e) => e.kind === 'bounce' && e.surface === 'trampoline');
    }
    expect(boosted).toBe(true);
    expect(f.speed).toBe(DEFAULT_PARAMS.launchSpeed);
  });

  it('trampoline bounces do not use up N', () => {
    // 오른쪽 벽 전체가 트램펄린: N=0이어도 트램펄린에서는 튕기고, 왼쪽 일반 벽에서 사라진다
    const stage = stageWith({
      bounceLimit: 0,
      blocks: [{ x: 600, y: 190, w: 90, h: 1180, type: 'trampoline' }],
      launch: vec(300, 800),
    });
    const { flight, events } = runToEnd(stage, vec(1, 0));
    const bounces = events.filter((e) => e.kind === 'bounce');
    expect(bounces).toHaveLength(1);
    expect(bounces[0]).toMatchObject({ surface: 'trampoline', free: true, index: 0 });
    expect(flight.bounces).toBe(0);
    expect(flight.freeBounces).toBe(1);
    expect(events.at(-1)).toMatchObject({ kind: 'vanished', cause: 'limit' });
  });

  it('trampoline ping-pong is capped so the flight always ends', () => {
    const stage = stageWith({
      bounceLimit: 0,
      blocks: [
        { x: 30, y: 190, w: 60, h: 1180, type: 'trampoline' },
        { x: 630, y: 190, w: 60, h: 1180, type: 'trampoline' },
      ],
      launch: vec(360, 800),
    });
    const { flight } = runToEnd(stage, vec(1, 0));
    expect(flight.status).toBe('vanished');
    expect(flight.freeBounces).toBe(MAX_FREE_BOUNCES);
  });

  it('preview stops after the given number of bounces (GDD 5.2)', () => {
    const stage = stageWith({
      bounceLimit: 3,
      blocks: [{ x: 600, y: 190, w: 90, h: 1180, type: 'trampoline' }],
      launch: vec(300, 800),
    });
    for (const n of [1, 2, 3]) {
      const p = previewPath(buildWorld(stage), stage.launch, vec(1, 0), 3, n);
      expect(p.bounces).toHaveLength(n);
      expect(p.end).toBe('tail');
    }
  });

  it('preview bounces shrink by stage band: 1~10 → 3, 11~20 → 2, 21~ → 1', () => {
    expect([1, 10, 11, 20, 21, 30, 99].map(previewBouncesFor)).toEqual([3, 3, 2, 2, 1, 1, 1]);
    expect(previewDropAt(1)).toBeNull();
    expect(previewDropAt(10)).toBeNull();
    expect(previewDropAt(11)).toBe(2);
    expect(previewDropAt(21)).toBe(1);
    expect(previewDropAt(22)).toBeNull();
  });

  it('preview skips trampoline bounces when counting to 3', () => {
    const stage = stageWith({
      bounceLimit: 3,
      blocks: [{ x: 600, y: 190, w: 90, h: 1180, type: 'trampoline' }],
      launch: vec(300, 800),
    });
    const p = previewPath(buildWorld(stage), stage.launch, vec(1, 0), 3);
    // 트램펄린 ↔ 왼쪽 벽을 오가며 N을 쓰는 튕김 3번까지 보여준다
    expect(p.bounces).toHaveLength(3);
    expect(p.freeBounces).toHaveLength(3);
    expect(p.end).toBe('tail');
  });

  it('straw wall makes the hen vanish without bouncing', () => {
    const stage = stageWith({ blocks: [{ x: 600, y: 190, w: 90, h: 1180, type: 'straw' }], launch: vec(100, 800) });
    const { flight, events } = runToEnd(stage, vec(1, 0));
    expect(flight.bounces).toBe(0);
    expect(events.at(-1)).toMatchObject({ kind: 'vanished', cause: 'straw' });
  });

  it('fence breaks on hit and is passable for the rest of the same flight (GDD 4.2.1-2)', () => {
    const stage = stageWith({
      blocks: [{ x: 300, y: 500, w: 120, h: 40, type: 'fence' }],
      launch: vec(360, 1200),
      bounceLimit: 3,
    });
    const first = runToEnd(stage, vec(0, -1));
    expect(first.events[0]).toMatchObject({ kind: 'bounce', surface: 'fence' });
    expect(first.events[1]).toMatchObject({ kind: 'break', block: 0 });
    expect(first.flight.brokenBlocks).toEqual([0]);
    // 바닥에 튕겨 돌아오면 부서진 울타리를 지나 천장에 닿는다
    const fenceHits = first.events.filter((e) => e.kind === 'bounce' && e.surface === 'fence');
    expect(fenceHits).toHaveLength(1);
    const bounces = first.events.filter((e) => e.kind === 'bounce');
    const third = bounces[2];
    expect(third?.kind === 'bounce' && third.point.y).toBeCloseTo(ARENA.y + HEN_RADIUS, 0);
    // 다음 발사는 온전한 울타리에서 다시 시작한다
    const second = runToEnd(stage, vec(0, -1));
    expect(second.events[0]).toMatchObject({ kind: 'bounce', surface: 'fence' });
  });

  it('portal teleports keeping direction', () => {
    const stage = stageWith({ portals: [{ a: vec(360, 900), b: vec(200, 500) }] });
    const world = buildWorld(stage);
    const { flight, events } = moveBy(createFlight(stage.launch, vec(0, -1), 3), world, 100_000, true);
    expect(events[0]).toMatchObject({ kind: 'portal' });
    expect(flight.pos.x).toBeCloseTo(200);
    expect(flight.pos.y).toBeCloseTo(500 - PORTAL_RADIUS, 1);
    expect(flight.dir.y).toBeCloseTo(-1);
  });

  it('portal exit next to a wall does not tunnel through it', () => {
    // 출구 포탈이 오른쪽 벽 가까이 있고 벽 쪽으로 나오는 경우 (스테이지 25 버그)
    const right = ARENA.x + ARENA.w;
    const exit = vec(right - HEN_RADIUS - 10, 500);
    const stage = stageWith({ portals: [{ a: vec(360, 900), b: exit }] });
    const dir = dirFromAngle(-Math.PI / 6); // 오른쪽 위
    const start = vec(360 - Math.cos(-Math.PI / 6) * 200, 900 - Math.sin(-Math.PI / 6) * 200);
    const world = buildWorld(stage);
    let flight = createFlight(start, dir, 3);
    const events: FlightEvent[] = [];
    for (let i = 0; i < 20_000 && flight.status === 'flying'; i++) {
      const r = step(flight, world);
      flight = r.flight;
      events.push(...r.events);
      expect(flight.pos.x).toBeLessThanOrEqual(right - HEN_RADIUS + 0.1);
      expect(flight.pos.x).toBeGreaterThanOrEqual(ARENA.x + HEN_RADIUS - 0.1);
      expect(flight.pos.y).toBeGreaterThanOrEqual(ARENA.y + HEN_RADIUS - 0.1);
    }
    expect(events[0]).toMatchObject({ kind: 'portal' });
    expect(events[1]).toMatchObject({ kind: 'bounce' });
  });

  it('corn adds one bounce to this shot', () => {
    const stage = stageWith({ bounceLimit: 1, corns: [vec(360, 900)] });
    const { flight, events } = runToEnd(stage, vec(0, -1));
    expect(events[0]).toMatchObject({ kind: 'corn', index: 0 });
    expect(flight.bounceLimit).toBe(2);
    expect(events.filter((e) => e.kind === 'bounce')).toHaveLength(2);
  });

  describe('snow coat', () => {
    const run = (patch: Partial<StageDef>, limit = 3) => {
      const stage = stageWith(patch);
      return moveBy(createFlight(stage.launch, vec(0, -1), limit), buildWorld(stage), 1500);
    };
    const kinds = (events: readonly FlightEvent[]) => events.map((e) => e.kind);

    it('turns the fox into a snowman once and flies on', () => {
      const { flight, events } = run({ snows: [vec(360, 1050)], foxes: [vec(360, 800)], egg: vec(360, 400) });
      expect(kinds(events)).toEqual(['snow', 'snowman', 'cleared']);
      expect(flight).toMatchObject({ coated: false, bounces: 0, snowmen: [0] });
    });

    it('only blocks one fox', () => {
      const { events } = run({ snows: [vec(360, 1050)], foxes: [vec(360, 800), vec(360, 500)] });
      expect(events.at(-1)).toMatchObject({ kind: 'vanished', cause: 'fox' });
    });

    it('bounces off straw like a wall, using one bounce', () => {
      const { flight, events } = run({ snows: [vec(360, 1050)], blocks: [{ x: 260, y: 700, w: 200, h: 40, type: 'straw' }] });
      expect(kinds(events).slice(0, 3)).toEqual(['snow', 'shield', 'bounce']);
      expect(flight).toMatchObject({ coated: false, bounces: expect.any(Number) });
      expect(flight.bounces).toBeGreaterThan(0);
    });

    it('keeps a second pile for later while already coated', () => {
      const { flight } = run({ snows: [vec(360, 1100), vec(360, 950)] });
      expect(flight.snowsTaken).toEqual([0]);
    });

    it('is reflected in the aim preview', () => {
      const stage = stageWith({ snows: [vec(360, 1050)], foxes: [vec(360, 800)], egg: vec(360, 400) });
      expect(previewPath(buildWorld(stage), stage.launch, vec(0, -1), 3, 1).end).toBe('cleared');
    });
  });

  describe('flower switch and vine door', () => {
    const door = { x: 260, y: 700, w: 200, h: 40, type: 'vine' } as const;
    const run = (patch: Partial<StageDef>, limit = 3) => {
      const stage = stageWith(patch);
      return moveBy(createFlight(stage.launch, vec(0, -1), limit), buildWorld(stage), 1500);
    };
    const kinds = (events: readonly FlightEvent[]) => events.map((e) => e.kind);

    it('a closed vine door bounces like a wall and costs one bounce', () => {
      const { flight, events } = run({ blocks: [door], egg: vec(360, 400) });
      expect(kinds(events)[0]).toBe('bounce');
      expect(events[0]).toMatchObject({ surface: 'vine', free: false });
      expect(flight.bounces).toBeGreaterThan(0);
      expect(flight.vinesOpen).toBe(false);
    });

    it('passing the flower opens the door', () => {
      const { flight, events } = run({ blocks: [door], flowers: [vec(360, 1050)], egg: vec(360, 400) });
      expect(kinds(events)).toEqual(['flower', 'cleared']);
      expect(flight).toMatchObject({ bounces: 0, vinesOpen: true });
    });

    it('the door is still closed when the flower is not on the path', () => {
      const { events } = run({ blocks: [door], flowers: [vec(100, 1050)], egg: vec(360, 400) });
      expect(kinds(events)[0]).toBe('bounce');
    });

    it('a second flower closes the door again', () => {
      const { events } = run({ blocks: [door], flowers: [vec(360, 1100), vec(360, 950)], egg: vec(360, 400) });
      expect(events.slice(0, 3)).toMatchObject([{ kind: 'flower', open: true }, { kind: 'flower', open: false }, { kind: 'bounce', surface: 'vine' }]);
    });

    it('passing the same flower again after leaving it closes the door', () => {
      // 위로 꽃을 지나 천장 쪽 벽에 튕기고 같은 꽃을 다시 지난다
      const wall = { x: 260, y: 700, w: 200, h: 40, type: 'wall' } as const;
      const { events } = run({ blocks: [wall], flowers: [vec(360, 1050)], egg: vec(100, 100) });
      expect(events.slice(0, 3)).toMatchObject([{ kind: 'flower', open: true }, { kind: 'bounce' }, { kind: 'flower', open: false }]);
    });

    it('toggles once per visit even when moved in tiny steps', () => {
      const stage = stageWith({ flowers: [vec(360, 1050)], egg: vec(100, 100) });
      const world = buildWorld(stage);
      let flight = createFlight(stage.launch, vec(0, -1), 3);
      const events: FlightEvent[] = [];
      for (let i = 0; i < 300; i++) {
        const res = moveBy(flight, world, 1);
        flight = res.flight;
        events.push(...res.events);
      }
      expect(kinds(events)).toEqual(['flower']);
      expect(flight.vinesOpen).toBe(true);
    });

    it('step-by-step flight and one long move toggle identically on the published flower stages', () => {
      const brief = (events: readonly FlightEvent[]) => events.map((e) => (e.kind === 'flower' ? `flower${e.index}:${e.open}` : e.kind));
      let revisits = 0;
      for (const stage of STAGES.filter((s) => s.flowers.length > 0)) {
        const world = buildWorld(stage);
        for (let deg = 181; deg < 360; deg += 0.5) {
          const start = createFlight(stage.launch, dirFromAngle((deg * Math.PI) / 180), stage.bounceLimit);
          const long = brief(moveBy(start, world, 100_000).events);
          let flight = start;
          const stepped: FlightEvent[] = [];
          // 끝나지 않는 배치에서 테스트가 멈추지 않게 상한을 둔다 (동기 반복은 vitest 시간 제한이 끊지 못한다)
          for (let i = 0; i < 40_000 && flight.status === 'flying'; i++) {
            const res = step(flight, world);
            flight = res.flight;
            stepped.push(...res.events);
          }
          expect(brief(stepped), `stage ${stage.id} at ${deg}`).toEqual(long);
          if (long.filter((e) => e.startsWith('flower')).length > 1) revisits += 1;
        }
      }
      expect(revisits).toBeGreaterThan(0);
    }, 60_000);

    it('starts every new flight with the door closed', () => {
      const stage = stageWith({ blocks: [door], flowers: [vec(360, 1050)], egg: vec(360, 400) });
      expect(createFlight(stage.launch, vec(0, -1), 3).vinesOpen).toBe(false);
    });

    it('is reflected in the aim preview', () => {
      const stage = stageWith({ blocks: [door], flowers: [vec(360, 1050)], egg: vec(360, 400) });
      expect(previewPath(buildWorld(stage), stage.launch, vec(0, -1), 3, 1).end).toBe('cleared');
      expect(previewPath(buildWorld(stageWith({ blocks: [door], egg: vec(360, 400) })), stage.launch, vec(0, -1), 3, 1).end).not.toBe('cleared');
    });
  });

  it('fox makes the hen vanish', () => {
    const stage = stageWith({ foxes: [vec(360, 700)] });
    const { flight, events } = runToEnd(stage, vec(0, -1));
    expect(flight.status).toBe('vanished');
    expect(events.at(-1)).toMatchObject({ kind: 'vanished', cause: 'fox' });
  });
});

describe('preview matches the real flight (all stages)', () => {
  const angles = [200, 230, 250, 265, 275, 290, 310, 335];

  for (const stage of STAGES) {
    it(`stage ${stage.id}`, () => {
      const world = buildWorld(stage);
      for (const deg of angles) {
        const dir = dirFromAngle((deg * Math.PI) / 180);
        const preview = previewPath(world, stage.launch, dir, stage.bounceLimit);
        const { events } = runToEnd(stage, dir);
        const realBounces = events.flatMap((e) => (e.kind === 'bounce' && !e.free ? [e.point] : []));
        preview.bounces.forEach((p, i) => {
          expect(p.x).toBeCloseTo(realBounces[i]!.x, 6);
          expect(p.y).toBeCloseTo(realBounces[i]!.y, 6);
        });
        if (preview.end !== 'tail') {
          const last = events.at(-1)!;
          expect(last.kind).toBe(preview.end);
          if ('point' in last) {
            expect(preview.endPoint.x).toBeCloseTo(last.point.x, 6);
            expect(preview.endPoint.y).toBeCloseTo(last.point.y, 6);
          }
        }
      }
    });
  }
});

describe('full path preview (path view item, GDD 4.3.1)', () => {
  const angles = [200, 215, 230, 245, 255, 265, 275, 285, 295, 310, 325, 340];

  for (const stage of STAGES) {
    it(`stage ${stage.id}: draws every bounce up to the real end`, () => {
      const world = buildWorld(stage);
      for (const deg of angles) {
        const dir = dirFromAngle((deg * Math.PI) / 180);
        const preview = previewPath(world, stage.launch, dir, stage.bounceLimit, Number.POSITIVE_INFINITY);
        const { events } = runToEnd(stage, dir);
        const last = events.at(-1)!;
        expect(preview.end, `${deg}°`).toBe(last.kind);
        const realBounces = events.filter((e) => e.kind === 'bounce' && !e.free).length;
        expect(preview.bounces.length, `${deg}°`).toBe(realBounces);
      }
    });
  }
});

describe('bounce event normal', () => {
  it('reports the wall normal for effects', () => {
    const stage = stageWith({ launch: vec(360, 800) });
    const world = buildWorld(stage);
    const r = moveBy(createFlight(stage.launch, vec(1, 0), 3), world, 100_000, true);
    const b = r.events.find((e) => e.kind === 'bounce');
    expect(b && b.kind === 'bounce' ? b.normal : null).toEqual(vec(-1, 0));
  });
});

describe('portalPairAt', () => {
  it('returns the pair whose well is nearest to the point', () => {
    const portals = [
      { a: { x: 100, y: 1000 }, b: { x: 100, y: 700 } },
      { a: { x: 500, y: 700 }, b: { x: 500, y: 300 } },
    ];
    expect(portalPairAt(portals, { x: 110, y: 710 })).toBe(0);
    expect(portalPairAt(portals, { x: 490, y: 320 })).toBe(1);
  });
});
