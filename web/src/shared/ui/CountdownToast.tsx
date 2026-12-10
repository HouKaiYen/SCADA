import { useEffect, useState } from 'react';
import './countdown-toast.css';

/**
 * 操作被拒的彈出提示，倒數結束自動關閉；滑鼠停留或鍵盤焦點在提示上時暫停。
 * 連續觸發時由使用端更換 key，重新倒數並重新朗讀。
 */
export function CountdownToast({
  message,
  seconds = 8,
  onClose,
}: {
  message: string;
  seconds?: number;
  /** 須為穩定參考，否則使用端重繪會重設當秒計時 */
  onClose: () => void;
}) {
  const [remaining, setRemaining] = useState(seconds);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      if (remaining <= 1) onClose();
      else setRemaining(remaining - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [paused, remaining, onClose]);

  return (
    <div
      className="countdown-toast"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <span className="countdown-toast-icon" aria-hidden="true">
        !
      </span>
      <div>
        <p role="alert">{message}</p>
        <small aria-hidden="true">
          {paused ? `已暫停，剩 ${remaining} 秒` : `${remaining} 秒後自動關閉`}
        </small>
      </div>
      <button type="button" aria-label="關閉提示" onClick={onClose}>
        ✕
      </button>
    </div>
  );
}
