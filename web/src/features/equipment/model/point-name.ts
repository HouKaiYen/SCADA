/** 點位名稱必填，且不超過 160 字（與伺服器規則一致）。 */
export const pointNameProblem = (name: string) => {
  const text = name.trim();
  if (text.length === 0) return '請輸入點位名稱';
  return text.length > 160 ? '點位名稱不可超過 160 字' : undefined;
};
