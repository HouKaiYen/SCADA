import { useId } from 'react';
import type { ControlTargetCatalog } from '../model/control-target';

/** 選擇點位（輸入）；writable 時只列可控制的點位與警報開關。 */
export function PointSelect({
  catalog,
  value,
  onChange,
  label = '點位',
}: {
  catalog: ControlTargetCatalog;
  value: string;
  onChange: (pointId: string) => void;
  label?: string;
}) {
  const id = useId();
  return (
    <span className="rule-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">請選擇</option>
        {catalog.points.map((point) => (
          <option key={point.id} value={point.id}>
            {point.label}
          </option>
        ))}
      </select>
    </span>
  );
}
