import type { ExportSheet, ExportValue } from './table';
import { wallClock } from './time';

const dateFormat = 'yyyy-mm-dd hh:mm:ss';

function cell(value: ExportValue) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date)
    return { type: Date, value: wallClock(value), format: dateFormat };
  if (typeof value === 'number')
    return Number.isFinite(value) ? { type: Number, value } : null;
  if (typeof value === 'boolean') return { type: Boolean, value };
  // 一律標為文字，以 = 開頭的內容不會成為公式
  return { type: String, value };
}

/** 欄寬依內容估算；中文字約佔兩格。 */
const width = (value: ExportValue) =>
  value instanceof Date
    ? dateFormat.length
    : [...String(value ?? '')].reduce(
        (sum, char) => sum + (char.charCodeAt(0) > 0xff ? 2 : 1),
        0,
      );

const columns = ({ headers, rows }: ExportSheet) =>
  headers.map((header, index) => ({
    width: Math.min(
      60,
      2 +
        rows
          .slice(0, 200)
          .reduce(
            (widest, row) => Math.max(widest, width(row[index])),
            width(header),
          ),
    ),
  }));

/** Excel 的工作表名稱最多 31 字、不可含 []:*?/\ 且不可重複。 */
function sheetNames(sheets: readonly ExportSheet[]) {
  const used = new Set<string>();
  return sheets.map(({ name }) => {
    const base = name.replace(/[[\]:*?/\\]/g, '_').slice(0, 31) || '工作表';
    let result = base;
    for (let index = 2; used.has(result.toLowerCase()); index += 1) {
      const suffix = ` (${index})`;
      result = base.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(result.toLowerCase());
    return result;
  });
}

/** 按下匯出才載入 Excel 套件，不進首頁的程式包。 */
export async function xlsxWriter() {
  const { default: write } = await import('write-excel-file/browser');
  return (sheets: readonly ExportSheet[]) => {
    const names = sheetNames(sheets);
    return write(
      sheets.map((sheet, index) => ({
        sheet: names[index]!,
        columns: columns(sheet),
        stickyRowsCount: 1,
        data: [
          sheet.headers.map((value) => ({
            type: String,
            value,
            fontWeight: 'bold' as const,
          })),
          ...sheet.rows.map((row) => row.map(cell)),
        ],
      })),
    ).toBlob();
  };
}
