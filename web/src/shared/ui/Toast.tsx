import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseButton } from './CloseButton';
import './toast.css';

let area: HTMLElement | undefined;

function toastArea() {
  if (!area?.isConnected) {
    area = document.createElement('div');
    area.className = 'toast-area';
    document.body.append(area);
  }
  return area;
}

/** 畫面右下角的提示區：警報通知與操作結果都排在這裡，不推動也不遮住其他內容的操作。 */
export function ToastArea({ children }: { children: ReactNode }) {
  return createPortal(children, toastArea());
}

/**
 * 操作結果的提示。除非 sticky，進度條走完（5 秒）自動關閉；滑鼠停留或鍵盤焦點在提示上時暫停。
 * 連續觸發時由使用端更換 key，重新倒數並重新朗讀。
 */
export function Toast({
  title,
  tone = 'info',
  sticky,
  onClose,
  children,
}: {
  title: string;
  tone?: 'info' | 'error';
  /** 需要使用者看過才關閉，例如有設備執行失敗 */
  sticky?: boolean;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <ToastArea>
      <div
        className="toast"
        data-tone={tone}
        role={tone === 'error' ? 'alert' : 'status'}
      >
        <strong>{title}</strong>
        <CloseButton label="關閉提示" onClick={onClose} />
        {children && <div className="toast__body">{children}</div>}
        {!sticky && (
          <span
            className="toast__timer"
            aria-hidden="true"
            onAnimationEnd={onClose}
          />
        )}
      </div>
    </ToastArea>
  );
}
