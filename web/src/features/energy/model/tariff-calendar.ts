import { dayKey } from './rate-periods';

/** 台電的季節、離峰日與時間電價時段，依 114/10/01 起實施的電價表。 */
export type Supply = 'low' | 'high';
export type Season = 'summer' | 'other';
export type Band = 'peak' | 'half' | 'sat' | 'off';

export const bands: readonly Band[] = ['peak', 'half', 'sat', 'off'];
export const bandNames: Record<Band, string> = {
  peak: '尖峰',
  half: '半尖峰',
  sat: '週六半尖峰',
  off: '離峰',
};

export type Schedule = {
  readonly schedule: 'two' | 'three';
  /** 週六日間為半尖峰；簡易型的週六全日離峰 */
  readonly saturdayHalf: boolean;
};

/** 夏月：表燈與低壓 6/1～9/30，高壓與特高壓 5/16～10/15。 */
export function isSummer(date: Date, supply: Supply) {
  const day = (date.getMonth() + 1) * 100 + date.getDate();
  return supply === 'high'
    ? day >= 516 && day <= 1015
    : day >= 601 && day <= 930;
}

export const seasonOf = (date: Date, supply: Supply): Season =>
  isSummer(date, supply) ? 'summer' : 'other';

/** 國曆固定的離峰日（月/日）。 */
const fixedDays = new Set([
  '1/1',
  '2/28',
  '4/4',
  '5/1',
  '9/28',
  '10/10',
  '10/25',
  '12/25',
]);
/** 農曆的離峰日：春節初一到初五、端午與中秋；閏月的月份不是純數字，不會相符。 */
const lunarDays = new Set(['1/1', '1/2', '1/3', '1/4', '1/5', '5/5', '8/15']);
const lunar = new Intl.DateTimeFormat('en-u-ca-chinese', {
  month: 'numeric',
  day: 'numeric',
});

function lunarDay(date: Date, offset = 0) {
  const noon = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + offset,
    12,
  );
  const parts = lunar.formatToParts(noon);
  const of = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${of('month')}/${of('day')}`;
}

/** 清明在 4 月 4 日或 5 日（21 世紀的節氣近似式）。 */
function tombSweepingDay(year: number) {
  const short = year % 100;
  return Math.floor(short * 0.2422 + 4.81) - Math.floor(short / 4);
}

const known = new Map<string, boolean>();

/** 台電公告的離峰日，全日以離峰計價。 */
export function isOffPeakDay(date: Date): boolean {
  const key = dayKey(date);
  let result = known.get(key);
  if (result === undefined) {
    result =
      fixedDays.has(`${date.getMonth() + 1}/${date.getDate()}`) ||
      (date.getMonth() === 3 &&
        date.getDate() === tombSweepingDay(date.getFullYear())) ||
      lunarDays.has(lunarDay(date)) ||
      // 農曆除夕與前一日
      lunarDay(date, 1) === '1/1' ||
      lunarDay(date, 2) === '1/1';
    known.set(key, result);
  }
  return result;
}

export function bandOf(
  date: Date,
  supply: Supply,
  { schedule, saturdayHalf }: Schedule,
): Band {
  const day = date.getDay();
  if (day === 0 || (day === 6 && !saturdayHalf) || isOffPeakDay(date))
    return 'off';
  const hour = date.getHours();
  const summer = isSummer(date, supply);
  const daytime = summer ? hour >= 9 : (hour >= 6 && hour < 11) || hour >= 14;
  if (!daytime) return 'off';
  if (day === 6) return 'sat';
  if (schedule === 'two') return 'peak';
  // 三段式非夏月沒有尖峰時段
  return summer && hour >= 16 && hour < 22 ? 'peak' : 'half';
}
