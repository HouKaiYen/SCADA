/** 日期以 YYYY-MM-DD、月份以 YYYY-MM、時間以 HH:mm 傳遞，與伺服器及原生欄位相同。 */
const two = (value: number) => String(value).padStart(2, '0');

export const toDay = (date: Date) =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

export const toDate = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year!, month! - 1, date ?? 1);
};

/** 可輸入 2026/12/25、2026-12-25、2026.12.25 或 20261225。 */
export function parseDay(text: string) {
  const match =
    /^\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\s*$/.exec(text) ??
    /^\s*(\d{4})(\d{2})(\d{2})\s*$/.exec(text);
  if (!match) return undefined;
  const day = `${match[1]}-${match[2]!.padStart(2, '0')}-${match[3]!.padStart(2, '0')}`;
  // 2/30 之類不存在的日期會進位，不相符即不接受
  return toDay(toDate(day)) === day ? day : undefined;
}

export function parseMonth(text: string) {
  const match = /^\s*(\d{4})[-/.]?(\d{1,2})\s*$/.exec(text);
  const month = Number(match?.[2]);
  return match && month >= 1 && month <= 12
    ? `${match[1]}-${two(month)}`
    : undefined;
}

/** 可輸入 8:05、08:05 或 0805。 */
export function parseTime(text: string) {
  const match = /^\s*(\d{1,2}):?(\d{2})\s*$/.exec(text);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59)
    return undefined;
  return `${two(Number(match[1]))}:${match[2]}`;
}

export const slashed = (value: string) => value.replaceAll('-', '/');

export const within = (value: string, min?: string, max?: string) =>
  (!min || value >= min) && (!max || value <= max);
