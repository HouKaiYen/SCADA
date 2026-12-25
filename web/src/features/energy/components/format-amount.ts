/** 用量與需量最多顯示一位小數。 */
export const format = (value: number) =>
  value.toLocaleString('en-US', { maximumFractionDigits: 1 });
