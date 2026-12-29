import type { ComponentProps } from 'react';
import { EquipmentIcon } from './EquipmentIcon';
import './switch.css';

/** 全站共用的開關：圖示與文字顯示目前狀態，按下切換。 */
export function Switch({
  label,
  on,
  onToggle,
  onText = '開啟',
  offText = '關閉',
  text,
  offline,
  disabled,
  small,
  ...events
}: {
  /** 無障礙名稱，需指明控制對象 */
  label: string;
  on: boolean;
  onToggle: () => void;
  onText?: string;
  offText?: string;
  /** 取代開啟或關閉文字，例如警報開關狀態未知 */
  text?: string;
  /** 對象離線：顯示離線且不能按 */
  offline?: boolean;
  disabled?: boolean;
  /** 清單列與導覽列使用的小尺寸 */
  small?: boolean;
} & Pick<ComponentProps<'button'>, 'onFocus' | 'onBlur' | 'title'>) {
  return (
    <button
      {...events}
      type="button"
      className="switch"
      data-small={small || undefined}
      role="switch"
      aria-label={label}
      aria-checked={on}
      disabled={disabled || offline}
      onClick={onToggle}
    >
      <EquipmentIcon
        kind="switch"
        state={offline ? 'offline' : on ? 'on' : 'off'}
      />
      {offline ? '離線' : (text ?? (on ? onText : offText))}
    </button>
  );
}
