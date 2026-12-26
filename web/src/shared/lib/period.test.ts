import { describe, expect, it } from 'vitest';
import { dateKey, periodRange, periodText, shiftPeriod } from './period';

const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();

describe('期間計算', () => {
  it('日、月、年的起訖', () => {
    expect(periodRange('day', '2026-12-26')).toEqual({
      from: at(2026, 12, 26),
      to: at(2026, 12, 27),
    });
    expect(periodRange('month', '2026-11-15')).toEqual({
      from: at(2026, 11, 1),
      to: at(2026, 12, 1),
    });
    expect(periodRange('year', '2026-11-15')).toEqual({
      from: at(2026, 1, 1),
      to: at(2027, 1, 1),
    });
  });

  it('前後切換；月底切換不跳過月份', () => {
    expect(shiftPeriod('day', '2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftPeriod('month', '2026-01-31', 1)).toBe('2026-02-28');
    expect(shiftPeriod('month', '2026-01-15', -1)).toBe('2025-12-15');
    expect(shiftPeriod('year', '2024-02-29', 1)).toBe('2025-02-28');
  });

  it('期間名稱與日期文字', () => {
    expect(periodText('day', '2026-12-06')).toBe('2026 年 12 月 6 日');
    expect(periodText('month', '2026-12-06')).toBe('2026 年 12 月');
    expect(periodText('year', '2026-12-06')).toBe('2026 年');
    expect(dateKey(new Date(2026, 0, 5, 23))).toBe('2026-01-05');
  });
});
