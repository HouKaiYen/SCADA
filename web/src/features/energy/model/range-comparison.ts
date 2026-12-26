import type { HourUse } from './tariffs';

/** 一段要比較的日期；起訖日都包含，格式 YYYY-MM-DD。 */
export type Segment = {
  readonly id: number;
  readonly from: string;
  readonly to: string;
};
export type Shift = 'before' | 'lastMonth' | 'lastYear';
export const shiftNames: Record<Shift, string> = {
  before: '前一段',
  lastMonth: '上個月同期',
  lastYear: '去年同期',
};
export const maxSegments = 4;
export const maxDays = 366;

const pad = (value: number) => String(value).padStart(2, '0');
export const dayText = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const dayStart = (text: string) => {
  const [year, month, day] = text.split('-').map(Number);
  return new Date(year!, month! - 1, day ?? 1);
};
const addDays = (text: string, days: number) => {
  const date = dayStart(text);
  date.setDate(date.getDate() + days);
  return dayText(date);
};
/** 往前幾個月；當月沒有那一天時取月底。 */
const addMonths = (text: string, months: number) => {
  const date = dayStart(text);
  const last = new Date(date.getFullYear(), date.getMonth() + months + 1, 0);
  return dayText(
    new Date(
      last.getFullYear(),
      last.getMonth(),
      Math.min(date.getDate(), last.getDate()),
    ),
  );
};

export const dayCount = ({ from, to }: Pick<Segment, 'from' | 'to'>) =>
  Math.round((dayStart(to).getTime() - dayStart(from).getTime()) / 86_400_000) +
  1;

export function shifted({ from, to }: Segment, shift: Shift) {
  if (shift === 'before') {
    const days = dayCount({ from, to });
    return { from: addDays(from, -days), to: addDays(to, -days) };
  }
  const months = shift === 'lastMonth' ? -1 : -12;
  return { from: addMonths(from, months), to: addMonths(to, months) };
}

export function segmentProblem(segment: Segment, today: string) {
  if (!segment.from || !segment.to) return '請選擇起訖日期。';
  if (segment.from > segment.to) return '開始日期不可晚於結束日期。';
  if (segment.to > today) return '結束日期不可晚於今天。';
  if (dayCount(segment) > maxDays) return `一段最多 ${maxDays} 天。`;
  return undefined;
}

export type SegmentUsage = {
  readonly total: number;
  /** 有資料的天數；天數不同的區間以每天平均比較 */
  readonly days: number;
  readonly perDay: number;
  readonly daily: readonly (number | null)[];
  /** 一天 24 個小時各自的平均用量 */
  readonly hourly: readonly (number | null)[];
};

export function summarize(
  segment: Segment,
  uses: readonly HourUse[],
): SegmentUsage {
  const start = dayStart(segment.from);
  const daily: (number | null)[] = Array.from(
    { length: dayCount(segment) },
    () => null,
  );
  const hours = Array.from({ length: 24 }, () => ({ sum: 0, count: 0 }));
  for (const { time, kwh } of uses) {
    const at = new Date(time);
    const index = dayCount({ from: segment.from, to: dayText(at) }) - 1;
    if (at < start || index >= daily.length) continue;
    daily[index] = (daily[index] ?? 0) + kwh;
    const hour = hours[at.getHours()]!;
    hour.sum += kwh;
    hour.count += 1;
  }
  const known = daily.filter((value) => value !== null);
  const total = known.reduce((sum, value) => sum + value, 0);
  return {
    total,
    days: known.length,
    perDay: known.length ? total / known.length : 0,
    daily,
    hourly: hours.map(({ sum, count }) => (count ? sum / count : null)),
  };
}

/** 與基準相差的百分比；基準為 0 時無法比較。 */
export const change = (value: number, base: number) =>
  base > 0 ? ((value - base) / base) * 100 : undefined;

/** 月份 YYYY-MM 往前移動。 */
export const shiftMonth = (month: string, months: number) =>
  addMonths(`${month}-01`, months).slice(0, 7);

/** 本月已過完的天數：今天還沒過完不算，1 日時才算當天。 */
export const fullDays = (today: string) =>
  Math.max(Number(today.slice(8)) - 1, 1);

/** 月份的起訖；days 限制只算前幾天，本月還沒過完時兩邊取相同天數。 */
export function monthSegment(month: string, days?: number) {
  const first = dayStart(`${month}-01`);
  const length = new Date(
    first.getFullYear(),
    first.getMonth() + 1,
    0,
  ).getDate();
  return {
    from: `${month}-01`,
    to: `${month}-${pad(Math.min(days ?? length, length))}`,
  };
}
