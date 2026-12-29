/** 存檔時間的顯示文字。 */
export const savedTime = (value: string) =>
  new Date(value).toLocaleString('zh-TW', { hour12: false });
