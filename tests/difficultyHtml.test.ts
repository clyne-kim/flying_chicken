import { describe, expect, it } from 'vitest';
import { difficultyReport, remainingTasks, type StageRow } from '../src/stages/difficulty';
import { renderHtml } from '../src/stages/difficultyHtml';
import { STAGE_NOTES } from '../src/stages/stageNotes';

const row = (id: number, patch: Partial<StageRow> = {}): StageRow => ({
  id,
  gimmicks: '기본 벽',
  bounceLimit: 4,
  minBounces: 2,
  star3Deg: 2,
  clearDeg: 40,
  level: 'ok',
  reasons: [],
  ...patch,
});

describe('mobile difficulty page', () => {
  const report = difficultyReport([row(1), row(31, { level: 'floor', reasons: ['<script>x</script> **굵게** `코드`'] })]);
  const html = renderHtml(report, STAGE_NOTES, new Set([31]), '오늘');

  it('makes a card per stage with filter flags', () => {
    expect(html.match(/<article /g)).toHaveLength(2);
    expect(html).toContain('data-flags="ok farm1"');
    expect(html).toContain('data-flags="floor farm2 check fence"');
  });

  it('escapes handwritten text and keeps bold and code', () => {
    expect(html).not.toContain('<script>x');
    expect(html).toContain('<b>굵게</b> <code>코드</code>');
  });

  it('shows the same remaining tasks as the markdown report', () => {
    const tasks = remainingTasks(report, STAGE_NOTES, new Set([31]));
    expect(tasks.length).toBeGreaterThanOrEqual(3);
    expect(html).toContain('<b>울타리 재배치</b>');
  });
});
