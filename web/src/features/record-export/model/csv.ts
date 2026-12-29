import type { ExportSheet, ExportValue } from './table';
import { localText } from './time';

/** 試算表會把這些符號開頭的文字當成公式；只處理文字，負數不受影響。 */
const formula = /^[=+\-@\t\r]/;

function cell(value: ExportValue) {
  const text =
    value === null || value === undefined
      ? ''
      : value instanceof Date
        ? localText(value)
        : typeof value === 'string' && formula.test(value)
          ? `'${value}`
          : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const line = (values: readonly ExportValue[]) =>
  values.map(cell).join(',') + '\r\n';

/** UTF-8 BOM 讓 Excel 直接開啟時中文正常；多張工作表依序分段。 */
export function toCsv(sheets: readonly ExportSheet[]) {
  const sections = sheets.map(
    (sheet) =>
      (sheets.length > 1 ? line([sheet.name]) : '') +
      line(sheet.headers) +
      sheet.rows.map(line).join(''),
  );
  return '\uFEFF' + sections.join('\r\n');
}
