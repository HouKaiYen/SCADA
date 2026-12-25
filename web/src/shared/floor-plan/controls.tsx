import { useState, type ReactNode } from 'react';
import { EquipmentIcon } from '@/shared/ui';
import type { FeedbackStatus } from './command-feedback';
import { evaluateDraft, stepDraft } from './setpoint';

export function ControlSwitch({
  label,
  on,
  onToggle,
  onText = '開啟',
  offText = '關閉',
  disabled,
  text,
}: {
  /** 無障礙名稱，需指明控制對象 */
  label: string;
  on: boolean;
  onToggle: () => void;
  onText?: string;
  offText?: string;
  disabled?: boolean;
  /** 取代開啟或關閉文字，例如「自動連動中」 */
  text?: string;
}) {
  return (
    <button
      type="button"
      className="device-control-switch"
      role="switch"
      aria-label={label}
      aria-checked={on}
      disabled={disabled}
      onClick={onToggle}
    >
      <EquipmentIcon kind="switch" state={on ? 'on' : 'off'} />
      {text ?? (on ? onText : offText)}
    </button>
  );
}

/** 按鈕式控制：只送出開，例如燈控模式、復歸。 */
export function ControlButton({
  label,
  text,
  onPress,
  disabled,
  children,
}: {
  /** 無障礙名稱，需指明控制對象 */
  label: string;
  text: string;
  onPress: () => void;
  disabled?: boolean;
  /** 按鈕旁的送出狀態或實際值 */
  children?: ReactNode;
}) {
  return (
    <div className="device-control">
      <button
        type="button"
        className="device-control-button"
        aria-label={label}
        disabled={disabled}
        onClick={onPress}
      >
        <EquipmentIcon kind="pushButton" />
        {text}
      </button>
      {children}
    </div>
  );
}

/** 多狀態控制：以選單送出代碼，例如冷氣運轉模式、風速。 */
export function ControlSelect({
  label,
  value,
  options,
  onSelect,
  disabled,
  children,
}: {
  /** 無障礙名稱，需指明控制對象 */
  label: string;
  value: string;
  options: readonly { code: string; text: string }[];
  onSelect: (code: string) => void;
  disabled?: boolean;
  /** 選單旁的實際值等說明 */
  children?: ReactNode;
}) {
  return (
    <div className="device-control">
      <select
        className="device-control-select"
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onSelect(event.target.value)}
      >
        {options.map((item) => (
          <option key={item.code} value={item.code}>
            {item.text || item.code}
          </option>
        ))}
      </select>
      {children}
    </div>
  );
}

function feedbackText(
  status: FeedbackStatus,
  command: boolean,
  feedback: boolean,
  waitingText: string,
) {
  switch (status) {
    case 'no-feedback':
      return `指令：${command ? '啟動' : '停止'}（無回授點位）`;
    case 'waiting':
      return waitingText;
    case 'mismatch':
      return '指令/回授不符';
    case 'match':
      return `回授：${feedback ? '運轉中' : '停止'} ✓`;
  }
}

/** 啟停開關與回授狀態並列。 */
export function CommandSwitch({
  label,
  code,
  command,
  feedback,
  status,
  onToggle,
  waitingText = '等待回授…',
}: {
  label: string;
  code?: string;
  command: boolean;
  feedback: boolean;
  status: FeedbackStatus;
  onToggle: () => void;
  waitingText?: string;
}) {
  return (
    <div className="device-control">
      <ControlSwitch
        label={code ? `${label} ${code}` : label}
        on={command}
        onToggle={onToggle}
        onText="啟動"
        offText="停止"
      />
      <span
        className="device-control__feedback"
        data-status={status}
        aria-live="polite"
      >
        {feedbackText(status, command, feedback, waitingText)}
      </span>
    </div>
  );
}

export function SetpointControl({
  label,
  code,
  value,
  unit,
  step = 0.5,
  onChange,
}: {
  label: string;
  code?: string;
  value: number;
  unit: string;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <div
      className="device-control device-control--setpoint"
      title={code ? `${label} ${code}` : label}
    >
      <EquipmentIcon kind="temperature" state="normal" />
      <button
        type="button"
        aria-label={`${label}降低`}
        onClick={() => onChange(value - step)}
      >
        −
      </button>
      <output aria-live="polite" aria-label={label}>
        {value.toFixed(1)} {unit}
      </output>
      <button
        type="button"
        aria-label={`${label}提高`}
        onClick={() => onChange(value + step)}
      >
        +
      </button>
    </div>
  );
}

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
