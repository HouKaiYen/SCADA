import { describe, expect, it } from 'vitest';
import { comparedDays, costGap, monthCost } from './month-cost';

const hour = (at: Date, usage: number | null) => ({
  at: at.toISOString(),
  usage,
  maxKw: null,
});
const later = new Date(2026, 5, 1).getTime();

describe('comparedDays', () => {
  it('任一邊是本月時只算已過完的天數，否則算整月', () => {
    expect(comparedDays('2026-03', '2026-02', '2026-03-11')).toBe(10);
    expect(comparedDays('2026-02', '2026-03', '2026-03-11')).toBe(10);
    expect(comparedDays('2026-02', '2026-01', '2026-03-11')).toBeUndefined();
  });
});

describe('monthCost', () => {
  it('只計算相同天數內的用量，並算出平均每度金額', () => {
    const cost = monthCost(
      '2026-02',
      1,
      [hour(new Date(2026, 1, 1, 10), 4), hour(new Date(2026, 1, 2, 10), 6)],
      later,
      () => 10,
    );
    expect(cost).toEqual({ amount: 4, total: 10, average: 2.5 });
  });

  it('沒有保存用量時無法計算', () => {
    const hours = [hour(new Date(2026, 1, 1, 10), null)];
    expect(monthCost('2026-02', undefined, hours, later, () => 0)).toBe(
      undefined,
    );
  });
});

describe('costGap', () => {
  it('不到最小顯示單位的差距視為 0', () => {
    expect(costGap(1, 1.004)).toBe(0);
    expect(costGap(3, 1)).toBe(2);
  });
});
