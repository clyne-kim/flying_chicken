import { describe, expect, it } from 'vitest';
import {
  DRUMSTICK,
  canWatchAd,
  consume,
  formatCountdown,
  grant,
  initialDrumsticks,
  msToNext,
  rewardAd,
  settle,
} from '../src/meta/drumsticks';
import {
  currentStageId,
  emptyProgress,
  isUnlocked,
  markIntroSeen,
  recordClear,
  starsForBounces,
  starThresholds,
  totalStars,
} from '../src/meta/progress';
import { SAVE_KEY, defaultSave, loadSave, parseSave, writeSave, type KeyValueStore } from '../src/meta/save';

const MIN = 60_000;
const I = DRUMSTICK.intervalMs;

describe('drumsticks (GDD 6.1)', () => {
  it('starts with 3', () => {
    expect(initialDrumsticks(0).count).toBe(3);
  });

  it('recharges 1 every 5 minutes up to 5', () => {
    const s = initialDrumsticks(0);
    expect(settle(s, 5 * MIN - 1).count).toBe(3);
    expect(settle(s, 5 * MIN).count).toBe(4);
    expect(settle(s, 10 * MIN).count).toBe(5);
    expect(settle(s, 60 * MIN).count).toBe(5);
  });

  it('keeps the partial interval when recharging', () => {
    const s = settle(initialDrumsticks(0), 7 * MIN);
    expect(s.count).toBe(4);
    expect(msToNext(s, 7 * MIN)).toBe(3 * MIN);
  });

  it('stops the timer at the cap and restarts it on the first launch', () => {
    const full = settle(initialDrumsticks(0), 30 * MIN);
    expect(msToNext(full, 30 * MIN)).toBeNull();
    const after = consume(full, 40 * MIN)!;
    expect(after.count).toBe(4);
    expect(msToNext(after, 40 * MIN)).toBe(I);
  });

  it('cannot launch at 0', () => {
    let s = initialDrumsticks(0);
    for (let i = 0; i < 3; i++) s = consume(s, 0)!;
    expect(s.count).toBe(0);
    expect(consume(s, 0)).toBeNull();
  });

  it('clear reward can go over the cap', () => {
    const full = settle(initialDrumsticks(0), 30 * MIN);
    expect(grant(full, 1, 30 * MIN).count).toBe(6);
    // 상한 이상이면 충전하지 않는다
    expect(settle(grant(full, 1, 30 * MIN), 90 * MIN).count).toBe(6);
  });

  it('ad is only available at 0 and gives 3', () => {
    let s = initialDrumsticks(0);
    expect(canWatchAd(s, 0)).toBe(false);
    expect(rewardAd(s, 0)).toBeNull();
    for (let i = 0; i < 3; i++) s = consume(s, 0)!;
    expect(rewardAd(s, 1000)!.count).toBe(3);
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
    p = recordClear(p, 1, 1).progress;
    expect(isUnlocked(p, 2)).toBe(true);
    expect(currentStageId(p, 30)).toBe(2);
  });

  it('keeps the best stars and reports first clear / improvement', () => {
    let r = recordClear(emptyProgress(), 5, 2);
    expect(r).toMatchObject({ stars: 2, firstClear: true, improved: false });
    r = recordClear(r.progress, 5, 1);
    expect(r).toMatchObject({ stars: 1, firstClear: false, improved: false });
    expect(r.progress.best[5]).toBe(2);
    r = recordClear(r.progress, 5, 3);
    expect(r).toMatchObject({ stars: 3, improved: true });
    expect(totalStars(r.progress)).toBe(3);
  });

  it('when everything is cleared the current stage is the last one', () => {
    let p = emptyProgress();
    for (let id = 1; id <= 3; id++) p = recordClear(p, id, 3).progress;
    expect(currentStageId(p, 3)).toBe(3);
  });

  it('remembers seen gimmick intros once', () => {
    const p = markIntroSeen(markIntroSeen(emptyProgress(), 'fox'), 'fox');
    expect(p.seenIntros).toEqual(['fox']);
  });
});

describe('save', () => {
  const memory = (): KeyValueStore & { map: Map<string, string> } => {
    const map = new Map<string, string>();
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
  };

  it('round-trips through storage', () => {
    const s = memory();
    const data = { ...defaultSave(0), progress: recordClear(emptyProgress(), 1, 1).progress };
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
    expect(d.drumsticks.count).toBe(3);
  });

  it('drops stars, progress and drumsticks from the old (shot-based stars) format but keeps settings', () => {
    const old = {
      v: 1,
      drumsticks: { count: 0, timerStart: 1 },
      progress: { best: { 1: 3, 2: 2 }, seenIntros: ['fox'] },
      settings: { sound: false, music: true, vibration: false },
    };
    const d = parseSave(JSON.stringify(old), 5);
    expect(d).toEqual({ ...defaultSave(5), settings: { sound: false, music: true, vibration: false } });
  });
});
