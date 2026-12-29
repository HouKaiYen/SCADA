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

/** 一個表在某一段的用量；沒有資料的日子為 null。 */
export type SegmentUsage = {
  readonly total: number | null;
  readonly days: readonly (number | null)[];
};

/** 一個表在一段日期的用量；partial 表示開始後才有讀值，資料不完整。 */
export type PeriodUsage = SegmentUsage & {
  readonly id: string;
  readonly partial: boolean;
  /** 一天 24 個時段各自的平均用量 */
  readonly hours: readonly (number | null)[];
};

const slash = (text: string) => text.replaceAll('-', '/');
export const segmentText = ({ from, to }: Pick<Segment, 'from' | 'to'>) =>
  `${slash(from)}～${slash(to)}`;

/** 可以比較的一段日期與各表用量；index 為第幾段，決定顏色。 */
export type LoadedSegment = {
  readonly segment: Segment;
  readonly index: number;
  readonly usages: ReadonlyMap<string, PeriodUsage>;
};

/** 有資料的日子平均每天的用量；整段沒有資料時無法計算。 */
export function perDay({ total, days }: SegmentUsage) {
  const known = days.filter((value) => value !== null).length;
  return total === null || !known ? undefined : total / known;
}

/** 主要區間比對照區間增減的百分比，以平均每天計算，天數不同也能比。 */
export function usageChange(main: SegmentUsage, other: SegmentUsage) {
  const value = perDay(main);
  const base = perDay(other);
  return value === undefined || base === undefined
    ? undefined
    : change(value, base);
}

/** 與基準相差的百分比；基準為 0 時無法比較。 */
export const change = (value: number, base: number) =>
  base > 0 ? ((value - base) / base) * 100 : undefined;

/** 月份 YYYY-MM 往前移動。 */
export const currentMonth = () => dayText(new Date()).slice(0, 7);
export const monthName = (month: string) =>
  `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`;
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

/** 常用的同期組合；還沒過完的今天不計入，1 日時才以當天比較。 */
export function presets(today: string) {
  const month = today.slice(0, 7);
  const last = shiftMonth(month, -1);
  const yesterday = addDays(today, -1);
  const thisMonth = monthSegment(month, fullDays(today));
  const newYear = `${today.slice(0, 4)}-01-01`;
  const pair = (
    key: string,
    label: string,
    main: Omit<Segment, 'id'>,
    other: Omit<Segment, 'id'>,
  ) => ({
    key,
    label,
    segments: [
      { id: 1, ...main },
      { id: 2, ...other },
    ] as readonly Segment[],
  });
  const before = (main: Omit<Segment, 'id'>, shift: Shift) =>
    [main, shifted({ id: 1, ...main }, shift)] as const;
  return [
    pair('lastMonth', '本月跟上個月', ...before(thisMonth, 'lastMonth')),
    pair('lastYearMonth', '本月跟去年同月', ...before(thisMonth, 'lastYear')),
    pair(
      'previousMonth',
      '上個月跟去年同月',
      monthSegment(last),
      monthSegment(shiftMonth(last, -12)),
    ),
    pair(
      'week',
      '近 7 天跟前 7 天',
      ...before({ from: addDays(yesterday, -6), to: yesterday }, 'before'),
    ),
    pair(
      'year',
      '今年跟去年同期',
      ...before(
        { from: newYear, to: yesterday < newYear ? today : yesterday },
        'lastYear',
      ),
    ),
  ];
}
