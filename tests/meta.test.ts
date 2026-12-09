import { describe, expect, it } from 'vitest';
import {
  GOLDEN_FEED,
  canWatchAd,
  consume,
  formatCountdown,
  grant,
  initialGoldenFeed,
  msToNext,
  rewardAd,
  settle,
} from '../src/meta/goldenFeed';
import {
  currentStageId,
  emptyProgress,
  isUnlocked,
  markIntroSeen,
  recordClear,
  starsForBounces,
  starThresholds,
  totalStars,
  threeStarCount,
  firstBelowThreeStars,
  farmIntroAt,
  farmOf,
  markFarmSeen,
} from '../src/meta/progress';
import { SAVE_KEY, defaultSave, loadSave, parseSave, writeSave, type KeyValueStore } from '../src/meta/save';

const MIN = 60_000;
const I = GOLDEN_FEED.intervalMs;

describe('goldenFeed (GDD 6.1)', () => {
  it('starts with 10', () => {
    expect(initialGoldenFeed(0).count).toBe(10);
  });

  it('recharges 1 every 3 minutes up to 10', () => {
    const s = { count: 7, timerStart: 0 };
    expect(settle(s, 3 * MIN - 1).count).toBe(7);
    expect(settle(s, 3 * MIN).count).toBe(8);
    expect(settle(s, 9 * MIN).count).toBe(10);
    expect(settle(s, 60 * MIN).count).toBe(10);
  });

  it('keeps the partial interval when recharging', () => {
    const s = settle({ count: 7, timerStart: 0 }, 4 * MIN);
    expect(s.count).toBe(8);
    expect(msToNext(s, 4 * MIN)).toBe(2 * MIN);
  });

  it('stops the timer at the cap and restarts it on the first launch', () => {
    const full = initialGoldenFeed(0);
    expect(msToNext(full, 30 * MIN)).toBeNull();
    const after = consume(full, 40 * MIN)!;
    expect(after.count).toBe(9);
    expect(msToNext(after, 40 * MIN)).toBe(I);
  });

  it('cannot launch at 0', () => {
    let s = initialGoldenFeed(0);
    for (let i = 0; i < 10; i++) s = consume(s, 0)!;
    expect(s.count).toBe(0);
    expect(consume(s, 0)).toBeNull();
  });

  it('clear reward can go over the cap', () => {
    const full = initialGoldenFeed(0);
    expect(grant(full, 1, 30 * MIN).count).toBe(11);
    // 상한 이상이면 충전하지 않는다
    expect(settle(grant(full, 1, 30 * MIN), 90 * MIN).count).toBe(11);
  });

  it('ad is only available at 0 and gives 10', () => {
    let s = initialGoldenFeed(0);
    expect(canWatchAd(s, 0)).toBe(false);
    expect(rewardAd(s, 0)).toBeNull();
    for (let i = 0; i < 10; i++) s = consume(s, 0)!;
    expect(rewardAd(s, 1000)!.count).toBe(10);
  });

  it('survives the device clock going backwards', () => {
    const s = { count: 2, timerStart: 100 * MIN };
    expect(settle(s, 50 * MIN)).toEqual({ count: 2, timerStart: 50 * MIN });
  });

  it('formats the countdown', () => {
    expect(formatCountdown(4 * MIN + 12_000)).toBe('04:12');
    expect(formatCountdown(500)).toBe('00:01');
  });
});

describe('progress (GDD 4.4)', () => {
  it('stars by star-bounces against the stage B (★3 ≤ B, ★2 = B + 1)', () => {
    expect([0, 2, 3, 4, 7].map((b) => starsForBounces(b, 2))).toEqual([3, 3, 2, 1, 1]);
    expect([0, 1, 2].map((b) => starsForBounces(b, 0))).toEqual([3, 2, 1]);
    expect(starThresholds(3)).toEqual({ three: 3, two: 4 });
  });

  it('unlocks stages in order', () => {
    let p = emptyProgress();
    expect(isUnlocked(p, 1)).toBe(true);
    expect(isUnlocked(p, 2)).toBe(false);
    p = recordClear(p, 1, 1, 4).progress;
    expect(isUnlocked(p, 2)).toBe(true);
    expect(currentStageId(p, 30)).toBe(2);
  });

  it('keeps the fewest star bounces, even when stars do not change', () => {
    let p = recordClear(emptyProgress(), 5, 1, 6).progress;
    const same = recordClear(p, 5, 1, 4);
    expect(same.improved).toBe(false);
    p = same.progress;
    expect(p.bestBounces).toEqual({ 5: 4 });
    p = recordClear(p, 5, 1, 7).progress;
    expect(p.bestBounces).toEqual({ 5: 4 });
    p = recordClear(p, 5, 3, 0).progress;
    expect(p.bestBounces).toEqual({ 5: 0 });
  });

  it('keeps the best stars and reports first clear / improvement', () => {
    let r = recordClear(emptyProgress(), 5, 2, 3);
    expect(r).toMatchObject({ stars: 2, firstClear: true, improved: false });
    r = recordClear(r.progress, 5, 1, 5);
    expect(r).toMatchObject({ stars: 1, firstClear: false, improved: false });
    expect(r.progress.best[5]).toBe(2);
    r = recordClear(r.progress, 5, 3, 2);
    expect(r).toMatchObject({ stars: 3, improved: true });
    expect(totalStars(r.progress)).toBe(3);
  });

  it('when everything is cleared the current stage is the last one', () => {
    let p = emptyProgress();
    for (let id = 1; id <= 3; id++) p = recordClear(p, id, 3, 1).progress;
    expect(currentStageId(p, 3)).toBe(3);
  });

  it('knows which farm a stage belongs to and where a new farm starts (GDD 5.6)', () => {
    expect([1, 30, 31, 60, 61, 90].map(farmOf)).toEqual([1, 1, 2, 2, 3, 3]);
    expect([1, 30, 31, 32, 60, 61, 62].map(farmIntroAt)).toEqual([null, null, 2, null, null, 3, null]);
  });

  it('remembers seen farm intros once', () => {
    const p = markFarmSeen(markFarmSeen(emptyProgress(), 2), 2);
    expect(p.seenFarms).toEqual([2]);
  });

  it('remembers seen gimmick intros once', () => {
    const p = markIntroSeen(markIntroSeen(emptyProgress(), 'fox'), 'fox');
    expect(p.seenIntros).toEqual(['fox']);
  });
});

