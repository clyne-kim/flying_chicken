import { describe, expect, it } from 'vitest';
import { hasNewStages } from '../src/stageUpdate';

describe('new stage notice (docs/plans/stage-loader.md)', () => {
  const active = { rev: 10, count: 59 };

  it('notifies when a newer rev has more stages', () => {
    expect(hasNewStages(active, { rev: 11, count: 60 })).toBe(true);
  });

  it('stays quiet for fixes: newer rev, same stage count', () => {
    expect(hasNewStages(active, { rev: 11, count: 59 })).toBe(false);
  });

  it('stays quiet when the cache is already the one in use (every launch after applying)', () => {
    expect(hasNewStages({ rev: 11, count: 60 }, { rev: 11, count: 60 })).toBe(false);
  });

  it('stays quiet for an older or equal rev even with more stages', () => {
    expect(hasNewStages(active, { rev: 10, count: 60 })).toBe(false);
    expect(hasNewStages(active, { rev: 9, count: 61 })).toBe(false);
  });
});
