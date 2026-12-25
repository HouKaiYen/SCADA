import { useId } from 'react';
import type { ControlTargetCatalog } from '../model/control-target';

/** 寫入值或比較值：有狀態的點位用狀態選單，數值點位用數字。 */
export function ValueInput({
  catalog,
  pointId,
  value,
  onChange,
  label,
  arming = false,
  allowNone = false,
}: {
  catalog: ControlTargetCatalog;
  pointId: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  label: string;
  arming?: boolean;
  allowNone?: boolean;
}) {
  const id = useId();
  const point = catalog.point(pointId);
  const states = arming
    ? [
        { value: 1, text: '警報開啟' },
        { value: 0, text: '警報關閉' },
      ]
    : point?.states;
  return (
    <span className="rule-field rule-field--labeled">
      <label htmlFor={id}>{label}</label>
      {states ? (
        <select
          id={id}
          value={value ?? ''}
          onChange={(event) =>
            onChange(
              event.target.value === '' ? null : Number(event.target.value),
            )
          }
        >
          {(allowNone || value === null || value === undefined) && (
            <option value="">{allowNone ? '不動作' : '請選擇'}</option>
          )}
          {states.map((state) => (
            <option key={state.value} value={state.value}>
              {state.text}
            </option>
          ))}
        </select>
      ) : (
        <span className="rule-field__inline">
          <input
            id={id}
            type="number"
            step="any"
            value={value ?? ''}
            placeholder={allowNone ? '不動作' : undefined}
            onChange={(event) =>
              onChange(
                event.target.value === '' ? null : Number(event.target.value),
              )
            }
          />
          {point?.unit}
        </span>
      )}
    </span>
  );
}
