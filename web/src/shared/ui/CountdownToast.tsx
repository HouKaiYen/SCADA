import { CloseButton } from './CloseButton';
import './countdown-toast.css';

/**
 * 操作被拒的彈出提示，進度條走完（3 秒）自動關閉；滑鼠停留或鍵盤焦點在提示上時暫停。
 * 連續觸發時由使用端更換 key，重新倒數並重新朗讀。
 */
export function CountdownToast({
  message,
  onClose,
}: {
  message: string;
  onClose: () => void;
}) {
  return (
    <div className="countdown-toast">
      <span className="countdown-toast-icon" aria-hidden="true">
        !
      </span>
      <p role="alert">{message}</p>
      <CloseButton label="關閉提示" onClick={onClose} />
      <span
        className="countdown-toast-bar"
        aria-hidden="true"
        onAnimationEnd={onClose}
      />
    </div>
  );
}
