import { useId } from 'react';
import { loadEquipmentData, siteInfo } from '@/features/equipment';

export type TargetFilter = {
  readonly subsystem?: string;
  readonly equipment?: string;
  readonly from?: string;
  readonly to?: string;
};

/** 篩選列的子系統、設備與日期欄位。 */
export function TargetFields({
  filter,
  onChange,
}: {
  filter: TargetFilter;
  onChange: (next: TargetFilter) => void;
}) {
  const id = useId();
  // 操作人員只有看過的頁面有設備清單；沒有可選的設備時不顯示這一欄
  const equipment = loadEquipmentData().equipment.filter(
    (item) => !filter.subsystem || item.subsystemId === filter.subsystem,
  );
  return (
    <>
      <span className="rule-field">
        <label htmlFor={`${id}-subsystem`}>子系統</label>
        <select
          id={`${id}-subsystem`}
          value={filter.subsystem ?? ''}
          onChange={(event) =>
            onChange({
              subsystem: event.target.value || undefined,
              equipment: undefined,
            })
          }
        >
          <option value="">全部</option>
          {siteInfo().enabledSubsystems.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </span>
      {equipment.length > 0 && (
        <span className="rule-field">
          <label htmlFor={`${id}-equipment`}>設備</label>
          <select
            id={`${id}-equipment`}
            value={filter.equipment ?? ''}
            onChange={(event) =>
              onChange({ equipment: event.target.value || undefined })
            }
          >
            <option value="">全部</option>
            {equipment.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </span>
      )}
      <span className="rule-field">
        <label htmlFor={`${id}-from`}>從</label>
        <input
          id={`${id}-from`}
          type="date"
          value={filter.from ?? ''}
          onChange={(event) =>
            onChange({ from: event.target.value || undefined })
          }
        />
      </span>
      <span className="rule-field">
        <label htmlFor={`${id}-to`}>到</label>
        <input
          id={`${id}-to`}
          type="date"
          value={filter.to ?? ''}
          onChange={(event) =>
            onChange({ to: event.target.value || undefined })
          }
        />
      </span>
    </>
  );
}
