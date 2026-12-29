/** 趨勢曲線與報表的期間：日、月、年；日期一律是 YYYY-MM-DD。 */
export type Period = 'day' | 'month' | 'year';

export type TimeRange = { readonly from: number; readonly to: number };

const parts = (date: string) => date.split('-').map(Number);

export const dateKey = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');

export function periodRange(period: Period, date: string): TimeRange {
  const [year, month, day] = parts(date);
  const start = (y: number, m: number, d: number) =>
    new Date(y, m, d).getTime();
  if (period === 'year')
    return { from: start(year, 0, 1), to: start(year + 1, 0, 1) };
  if (period === 'month')
    return { from: start(year, month - 1, 1), to: start(year, month, 1) };
  return {
    from: start(year, month - 1, day),
    to: start(year, month - 1, day + 1),
  };
}

/** 前一期或後一期；目標月份天數較少時停在月底。 */
export function shiftPeriod(period: Period, date: string, step: number) {
  const [year, month, day] = parts(date);
  if (period === 'day') return dateKey(new Date(year, month - 1, day + step));
  const targetYear = period === 'year' ? year + step : year;
  const targetMonth = period === 'month' ? month - 1 + step : month - 1;
  const last = new Date(targetYear, targetMonth + 1, 0).getDate();
  return dateKey(new Date(targetYear, targetMonth, Math.min(day, last)));
}

export function periodText(period: Period, date: string) {
  const [year, month, day] = parts(date);
  if (period === 'year') return `${year} 年`;
  if (period === 'month') return `${year} 年 ${month} 月`;
  return `${year} 年 ${month} 月 ${day} 日`;
}
