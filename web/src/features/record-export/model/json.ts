import type { ExportSheet } from './table';
import { localIso } from './time';

const records = ({ headers, rows }: ExportSheet) =>
  rows.map((row) =>
    Object.fromEntries(
      headers.map((header, index) => {
        const value = row[index];
        return [
          header,
          value instanceof Date ? localIso(value) : (value ?? null),
        ];
      }),
    ),
  );

/** 一張工作表為陣列；多張以工作表名稱分組。 */
export function toJson(sheets: readonly ExportSheet[]) {
  const [first] = sheets;
  return JSON.stringify(
    sheets.length === 1
      ? records(first!)
      : Object.fromEntries(sheets.map((sheet) => [sheet.name, records(sheet)])),
    null,
    2,
  );
}
