import { useId, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Dialog, DialogClose } from './Dialog';

type Confirmation = {
  /** 要執行的動作，同時是標題與確認按鈕的文字，例如「刪除」 */
  action: string;
  /** 對象與影響；換行會保留 */
  message: string;
  /** 刪除或放棄資料等難以復原的動作，確認按鈕用紅色 */
  danger?: boolean;
};

/** 執行前的確認視窗；焦點先在取消，按 Esc、背景或取消都視為不執行。 */
export function ConfirmDialog({
  action,
  message,
  danger,
  onAnswer,
}: Confirmation & { onAnswer: (accepted: boolean) => void }) {
  const accepted = useRef(false);
  const messageId = useId();
  return (
    <Dialog
      title={action}
      width={440}
      role="alertdialog"
      describedBy={messageId}
      onClose={() => onAnswer(accepted.current)}
    >
      <p id={messageId} className="confirm-dialog__message">
        {message}
      </p>
      <div className="dialog__actions">
        <DialogClose>取消</DialogClose>
        <DialogClose
          className={danger ? 'danger' : 'primary'}
          onClick={() => {
            accepted.current = true;
          }}
        >
          {action}
        </DialogClose>
      </div>
    </Dialog>
  );
}

/** 在事件處理中詢問使用者，同意時回傳 true；取代瀏覽器內建的確認框。 */
export function confirmAction(confirmation: Confirmation): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    root.render(
      <ConfirmDialog
        {...confirmation}
        onAnswer={(accepted) => {
          root.unmount();
          host.remove();
          resolve(accepted);
        }}
      />,
    );
  });
}

/** 切換頁面前詢問是否放棄未儲存的變更。 */
export const confirmDiscard = () =>
  confirmAction({
    action: '放棄並切換',
    message: '有未儲存的變更，要放棄並切換嗎？',
    danger: true,
  });
