import { useId } from 'react';
import type { ControlTargetCatalog } from '@/features/control-targets';
import { RemoveButton } from '@/shared/ui';
import { newCondition } from '../model/form-condition';
import type { FormCondition, FormGroup } from '../model/rule-graph';
import { ConditionRow } from './ConditionRow';

function GroupAdd({
  group,
  depth,
  onChange,
}: {
  group: FormGroup;
  depth: number;
  onChange: (next: FormGroup) => void;
}) {
  return (
    <span className="rule-group__add">
      <button
        type="button"
        onClick={() =>
          onChange({ ...group, items: [...group.items, newCondition('point')] })
        }
      >
        ＋條件
      </button>
      {depth < 2 && (
        <button
          type="button"
          onClick={() =>
            onChange({
              ...group,
              items: [
                ...group.items,
                {
                  type: 'group',
                  op: group.op === 'and' ? 'or' : 'and',
                  items: [],
                },
              ],
            })
          }
        >
          ＋群組
        </button>
      )}
    </span>
  );
}

export function GroupEditor({
  catalog,
  group,
  depth,
  number,
  onChange,
  onRemove,
}: {
  catalog: ControlTargetCatalog;
  group: FormGroup;
  depth: number;
  /** 在表單中的編號；最外層群組沒有 */
  number?: string;
  onChange: (next: FormGroup) => void;
  onRemove?: () => void;
}) {
  const id = useId();
  const setItem = (index: number, next: FormCondition | undefined) =>
    onChange({
      ...group,
      items: next
        ? group.items.map((item, i) => (i === index ? next : item))
        : group.items.filter((_, i) => i !== index),
    });
  const numberOf = (index: number) =>
    number ? `${number}-${index + 1}` : `${index + 1}`;
  return (
    <div className="rule-group" data-depth={depth}>
      <div className="rule-group__head">
        <label htmlFor={id} className="visually-hidden">
          條件組合
        </label>
        <select
          id={id}
          value={group.op}
          onChange={(event) =>
            onChange({ ...group, op: event.target.value as 'and' | 'or' })
          }
        >
          <option value="and">全部成立（且）</option>
          <option value="or">任一成立（或）</option>
        </select>
        <GroupAdd group={group} depth={depth} onChange={onChange} />
        {onRemove && (
          <RemoveButton label={`移除條件群組 ${number}`} onClick={onRemove} />
        )}
      </div>
      <ul className="rule-conditions">
        {group.items.map((item, index) =>
          item.type === 'group' ? (
            <li key={index}>
              <GroupEditor
                catalog={catalog}
                group={item}
                depth={depth + 1}
                number={numberOf(index)}
                onChange={(next) => setItem(index, next)}
                onRemove={() => setItem(index, undefined)}
              />
            </li>
          ) : (
            <ConditionRow
              key={index}
              catalog={catalog}
              number={numberOf(index)}
              item={item}
              onChange={(next) => setItem(index, next)}
              onRemove={() => setItem(index, undefined)}
            />
          ),
        )}
      </ul>
    </div>
  );
}
