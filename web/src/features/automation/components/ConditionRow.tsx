import { useId } from 'react';
import {
  AlarmSelect,
  CompareFields,
  PointSelect,
  TimeFields,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import { RemoveButton } from '@/shared/ui';
import { newCondition, type ConditionType } from '../model/form-condition';
import type { FormCondition, FormGroup } from '../model/rule-graph';

const conditionTypes: readonly { type: ConditionType; text: string }[] = [
  { type: 'point', text: '點位數值或狀態' },
  { type: 'alarm', text: '警報或群組發生中' },
  { type: 'time', text: '時段' },
];

export function ConditionRow({
  catalog,
  number,
  item,
  onChange,
  onRemove,
}: {
  catalog: ControlTargetCatalog;
  /** 在表單中的編號，例如 2 或 2-1 */
  number: string;
  item: Exclude<FormCondition, FormGroup>;
  onChange: (next: FormCondition) => void;
  onRemove: () => void;
}) {
  const id = useId();
  return (
    <li className="rule-condition">
      <span className="rule-field">
        <label htmlFor={id}>條件</label>
        <select
          id={id}
          value={item.type}
          onChange={(event) =>
            onChange(newCondition(event.target.value as ConditionType))
          }
        >
          {conditionTypes.map(({ type, text }) => (
            <option key={type} value={type}>
              {text}
            </option>
          ))}
        </select>
      </span>
      {item.type === 'point' && (
        <>
          <PointSelect
            catalog={catalog}
            value={item.pointId}
            onChange={(pointId) =>
              onChange({
                ...item,
                pointId,
                op: 'eq',
                value: null,
                value2: undefined,
                valuePointId: undefined,
              })
            }
          />
          {item.pointId && (
            <CompareFields
              catalog={catalog}
              pointId={item.pointId}
              op={item.op}
              value={item.value}
              value2={item.value2}
              againstPoint={item.valuePointId !== undefined}
              onChange={(next) => onChange({ ...item, ...next })}
            >
              {!catalog.point(item.pointId)?.states && (
                <span className="rule-field">
                  <label htmlFor={`${id}-target`}>比較對象</label>
                  <select
                    id={`${id}-target`}
                    value={item.valuePointId === undefined ? 'value' : 'point'}
                    onChange={(event) =>
                      onChange(
                        event.target.value === 'point'
                          ? {
                              ...item,
                              op: item.op === 'between' ? 'gt' : item.op,
                              value: null,
                              value2: undefined,
                              valuePointId: '',
                            }
                          : { ...item, valuePointId: undefined },
                      )
                    }
                  >
                    <option value="value">固定值</option>
                    <option value="point">點位</option>
                  </select>
                </span>
              )}
            </CompareFields>
          )}
          {item.pointId &&
            !catalog.point(item.pointId)?.states &&
            item.valuePointId !== undefined && (
              <PointSelect
                catalog={catalog}
                label="比較點位"
                value={item.valuePointId}
                onChange={(valuePointId) => onChange({ ...item, valuePointId })}
              />
            )}
        </>
      )}
      {item.type === 'alarm' && (
        <AlarmSelect
          catalog={catalog}
          source={item.source}
          value={item.id}
          onChange={(next) => onChange({ ...item, ...next })}
        />
      )}
      {item.type === 'time' && (
        <TimeFields
          days={item.days}
          from={item.from}
          to={item.to}
          onChange={(next) => onChange({ ...item, ...next })}
        />
      )}
      <label className="rule-negate">
        <input
          type="checkbox"
          checked={Boolean(item.negate)}
          onChange={(event) =>
            onChange({ ...item, negate: event.target.checked })
          }
        />
        反向
      </label>
      <RemoveButton label={`移除條件 ${number}`} onClick={onRemove} />
    </li>
  );
}
