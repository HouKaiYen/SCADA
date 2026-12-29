import { dayStart, fullDays, monthSegment } from './range-comparison';
import { usesOf, type HourUse } from './tariffs';

export type MonthCostValue = Readonly<{
  amount: number;
  total: number;
  /** 平均每度金額；沒有用量時為 0 */
  average: number;
}>;

/** 其中一個月還沒過完時，兩邊只算相同的天數；都過完時算整月。 */
export const comparedDays = (month: string, other: string, today: string) =>
  [month, other].includes(today.slice(0, 7)) ? fullDays(today) : undefined;

/** 單一月份的用量與費用；整段沒有保存用量時無法計算。 */
export function monthCost(
  month: string,
  days: number | undefined,
  hours: Parameters<typeof usesOf>[0],
  now: number,
  charge: (uses: HourUse[], until: number) => number,
): MonthCostValue | undefined {
  const end = dayStart(monthSegment(month, days).to).getTime() + 86_400_000;
  const counted = hours.filter(({ at }) => Date.parse(at) < end);
  if (counted.every((hour) => hour.usage === null)) return undefined;
  const uses = usesOf(counted);
  const total = charge(uses, Math.min(end - 1000, now));
  const amount = uses.reduce((sum, { kwh }) => sum + kwh, 0);
  return { amount, total, average: amount ? total / amount : 0 };
}

/** 兩個數值的差；不到最小顯示單位的差距視為 0，避免出現 -0.00。 */
export function costGap(value: number, base: number) {
  const gap = value - base;
  return Math.abs(gap) < 0.005 ? 0 : gap;
}
