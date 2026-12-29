import {
  useEffect,
  useId,
  useRef,
  type ComponentProps,
  type ReactNode,
} from 'react';
import './dialog.css';

/** 全站共用的彈出視窗：放上畫面即開啟，按 Esc、關閉鈕或背景時關閉，焦點回到原本的畫面。 */
export function Dialog({
  title,
  width = 640,
  closeButton,
  closeOnBackdrop = true,
  preventClose = false,
  role,
  describedBy,
  onClose,
  children,
}: {
  /** 標題，也是視窗的無障礙名稱 */
  title: ReactNode;
  /** 畫面較窄時自動縮小 */
  width?: number | string;
  /** 標題列顯示關閉鈕；內容已有取消或完成時不需要 */
  closeButton?: boolean;
  /** 有輸入內容的視窗設為 false，避免誤點背景遺失輸入 */
  closeOnBackdrop?: boolean;
  /** 儲存等操作進行時暫停使用者關閉視窗。 */
  preventClose?: boolean;
  /** 需要立即回答的確認使用 alertdialog */
  role?: 'alertdialog';
  /** 說明文字的 id，開啟時一併朗讀 */
  describedBy?: string;
  /** 視窗關閉後通知，由使用端移除組件 */
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="dialog"
      style={{ width }}
      role={role}
      aria-describedby={describedBy}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        if (preventClose) event.preventDefault();
      }}
      onClick={(event) => {
        // 內容鋪滿視窗，點到 dialog 本身就是點背景
        if (
          !preventClose &&
          closeOnBackdrop &&
          event.target === event.currentTarget
        )
          event.currentTarget.close();
      }}
    >
      <header className="dialog__head">
        <h2 id={titleId}>{title}</h2>
        {closeButton && <DialogClose disabled={preventClose}>關閉</DialogClose>}
      </header>
      <div className="dialog__body">{children}</div>
    </dialog>
  );
}

/** 按下後關閉所在的彈出視窗，例如取消、完成；onClick 在關閉前執行。直接移除視窗不會歸還焦點。 */
export function DialogClose({
  onClick,
  ...props
}: Omit<ComponentProps<'button'>, 'type'>) {
  return (
    <button
      {...props}
      type="button"
      onClick={(event) => {
        onClick?.(event);
        event.currentTarget.closest('dialog')?.close();
      }}
    />
  );
}