describe('save', () => {
  it('reads seen farm intros, ignoring bad values and old saves without them', () => {
    const mem = { map: new Map<string, string>(), getItem(k: string) { return this.map.get(k) ?? null; }, setItem(k: string, v: string) { this.map.set(k, v); } };
    mem.map.set(SAVE_KEY, JSON.stringify({ v: 2, progress: { best: {}, seenIntros: [], seenFarms: [2, 1, 'x', 2.5] } }));
    expect(loadSave(mem, 0).progress.seenFarms).toEqual([2]);
    mem.map.set(SAVE_KEY, JSON.stringify({ v: 2, progress: { best: {}, seenIntros: [] } }));
    expect(loadSave(mem, 0).progress.seenFarms).toEqual([]);
  });

  const memory = (): KeyValueStore & { map: Map<string, string> } => {
    const map = new Map<string, string>();
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
  };

  it('round-trips through storage', () => {
    const s = memory();
    const data = { ...defaultSave(0), progress: recordClear(emptyProgress(), 1, 1, 4).progress };
    writeSave(s, data);
    expect(loadSave(s, 0)).toEqual(data);
  });

  it('falls back to defaults on broken data', () => {
    expect(parseSave('{not json', 5)).toEqual(defaultSave(5));
    expect(parseSave('null', 5)).toEqual(defaultSave(5));
    const s = memory();
    s.map.set(SAVE_KEY, JSON.stringify({ v: 2, progress: { best: { 1: 3, 2: 9, x: 1 }, seenIntros: ['fox', 'dragon'] } }));
    const d = loadSave(s, 5);
    expect(d.progress.best).toEqual({ 1: 3 });
    expect(d.progress.seenIntros).toEqual(['fox']);
    expect(d.goldenFeed.count).toBe(10);
  });

  it('keeps progress from saves without bounce records and drops broken ones', () => {
    const old = parseSave(JSON.stringify({ v: 2, progress: { best: { 1: 3 }, seenIntros: [] } }), 5);
    expect(old.progress.best).toEqual({ 1: 3 });
    expect(old.progress.bestBounces).toEqual({});
    const mixed = { 1: 0, 2: 4, 3: -1, 4: 1.5, 5: '2', x: 1 };
    const d = parseSave(JSON.stringify({ v: 2, progress: { best: {}, bestBounces: mixed } }), 5);
    expect(d.progress.bestBounces).toEqual({ 1: 0, 2: 4 });
  });

  it('reads the legacy `drumsticks` save key', () => {
    const d = parseSave(JSON.stringify({ v: 2, drumsticks: { count: 7, timerStart: 3 } }), 5);
    expect(d.goldenFeed).toEqual({ count: 7, timerStart: 3 });
  });

  it('drops stars, progress and goldenFeed from the old (shot-based stars) format but keeps settings', () => {
    const old = {
      v: 1,
      goldenFeed: { count: 0, timerStart: 1 },
      progress: { best: { 1: 3, 2: 2 }, seenIntros: ["fox"], seenFarms: [] },
      settings: { sound: false, music: true, vibration: false },
    };
    const d = parseSave(JSON.stringify(old), 5);
    expect(d).toEqual({ ...defaultSave(5), settings: { sound: false, music: true, vibration: false } });
  });
});

describe('all clear screen counts', () => {
  const p = { ...emptyProgress(), best: { 1: 3, 2: 1, 3: 3, 9: 3 } as const };

  it('counts 3-star stages within the stage count only', () => {
    expect(threeStarCount(emptyProgress(), 3)).toBe(0);
    expect(threeStarCount(p, 3)).toBe(2);
  });

  it('finds the first stage below 3 stars, or null when all are 3 stars', () => {
    expect(firstBelowThreeStars(p, 3)).toBe(2);
    expect(firstBelowThreeStars(p, 1)).toBeNull();
    expect(firstBelowThreeStars(emptyProgress(), 3)).toBe(1);
  });
});
