import { EquipmentIcon } from '../ui/EquipmentIcon';
import type { FeedbackStatus } from './command-feedback';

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
