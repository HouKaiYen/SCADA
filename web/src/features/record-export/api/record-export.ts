import { api, send } from '@/shared/api';
import type { ExportContent } from '../model/content';
import type { ExportFormat } from '../model/export-file';

/** 產生檔案前留下操作紀錄；記不下來時丟出錯誤，呼叫端不匯出。 */
export async function recordExport(
  content: ExportContent,
  format: ExportFormat,
  rows: number,
  signal: AbortSignal,
) {
  await send(
    api.POST('/api/exports', { body: { content, format, rows }, signal }),
  );
}
