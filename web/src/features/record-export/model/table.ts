/** 匯出儲存格的值；數字與時間保留原型別，時間依瀏覽器時區（與畫面相同）呈現。 */
export type ExportValue = string | number | boolean | Date | null | undefined;

export type ExportColumn<T> = {
  /** 欄名，與畫面相同；數值欄在名稱中標示單位，例如「平均（°C）」 */
  readonly name: string;
  readonly value: (item: T) => ExportValue;
};

/** 一張工作表；CSV 為一段，JSON 為一組。 */
export type ExportSheet = {
  readonly name: string;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly ExportValue[])[];
};

/** 去掉計算產生的長尾小數。 */
const rounded = (value: ExportValue) =>
  typeof value === 'number' ? Number(value.toFixed(6)) : value;

export function exportSheet<T>(
  name: string,
  columns: readonly ExportColumn<T>[],
  items: readonly T[],
): ExportSheet {
  const headers = columns.map((column) => column.name);
  // JSON 以欄名為鍵，重複的欄名會互相蓋掉
  if (new Set(headers).size !== headers.length)
    throw new Error('匯出欄名重複：' + headers.join('、'));
  return {
    name,
    headers,
    rows: items.map((item) =>
      columns.map((column) => rounded(column.value(item))),
    ),
  };
}

export const rowCount = (sheets: readonly ExportSheet[]) =>
  sheets.reduce((total, sheet) => total + sheet.rows.length, 0);

/** 畫面上的時間欄：沒有時間時留空。 */
export const timeValue = (iso: string | null | undefined) =>
  iso ? new Date(iso) : null;
