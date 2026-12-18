import { EquipmentIcon } from '@/shared/ui';
import type { LightingSwitch } from '../model/lighting';

/** 開關列：名稱、狀態圖示（亮、滅、離線）與開關按鈕；只有狀態的開關不能按。 */
export function LightingSwitchRow({
  item,
  previewed,
  onToggle,
  onEnter,
  onLeave,
  onTouch,
  onFocus,
  onBlur,
  compact,
}: {
  item: LightingSwitch;
  /** 在設備卡片內，名稱已由卡片標題表示，不重複顯示設備名稱 */
  compact?: boolean;
  previewed?: boolean;
  onToggle: (id: string, on: boolean) => void;
  onEnter?: (id: string) => void;
  onLeave?: () => void;
  onTouch?: (id: string) => void;
  onFocus?: (id: string) => void;
  onBlur?: () => void;
}) {
  const {
    id,
    name,
    equipment,
    on,
    online,
    controllable,
    statusOnly,
    separateStatus,
  } = item;
  return (
    <div
      className="lighting-preview__switch-row"
      data-previewed={previewed}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') onEnter?.(id);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') onLeave?.();
      }}
      onPointerDown={(event) => {
        if (event.pointerType === 'touch') onTouch?.(id);
      }}
    >
      <div>
        <strong>{name}</strong>
        {!compact && <small>{equipment}</small>}
      </div>
      {(separateStatus || statusOnly) && (
        <span
          className="lighting-preview__status"
          role="img"
          aria-label={`${name}狀態：${!online ? '離線' : on ? '亮' : '滅'}`}
        >
          <EquipmentIcon
            kind="light"
            state={!online ? 'offline' : on ? 'on' : 'off'}
          />
        </span>
      )}
      {statusOnly ? (
        <span
          className="lighting-preview__state-text"
          data-state={!online ? 'offline' : on ? 'on' : 'off'}
        >
          {!online ? '離線' : on ? '亮' : '滅'}
        </span>
      ) : (
        <button
          type="button"
          className="lighting-preview__toggle"
          role="switch"
          aria-checked={on}
          aria-label={`${equipment} ${name}`}
          disabled={!controllable}
          onFocus={(event) => {
            if (event.currentTarget.matches(':focus-visible')) onFocus?.(id);
          }}
          onBlur={() => onBlur?.()}
          onClick={() => onToggle(id, !on)}
        >
          <EquipmentIcon
            kind="switch"
            state={!controllable ? 'offline' : on ? 'on' : 'off'}
          />
          <span>{!controllable ? '離線' : on ? '開啟' : '關閉'}</span>
        </button>
      )}
    </div>
  );
}
