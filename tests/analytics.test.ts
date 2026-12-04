import { describe, expect, it } from 'vitest';
import { endParams, feedEmptyParams, newRun, parseFeedStats } from '../src/analytics/stageRun';

describe('지표: 스테이지 한 판', () => {
  const run = () => ({ ...newRun(12, 'abc', 2, false), shots: 4, fails: 3, aimCancels: 1, activeMs: 61_400, pathUsed: true });

  it('중간에 나가면 quit이고 별점 항목이 없다', () => {
    const p = endParams(run(), true);
    expect(p).toMatchObject({ stage: 12, result: 'quit', shots: 4, fails: 3, aim_cancels: 1, seconds: 61, path_used: 1, feed_empty: 1, cleared_before: 0 });
    expect(p).not.toHaveProperty('stars');
  });

  it('클리어면 이번 발사의 별점과 튕김 수를 담고, 파라미터는 25개 이하다', () => {
    const p = endParams(run(), false, { stars: 2, bounces: 3, minBounces: 2 });
    expect(p).toMatchObject({ result: 'clear', stars: 2, bounces: 3, min_bounces: 2 });
    expect(Object.keys(p).length).toBeLessThanOrEqual(25);
    for (const k of Object.keys(p)) expect(k.length).toBeLessThanOrEqual(40);
  });
});

describe('지표: 황금모이 0개', () => {
  it('저장값이 없거나 깨지면 지금부터 센다', () => {
    for (const raw of [null, '{', '{"firstSeen":"x"}']) expect(parseFeedStats(raw, 1000)).toEqual({ firstSeen: 1000, totalShots: 0, emptied: false });
  });

  it('처음 0개인지와 경과 시간을 알려준다', () => {
    const s = { firstSeen: 0, totalShots: 10, emptied: false };
    expect(feedEmptyParams(s, 3, 5 * 60_000)).toEqual({ stage: 3, total_shots: 10, minutes_since_first: 5, first_time: 1 });
    expect(feedEmptyParams({ ...s, emptied: true }, 3, 0).first_time).toBe(0);
  });
});
