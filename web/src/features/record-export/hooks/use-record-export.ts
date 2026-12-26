import { useEffect, useRef, useState } from 'react';
import { SessionExpiredError } from '@/shared/api';
import { recordExport } from '../api/record-export';
import { ExportLimitError, exportLimit } from '../model/collect';
import { exportTitles, type ExportContent } from '../model/content';
import {
  exportFileName,
  fileWriter,
  saveFile,
  type ExportFormat,
} from '../model/export-file';
import { rowCount, type ExportSheet } from '../model/table';

export type ExportContext = {
  /** 按下匯出的時間：讀取範圍的上限，也用於檔名 */
  readonly at: Date;
  readonly signal: AbortSignal;
  /** 回報已讀筆數 */
  readonly onProgress: (count: number) => void;
};

export type ExportState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'reading'; readonly count: number }
  | { readonly kind: 'done' | 'cancelled'; readonly count?: number }
  | { readonly kind: 'signIn'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string };

const limitMessage = `符合條件的紀錄超過 ${exportLimit.toLocaleString('zh-TW')} 筆，沒有產生檔案。請縮小期間或條件。`;
export const expiredMessage = '登入已到期，目前只能查看。請重新登入後再匯出。';

/** 完成與取消的訊息停留的時間。 */
const noticeTime = 5000;

/** 讀取全部紀錄、留下操作紀錄、產生檔案並下載；任何一步失敗都不下載。 */
export function useRecordExport(
  content: ExportContent,
  load: (context: ExportContext) => Promise<readonly ExportSheet[]>,
) {
  const [state, setState] = useState<ExportState>({ kind: 'idle' });
  const running = useRef<AbortController>(null);
  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => {
    if (state.kind !== 'done' && state.kind !== 'cancelled') return;
    const timer = setTimeout(() => setState({ kind: 'idle' }), noticeTime);
    return () => clearTimeout(timer);
  }, [state]);

  async function start(format: ExportFormat) {
    const abort = new AbortController();
    running.current = abort;
    const { signal } = abort;
    const at = new Date();
    const fail = (message: string) => setState({ kind: 'error', message });
    let recording = false;
    setState({ kind: 'reading', count: 0 });
    try {
      const sheets = await load({
        at,
        signal,
        onProgress: (count) => {
          if (!signal.aborted) setState({ kind: 'reading', count });
        },
      });
      signal.throwIfAborted();
      const rows = rowCount(sheets);
      if (rows > exportLimit) return fail(limitMessage);
      if (rows === 0) return fail('目前條件沒有可匯出的紀錄。');
      const write = await fileWriter(format);
      signal.throwIfAborted();
      recording = true;
      await recordExport(content, format, rows, signal);
      recording = false;
      const blob = await write(sheets);
      signal.throwIfAborted();
      saveFile(blob, exportFileName(exportTitles[content], at, format));
      setState({ kind: 'done', count: rows });
    } catch (error) {
      // 取消時讀取會以各種錯誤結束，一律以是否已取消判斷
      if (signal.aborted) setState({ kind: 'cancelled' });
      else if (error instanceof ExportLimitError) fail(limitMessage);
      else if (error instanceof SessionExpiredError)
        setState({ kind: 'signIn', message: expiredMessage });
      else
        fail(
          recording
            ? '無法記錄這次匯出，沒有產生檔案。請稍後再試。'
            : '匯出失敗，沒有下載檔案。請確認連線後再試一次。',
        );
    }
  }

  return {
    state,
    start,
    cancel: () => running.current?.abort(),
    dismiss: () => setState({ kind: 'idle' }),
    askToSignIn: (message: string) => setState({ kind: 'signIn', message }),
  };
}
