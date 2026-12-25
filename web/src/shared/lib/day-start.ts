/** 本地日期當天 00:00 起算第 days 天的 ISO 時間。 */
export function dayStart(date: string, days = 0) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day + days).toISOString();
}
