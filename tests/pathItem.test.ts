import { describe, expect, it } from 'vitest';
import {
  PATH_ITEM,
  initialPathItems,
  msToNextPathItem,
  pathItemUseful,
  previewWithItem,
  refillPathItem,
  settlePathItems,
  shouldSuggestPathItem,
  usePathItem,
} from '../src/meta/pathItem';
import { defaultSave, parseSave } from '../src/meta/save';

const HOUR = 60 * 60_000;

describe('path view item (GDD 4.3.1)', () => {
  it('starts full (3) with the timer stopped', () => {
    const s = initialPathItems(0);
    expect(s.count).toBe(3);
    expect(msToNextPathItem(s, 10 * HOUR)).toBeNull();
  });

  it('recharges 1 per hour up to 3, timer starts on the first use', () => {
    let s = usePathItem(initialPathItems(0), 5 * HOUR)!;
    expect(s.count).toBe(2);
    expect(msToNextPathItem(s, 5 * HOUR)).toBe(HOUR);
    s = usePathItem(s, 5 * HOUR)!;
    s = usePathItem(s, 5 * HOUR)!;
    expect(s.count).toBe(0);
    expect(usePathItem(s, 5 * HOUR)).toBeNull();
    expect(settlePathItems(s, 6 * HOUR - 1).count).toBe(0);
    expect(settlePathItems(s, 6 * HOUR).count).toBe(1);
    expect(settlePathItems(s, 20 * HOUR).count).toBe(3);
  });

  it('instant refill gives 1 only at 0', () => {
    expect(refillPathItem(initialPathItems(0), 0)).toBeNull();
    const empty = { count: 0, timerStart: 0 };
    const after = refillPathItem(empty, 10 * 60_000)!;
    expect(after.count).toBe(1);
    // 충전 중이던 시간은 그대로 이어진다
    expect(msToNextPathItem(after, 10 * 60_000)).toBe(50 * 60_000);
  });

  it('shows the button only where the base preview is shorter than 3, and reveals the whole path', () => {
    expect(pathItemUseful(3)).toBe(false);
    expect(pathItemUseful(2)).toBe(true);
    expect(pathItemUseful(1)).toBe(true);
    expect(previewWithItem(1, true)).toBe(Number.POSITIVE_INFINITY);
    expect(previewWithItem(2, true)).toBe(Number.POSITIVE_INFINITY);
    expect(previewWithItem(1, false)).toBe(1);
    expect(PATH_ITEM.hideFromPreview).toBe(3);
  });

  it('suggests after 5 consecutive fails', () => {
    expect(shouldSuggestPathItem(4)).toBe(false);
    expect(shouldSuggestPathItem(5)).toBe(true);
  });

  it('save: missing or broken path items fall back to full, valid ones are kept', () => {
    const noItems = { v: 2, drumsticks: { count: 4, timerStart: 1 } };
    expect(parseSave(JSON.stringify(noItems), 5).pathItems).toEqual(defaultSave(5).pathItems);
    expect(parseSave(JSON.stringify({ ...noItems, pathItems: { count: -1, timerStart: 0 } }), 5).pathItems.count).toBe(3);
    const d = parseSave(JSON.stringify({ ...noItems, pathItems: { count: 1, timerStart: 99 } }), 5);
    expect(d.pathItems).toEqual({ count: 1, timerStart: 99 });
    expect(d.goldenFeed.count).toBe(4);
  });
});
