import { describe, expect, it } from 'vitest';
import {
  change,
  dayCount,
  fullDays,
  monthSegment,
  perDay,
  presets,
  segmentProblem,
  shifted,
  shiftMonth,
  usageChange,
} from './range-comparison';

const segment = (from: string, to: string) => ({ id: 1, from, to });

describe('區間', () => {
  it('前一段接在前面且天數相同', () => {
    expect(shifted(segment('2026-08-01', '2026-08-15'), 'before')).toEqual({
      from: '2026-07-17',
      to: '2026-07-31',
    });
  });

  it('上個月與去年沒有那一天時取月底', () => {
    expect(shifted(segment('2026-03-01', '2026-03-31'), 'lastMonth')).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(shifted(segment('2024-02-29', '2024-02-29'), 'lastYear')).toEqual({
      from: '2023-02-28',
      to: '2023-02-28',
    });
  });

  it('日期顛倒、未來或太長時說明原因', () => {
    const today = '2026-12-26';
    expect(segmentProblem(segment('2026-12-02', '2026-12-01'), today)).toMatch(
      '不可晚於結束',
    );
    expect(segmentProblem(segment('2026-12-01', '2026-12-27'), today)).toMatch(
      '不可晚於今天',
    );
    expect(segmentProblem(segment('2025-01-01', '2026-12-01'), today)).toMatch(
      '最多 366 天',
    );
    expect(
      segmentProblem(segment('2026-12-01', '2026-12-26'), today),
    ).toBeUndefined();
  });
});

describe('常用組合', () => {
  const pick = (today: string, key: string) =>
    presets(today)
      .find((item) => item.key === key)!
      .segments.map(({ from, to }) => [from, to]);

  it('還沒過完的今天不計入，對照區間取相同日期', () => {
    const today = '2026-12-26';
    expect(pick(today, 'lastMonth')).toEqual([
      ['2026-12-01', '2026-12-25'],
      ['2026-11-01', '2026-11-25'],
    ]);
    expect(pick(today, 'lastYearMonth')).toEqual([
      ['2026-12-01', '2026-12-25'],
      ['2025-12-01', '2025-12-25'],
    ]);
    expect(pick(today, 'week')).toEqual([
      ['2026-12-19', '2026-12-25'],
      ['2026-12-12', '2026-12-18'],
    ]);
    expect(pick(today, 'year')).toEqual([
      ['2026-01-01', '2026-12-25'],
      ['2025-01-01', '2025-12-25'],
    ]);
  });

  it('上個月以整月比較，閏年二月取到月底', () => {
    expect(pick('2025-03-10', 'previousMonth')).toEqual([
      ['2025-02-01', '2025-02-28'],
      ['2024-02-01', '2024-02-29'],
    ]);
  });

  it('1 月 1 日時以當天比較', () => {
    expect(pick('2026-01-01', 'year')).toEqual([
      ['2026-01-01', '2026-01-01'],
      ['2025-01-01', '2025-01-01'],
    ]);
  });
});

describe('增減', () => {
  it('天數不同時以每天平均比較，沒有資料的日子不算', () => {
    const usage = (days: (number | null)[]) => ({
      total: days.reduce<number>((sum, value) => sum + (value ?? 0), 0),
      days,
    });
    expect(perDay(usage([30, null, 30]))).toBe(30);
    expect(usageChange(usage([30, 30]), usage([20, 20, 20]))).toBeCloseTo(50);
    expect(perDay({ total: null, days: [null] })).toBeUndefined();
    expect(
      usageChange(usage([30]), { total: null, days: [null] }),
    ).toBeUndefined();
  });

  it('基準為 0 時不顯示百分比', () => {
    expect(change(120, 100)).toBeCloseTo(20);
    expect(change(120, 0)).toBeUndefined();
  });
});

it('本月還沒過完時，對照月份只取相同天數', () => {
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  expect(fullDays('2026-12-26')).toBe(25);
  expect(fullDays('2026-12-01')).toBe(1);
  expect(monthSegment('2026-11', 26)).toEqual({
    from: '2026-11-01',
    to: '2026-11-26',
  });
  expect(monthSegment('2026-02', 30).to).toBe('2026-02-28');
  expect(dayCount(monthSegment('2026-12'))).toBe(31);
});
