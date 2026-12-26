import { describe, expect, it } from 'vitest';
import {
  change,
  dayCount,
  fullDays,
  monthSegment,
  segmentProblem,
  shifted,
  shiftMonth,
  summarize,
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

describe('用量整理', () => {
  const at = (day: number, hour: number, kwh: number) => ({
    time: new Date(2026, 6, day, hour).getTime(),
    kwh,
  });

  it('加總每天與各時段，沒有資料的日子不算進平均', () => {
    const result = summarize(segment('2026-07-01', '2026-07-03'), [
      at(1, 8, 10),
      at(1, 9, 20),
      at(3, 8, 30),
      at(4, 8, 99),
    ]);
    expect(result.daily).toEqual([30, null, 30]);
    expect(result).toMatchObject({ total: 60, days: 2, perDay: 30 });
    expect(result.hourly[8]).toBe(20);
    expect(result.hourly[0]).toBeNull();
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
