import { useId } from 'react';
import type { ControlTargetCatalog } from '../model/control-target';

export function AlarmSelect({
  catalog,
  source,
  value,
  onChange,
}: {
  catalog: ControlTargetCatalog;
  source: 'group' | 'point';
  value: string;
  onChange: (next: { source: 'group' | 'point'; id: string }) => void;
}) {
  const id = useId();
  return (
    <span className="rule-field">
      <label htmlFor={id}>警報或群組</label>
      <select
        id={id}
        value={value ? JSON.stringify([source, value]) : ''}
        onChange={(event) => {
          if (!event.target.value) return onChange({ source, id: '' });
          const [nextSource, nextId] = JSON.parse(event.target.value) as [
            'group' | 'point',
            string,
          ];
          onChange({ source: nextSource, id: nextId });
        }}
      >
        <option value="">請選擇</option>
        {(['group', 'point'] as const).map((kind) => (
          <optgroup
            key={kind}
            label={kind === 'group' ? '警報群組' : '點位警報'}
          >
            {catalog.alarms
              .filter((item) => item.source === kind)
              .map((item) => (
                <option
                  key={item.id}
                  value={JSON.stringify([item.source, item.id])}
                >
                  {item.label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </span>
  );
}
