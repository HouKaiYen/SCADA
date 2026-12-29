import { useState } from 'react';
import { type ControlTargetCatalog } from '@/features/control-targets';
import type { ScheduleDefinition } from '../model/schedule';
import { addEntry, addTarget, targetOptions } from '../model/schedule-edit';

/** 新增時間列與控制對象。 */
export function ScheduleAddRow({
  idPrefix,
  catalog,
  draft,
  onChange,
}: {
  idPrefix: string;
  catalog: ControlTargetCatalog;
  draft: ScheduleDefinition;
  onChange: (next: ScheduleDefinition) => void;
}) {
  const [newTarget, setNewTarget] = useState('');
  return (
    <div className="rule-add-row">
      <button
        type="button"
        className="rule-add"
        onClick={() => onChange(addEntry(draft))}
      >
        ＋時間列
      </button>
      <label className="visually-hidden" htmlFor={`${idPrefix}-target`}>
        加入控制對象
      </label>
      <select
        id={`${idPrefix}-target`}
        value={newTarget}
        onChange={(event) => setNewTarget(event.target.value)}
      >
        <option value="">選擇控制對象…</option>
        {targetOptions(catalog, draft).map((target) => (
          <option key={target.key} value={target.key}>
            {target.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="rule-add"
        disabled={!newTarget}
        onClick={() => {
          onChange(addTarget(catalog, draft, newTarget));
          setNewTarget('');
        }}
      >
        ＋控制對象
      </button>
    </div>
  );
}
