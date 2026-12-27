/** 名稱空白時的顯示文字。 */
export const nameOrUnnamed = (name: string | undefined) => name || '（未命名）';

/** 清單用的時間：月、日與時分（24 小時制）。 */
export const shortDateTime = (time: string | number) =>
  new Date(time).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
