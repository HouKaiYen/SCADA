import { useId, useState } from 'react';
import type { ControlTargetCatalog } from '@/features/control-targets';
import type { FormCondition, FormGroup, RuleForm } from '../model/rule-graph';
import {
  ActionFields,
  AlarmSelect,
  CompareFields,
  NoticeFields,
  PointSelect,
  SecondsInput,
  TimeFields,
} from '@/features/control-targets';

type ConditionType = Exclude<FormCondition['type'], 'group'>;

const newCondition = (type: ConditionType): FormCondition => {
  switch (type) {
    case 'point':
      return { type, pointId: '', op: 'eq', value: null };
    case 'alarm':
      return { type, source: 'group', id: '' };
    case 'time':
      return { type, days: [1, 2, 3, 4, 5], from: '18:00', to: '08:00' };
  }
};

const conditionTypes: readonly { type: ConditionType; text: string }[] = [
  { type: 'point', text: '點位數值或狀態' },
  { type: 'alarm', text: '警報或群組發生中' },
  { type: 'time', text: '時段' },
];

function ConditionRow({
  catalog,
  item,
  onChange,
  onRemove,
}: {
  catalog: ControlTargetCatalog;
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
      <RemoveButton label="移除條件" onClick={onRemove} />
    </li>
  );
}

function RemoveButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="rule-remove"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      ✕
    </button>
  );
}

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

function GroupEditor({
  catalog,
  group,
  depth,
  onChange,
  onRemove,
}: {
  catalog: ControlTargetCatalog;
  group: FormGroup;
  depth: number;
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
        {onRemove && <RemoveButton label="移除條件群組" onClick={onRemove} />}
      </div>
      <ul className="rule-conditions">
        {group.items.map((item, index) =>
          item.type === 'group' ? (
            <li key={index}>
              <GroupEditor
                catalog={catalog}
                group={item}
                depth={depth + 1}
                onChange={(next) => setItem(index, next)}
                onRemove={() => setItem(index, undefined)}
              />
            </li>
          ) : (
            <ConditionRow
              key={index}
              catalog={catalog}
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

/** 表單檢視：當／持續／執行／解除時。內容變更即轉為規則圖。 */
export function RuleFormEditor({
  catalog,
  initial,
  readOnly,
  onChange,
}: {
  catalog: ControlTargetCatalog;
  initial: RuleForm;
  readOnly: boolean;
  onChange: (form: RuleForm) => void;
}) {
  const [form, setForm] = useState(initial);
  const update = (next: RuleForm) => {
    setForm(next);
    onChange(next);
  };
  return (
    <fieldset className="rule-form" disabled={readOnly}>
      <section>
        <h4>當</h4>
        <GroupEditor
          catalog={catalog}
          group={form.when}
          depth={0}
          onChange={(when) => update({ ...form, when })}
        />
      </section>
      <section className="rule-form__timing">
        <h4>時間</h4>
        <SecondsInput
          label="連續成立"
          value={form.sustain}
          onChange={(sustain) => update({ ...form, sustain })}
        />
        <SecondsInput
          label="解除後再維持"
          value={form.offDelay}
          onChange={(offDelay) => update({ ...form, offDelay })}
        />
      </section>
      <section>
        <h4 title="「成立時」在條件由不成立變成立時送出一次；「解除時」在條件不再成立時送出，可留「不動作」。">
          執行
        </h4>
        <div>
          <ul className="rule-actions">
            {form.actions.map((action, index) => (
              <li key={index} className="rule-condition">
                <ActionFields
                  catalog={catalog}
                  action={action}
                  onChange={(next) =>
                    update({
                      ...form,
                      actions: form.actions.map((item, i) =>
                        i === index ? next : item,
                      ),
                    })
                  }
                />
                <RemoveButton
                  label="移除動作"
                  onClick={() =>
                    update({
                      ...form,
                      actions: form.actions.filter((_, i) => i !== index),
                    })
                  }
                />
              </li>
            ))}
          </ul>
          {(form.notices ?? []).length > 0 && (
            <ul className="rule-actions">
              {(form.notices ?? []).map((notice, index) => (
                <li key={index} className="rule-condition">
                  <NoticeFields
                    value={notice}
                    onChange={(next) =>
                      update({
                        ...form,
                        notices: (form.notices ?? []).map((item, i) =>
                          i === index ? next : item,
                        ),
                      })
                    }
                  />
                  <RemoveButton
                    label="移除警報／紀錄"
                    onClick={() =>
                      update({
                        ...form,
                        notices: (form.notices ?? []).filter(
                          (_, i) => i !== index,
                        ),
                      })
                    }
                  />
                </li>
              ))}
            </ul>
          )}
          <span className="rule-add-row">
            <button
              type="button"
              className="rule-add"
              onClick={() =>
                update({
                  ...form,
                  actions: [
                    ...form.actions,
                    { pointId: '', arming: false, onTrue: null, onFalse: null },
                  ],
                })
              }
            >
              ＋控制
            </button>
            <button
              type="button"
              className="rule-add"
              onClick={() =>
                update({
                  ...form,
                  notices: [
                    ...(form.notices ?? []),
                    { level: '一般', text: '' },
                  ],
                })
              }
            >
              ＋警報／紀錄
            </button>
          </span>
        </div>
      </section>
    </fieldset>
  );
}
