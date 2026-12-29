// 排程定義版本 2 的測試資料（不是情境）。時間以案場時區 Asia/Taipei 表示，精度到分。
const taipei = 8 * 3600 * 1000;

export function siteTime(date) {
  const local = new Date(date.getTime() + taipei).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16), day: new Date(local.slice(0, 10) + 'T00:00:00Z').getUTCDay() };
}

/** 距今至少 lead 毫秒之後的第一個整分。 */
export const nextMinute = (lead = 5000) => new Date(Math.ceil((Date.now() + lead) / 60000) * 60000);

export const entry = (time, ...actions) => ({ time, actions });
