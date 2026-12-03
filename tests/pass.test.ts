import { describe, expect, it } from 'vitest';
import { PATH_ITEM, emptyRefillLog, recordRefill, refillsLeft } from '../src/meta/pathItem';
import { SAVE_VERSION, defaultSave, parseSave, resetSave } from '../src/meta/save';
import { purchaseKey } from '../src/purchaseKeys';

// 날짜는 기기 로컬 기준이므로 로컬 생성자로 만든다 (시간대와 무관하게 통과)
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();

describe('path view daily refills (GDD 4.3.1)', () => {
  it('allows 3 a day and resets at local midnight', () => {
    let log = emptyRefillLog();
    for (let i = 0; i < PATH_ITEM.dailyRefills; i++) {
      expect(refillsLeft(log, at(3, 10))).toBe(3 - i);
      log = recordRefill(log, at(3, 10));
    }
    expect(refillsLeft(log, at(3, 23, 59))).toBe(0);
    expect(refillsLeft(log, at(4, 0))).toBe(3);
    expect(recordRefill(log, at(4, 0)).used).toBe(1);
  });
});

describe('ad-free pass save data (GDD 9.7)', () => {
  it('older saves without the new fields keep progress and start without the pass', () => {
    const old = { v: SAVE_VERSION, goldenFeed: { count: 4, timerStart: 1 }, progress: { best: { 1: 3 } } };
    const d = parseSave(JSON.stringify(old), 5);
    expect(d.adFree).toBe(false);
    expect(d.pathRefills).toEqual(emptyRefillLog());
    expect(d.progress.best).toEqual({ 1: 3 });
  });

  it('round-trips the pass and refill log', () => {
    const saved = { ...defaultSave(5), adFree: true, pathRefills: { day: '2026-12-3', used: 2 } };
    expect(parseSave(JSON.stringify(saved), 5)).toEqual(saved);
  });

  it('survives progress reset and a save version change', () => {
    const saved = { ...defaultSave(5), adFree: true, pathRefills: { day: '2026-12-3', used: 3 } };
    const reset = resetSave(saved, 9);
    expect(reset.adFree).toBe(true);
    expect(reset.pathRefills).toEqual(saved.pathRefills);
    expect(parseSave(JSON.stringify({ ...saved, v: SAVE_VERSION - 1 }), 9).adFree).toBe(true);
  });
});

describe('purchase keys', () => {
  it('is null until a key is configured, so the purchase UI stays hidden', () => {
    expect(purchaseKey('ios', {})).toBeNull();
    expect(purchaseKey('android', { VITE_REVENUECAT_ANDROID: '' })).toBeNull();
    expect(purchaseKey('ios', { VITE_REVENUECAT_IOS: 'appl_x' })).toBe('appl_x');
  });
});
