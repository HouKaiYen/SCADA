import { toCsv } from './csv';
import { toJson } from './json';
import type { ExportSheet } from './table';
import { fileStamp } from './time';
import { xlsxWriter } from './xlsx';

export const exportFormats = [
  { value: 'xlsx', label: 'Excel（.xlsx）' },
  { value: 'csv', label: 'CSV（.csv）' },
  { value: 'json', label: 'JSON（.json）' },
] as const;

export type ExportFormat = (typeof exportFormats)[number]['value'];

export const exportFileName = (title: string, at: Date, format: ExportFormat) =>
  `${title}_${fileStamp(at)}.${format}`;

type Writer = (sheets: readonly ExportSheet[]) => Promise<Blob>;

const textWriter =
  (text: (sheets: readonly ExportSheet[]) => string, type: string): Writer =>
  (sheets) =>
    Promise.resolve(
      new Blob([text(sheets)], { type: `${type};charset=utf-8` }),
    );

/** 先取得寫出器（Excel 套件在此載入），之後才能記錄稽核並產生檔案。 */
export function fileWriter(format: ExportFormat): Promise<Writer> {
  if (format === 'xlsx') return xlsxWriter();
  return Promise.resolve(
    format === 'csv'
      ? textWriter(toCsv, 'text/csv')
      : textWriter(toJson, 'application/json'),
  );
}

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // 部分瀏覽器在 click 之後才讀取內容
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
