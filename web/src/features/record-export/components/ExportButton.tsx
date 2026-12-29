import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { sessionQuery } from '@/features/auth';
import { loginUrl } from '@/shared/api';
import {
  expiredMessage,
  useRecordExport,
  type ExportContext,
} from '../hooks/use-record-export';
import type { ExportContent } from '../model/content';
import { exportFormats, type ExportFormat } from '../model/export-file';
import type { ExportSheet } from '../model/table';
import './export-button.css';

export type { ExportContext };

type Props = {
  readonly content: ExportContent;
  /** 目前條件沒有任何紀錄 */
  readonly empty: boolean;
  /** 依按下當時的條件讀出全部結果 */
  readonly load: (context: ExportContext) => Promise<readonly ExportSheet[]>;
};

/**
 * 各紀錄頁共用的匯出按鈕與格式選單；放在篩選列的最後。
 * 進度與結果浮在按鈕下方，不推動頁面內容；完成的訊息自動消失，失敗的由使用者關閉。
 */
export function ExportButton({ content, empty, load }: Props) {
  const reasonId = useId();
  const { data: session } = useQuery(sessionQuery);
  const { state, start, cancel, dismiss, askToSignIn } = useRecordExport(
    content,
    load,
  );
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const reading = state.kind === 'reading';

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  function pick(format: ExportFormat) {
    close();
    if (!session || session.visitor) askToSignIn('請先登入後再匯出。');
    else if (session.viewOnly) askToSignIn(expiredMessage);
    else void start(format);
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[(next + items.length) % items.length]?.focus();
  }

  return (
    <div className="record-export" ref={root}>
      {empty && (
        <span id={reasonId} className="record-export__reason">
          沒有可匯出的紀錄
        </span>
      )}
      <button
        ref={trigger}
        type="button"
        className="record-export__button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-describedby={empty ? reasonId : undefined}
        disabled={empty || reading}
        onClick={() => setOpen(!open)}
      >
        匯出
        <span aria-hidden="true"> ▾</span>
      </button>
      {open && (
        <div
          className="record-export__menu"
          role="menu"
          aria-label="匯出格式"
          onKeyDown={move}
        >
          {exportFormats.map((format) => (
            <button
              key={format.value}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => pick(format.value)}
            >
              {format.label}
            </button>
          ))}
        </div>
      )}
      {state.kind !== 'idle' && !open && (
        <div
          className="record-export__message"
          data-kind={state.kind}
          role={
            state.kind === 'error' || state.kind === 'signIn'
              ? 'alert'
              : 'status'
          }
        >
          {state.kind === 'reading' && (
            <>
              匯出讀取中，已讀 {state.count.toLocaleString('zh-TW')} 筆
              <button type="button" onClick={cancel}>
                取消
              </button>
            </>
          )}
          {state.kind === 'done' &&
            `已匯出 ${state.count?.toLocaleString('zh-TW')} 筆。`}
          {state.kind === 'cancelled' && '已取消匯出，沒有下載檔案。'}
          {state.kind === 'error' && state.message}
          {state.kind === 'signIn' && (
            <>
              {state.message}
              <a href={loginUrl(window.location)}>
                {session?.viewOnly ? '重新登入' : '前往登入'}
              </a>
            </>
          )}
          {(state.kind === 'error' || state.kind === 'signIn') && (
            <button type="button" aria-label="關閉訊息" onClick={dismiss}>
              關閉
            </button>
          )}
        </div>
      )}
    </div>
  );
}
