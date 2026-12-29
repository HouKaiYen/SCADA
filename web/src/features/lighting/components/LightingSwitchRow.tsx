import { EquipmentIcon, Switch } from '@/shared/ui';
import type { LightingSwitch } from '../model/lighting';

/** 開關列：名稱、狀態圖示（亮、滅、離線）與開關按鈕；只有狀態的開關不能按。 */
export function LightingSwitchRow({
  item,
  onToggle,
  onFocus,
  onBlur,
  compact,
}: {
  item: LightingSwitch;
  /** 在設備卡片內，名稱已由卡片標題表示，不重複顯示設備名稱 */
  compact?: boolean;
  onToggle: (id: string, on: boolean) => void;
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
    locked,
    separateStatus,
  } = item;
  return (
    <div className="lighting-preview__switch-row">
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
        <Switch
          label={`${equipment} ${name}`}
          on={on}
          offline={!controllable}
          disabled={locked}
          onFocus={(event) => {
            if (event.currentTarget.matches(':focus-visible')) onFocus?.(id);
          }}
          onBlur={() => onBlur?.()}
          onToggle={() => onToggle(id, !on)}
        />
      )}
    </div>
  );
}
