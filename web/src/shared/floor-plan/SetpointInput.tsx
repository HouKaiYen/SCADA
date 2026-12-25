import { useState, type ReactNode } from 'react';
import { evaluateDraft, stepDraft } from './setpoint';

/** 設定值輸入：先調整待送出值，按「送出」或 Enter 才寫入，Esc 取消。 */
export function SetpointInput({
  label,
  code,
  value,
  unit,
  step = 0.5,
  decimals = 1,
  min,
  max,
  onSubmit,
  children,
}: {
  label: string;
  code?: string;
  /** 目前設定值（最後一次成功送出的值） */
  value: number;
  unit: string;
  step?: number;
  decimals?: number;
  min?: number;
  max?: number;
  onSubmit: (value: number) => void;
  /** 顯示於右側的附加資訊，例如實際值 */
  children?: ReactNode;
}) {
  const format = (number: number) =>
    number.toFixed(Math.max(0, Math.min(decimals, 6)));
  const [draft, setDraft] = useState(() => format(value));
  const [sent, setSent] = useState<number>();
  const [current, setCurrent] = useState(value);
  // 目前設定在別處改變時，沒有正在調整的輸入跟著更新，避免留下會送出舊值的按鈕
  if (value !== current) {
    setCurrent(value);
    const adjusting =
      draft !== format(current) &&
      (sent === undefined || draft !== format(sent));
    if (!adjusting) setDraft(format(value));
    if (sent !== value) setSent(undefined);
  }
  const result = evaluateDraft(draft, value, decimals, { min, max });
  const name = code ? `${label} ${code}` : label;

  function submit() {
    if (!result.valid || !result.changed) return;
    onSubmit(result.value);
    setSent(result.value);
    setDraft(format(result.value));
  }

  return (
    <div className="setpoint-input" title={name}>
      <div className="setpoint-input__row">
        {/* 設定值不一定是溫度，直接寫出點位名稱 */}
        <span className="setpoint-input__label">{label}</span>
        <button
          type="button"
          aria-label={`${label}調低`}
          onClick={() => setDraft(stepDraft(draft, value, step, decimals, -1))}
        >
          −
        </button>
        <input
          aria-label={`${label}設定值`}
          inputMode="decimal"
          value={draft}
          aria-invalid={!result.valid || undefined}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit();
            if (event.key === 'Escape') setDraft(format(value));
          }}
        />
        <span className="setpoint-input__unit">{unit}</span>
        <button
          type="button"
          aria-label={`${label}調高`}
          onClick={() => setDraft(stepDraft(draft, value, step, decimals, 1))}
        >
          +
        </button>
        <button
          type="button"
          className="setpoint-input__send"
          aria-label={`送出${label}設定值`}
          disabled={!result.valid || !result.changed}
          onClick={submit}
        >
          送出
        </button>
        {children}
      </div>
      <small className="setpoint-input__status" aria-live="polite">
        {!result.valid
          ? `請輸入${min !== undefined || max !== undefined ? `${min ?? ''}–${max ?? ''} 之間的` : ''}數值`
          : result.changed
            ? `目前設定 ${format(value)} ${unit} → 將送出 ${format(result.value)} ${unit}`
            : sent !== undefined
              ? `已送出 ${format(sent)} ${unit}`
              : `目前設定 ${format(value)} ${unit}`}
      </small>
    </div>
  );
}
