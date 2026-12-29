import {
  meterItems,
  type MeterItemKey,
  type MeterKind,
} from '@/features/equipment';
import './energy.css';

/** 卡片自選的顯示項目；至少保留一項。 */
export function MeterDisplayPicker({
  kind,
  shown,
  onChange,
}: {
  kind: MeterKind;
  shown: readonly MeterItemKey[];
  onChange: (shown: readonly MeterItemKey[]) => void;
}) {
  return (
    <details className="energy-card__display">
      <summary>
        顯示項目（{shown.length}／{meterItems[kind].length}）
      </summary>
      <div className="energy-card__display-items">
        {meterItems[kind].map((item) => {
          const on = shown.includes(item.key);
          return (
            <label key={item.key}>
              <input
                type="checkbox"
                checked={on}
                // 至少保留一項
                disabled={on && shown.length === 1}
                onChange={() =>
                  onChange(
                    on
                      ? shown.filter((key) => key !== item.key)
                      : [...shown, item.key],
                  )
                }
              />
              {item.label}
            </label>
          );
        })}
      </div>
    </details>
  );
}
