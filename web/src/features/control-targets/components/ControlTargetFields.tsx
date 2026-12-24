import { useId, type ReactNode } from 'react';
import {
  compareOps,
  dayNames,
  type CompareOp,
  type ControlTargetCatalog,
} from '../model/control-target';
import type { AlarmLevel } from '@/features/equipment';
import { alarmLevels } from '@/features/alarms';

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

export function CompareFields({
  catalog,
  pointId,
  op,
  value,
  value2,
  againstPoint = false,
  children,
  onChange,
}: {
  catalog: ControlTargetCatalog;
  pointId: string;
  op: CompareOp;
  value: number | null;
  value2?: number | null;
  /** 比較對象為另一個點位：不顯示固定值，也不能選「在範圍內」 */
  againstPoint?: boolean;
  /** 排在比較方式與數值之間的欄位，例如比較對象 */
  children?: ReactNode;
  onChange: (next: {
    op: CompareOp;
    value: number | null;
    value2?: number | null;
  }) => void;
}) {
  const id = useId();
  const point = catalog.point(pointId);
  // 有狀態的點位只能比較等於或不等於
  const ops = point?.states
    ? compareOps.filter((item) => item.op === 'eq' || item.op === 'ne')
    : againstPoint
      ? compareOps.filter((item) => item.op !== 'between')
      : compareOps;
  return (
    <>
      <span className="rule-field">
        <label htmlFor={id}>比較</label>
        <select
          id={id}
          value={op}
          onChange={(event) =>
            onChange({ op: event.target.value as CompareOp, value, value2 })
          }
        >
          {ops.map((item) => (
            <option key={item.op} value={item.op}>
              {item.text}
            </option>
          ))}
        </select>
      </span>
      {children}
      {!againstPoint && (
        <ValueInput
          catalog={catalog}
          pointId={pointId}
          label={op === 'between' ? '下限' : '值'}
          value={value}
          onChange={(next) => onChange({ op, value: next, value2 })}
        />
      )}
      {!againstPoint && op === 'between' && (
        <ValueInput
          catalog={catalog}
          pointId={pointId}
          label="上限"
          value={value2}
          onChange={(next) => onChange({ op, value, value2: next })}
        />
      )}
    </>
  );
}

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

export function TimeFields({
  days,
  from,
  to,
  onChange,
}: {
  days: readonly number[];
  from: string;
  to: string;
  onChange: (next: {
    days: readonly number[];
    from: string;
    to: string;
  }) => void;
}) {
  const id = useId();
  return (
    <>
      <fieldset className="rule-days">
        <legend>星期</legend>
        {[1, 2, 3, 4, 5, 6, 0].map((day) => (
          <label key={day}>
            <input
              type="checkbox"
              checked={days.includes(day)}
              onChange={(event) =>
                onChange({
                  days: event.target.checked
                    ? [...days, day]
                    : days.filter((item) => item !== day),
                  from,
                  to,
                })
              }
            />
            {dayNames[day]}
          </label>
        ))}
      </fieldset>
      <span className="rule-field rule-field--labeled">
        <label htmlFor={`${id}-from`}>從</label>
        <input
          id={`${id}-from`}
          type="time"
          value={from}
          onChange={(event) => onChange({ days, from: event.target.value, to })}
        />
      </span>
      <span className="rule-field rule-field--labeled">
        <label htmlFor={`${id}-to`}>到</label>
        <input
          id={`${id}-to`}
          type="time"
          value={to}
          onChange={(event) => onChange({ days, from, to: event.target.value })}
        />
      </span>
      {from > to && <small className="hint">跨午夜：到隔天 {to}</small>}
    </>
  );
}

export function SecondsInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (seconds: number) => void;
}) {
  const id = useId();
  return (
    <span className="rule-field rule-field--labeled">
      <label htmlFor={id}>{label}</label>
      <span className="rule-field__inline">
        <input
          id={id}
          type="number"
          min={0}
          step={1}
          value={value}
          onChange={(event) =>
            onChange(Math.max(0, Number(event.target.value) || 0))
          }
        />
        秒
      </span>
    </span>
  );
}

export type ActionValue = {
  pointId: string;
  arming: boolean;
  onTrue: number | null;
  onFalse: number | null;
};

/** 控制對象與成立時、解除時的寫入值。 */
export function ActionFields({
  catalog,
  action,
  onChange,
}: {
  catalog: ControlTargetCatalog;
  action: ActionValue;
  onChange: (next: ActionValue) => void;
}) {
  const id = useId();
  const targets = catalog.points.flatMap((point) => [
    ...(point.writable
      ? [{ key: JSON.stringify([point.id, false]), label: point.label }]
      : []),
    ...(point.arming
      ? [
          {
            key: JSON.stringify([point.id, true]),
            label: `${point.label} 警報開關`,
          },
        ]
      : []),
  ]);
  return (
    <>
      <span className="rule-field">
        <label htmlFor={id}>控制對象</label>
        <select
          id={id}
          value={
            action.pointId
              ? JSON.stringify([action.pointId, action.arming])
              : ''
          }
          onChange={(event) => {
            if (!event.target.value)
              return onChange({ ...action, pointId: '', arming: false });
            const [pointId, arming] = JSON.parse(event.target.value) as [
              string,
              boolean,
            ];
            onChange({ pointId, arming, onTrue: null, onFalse: null });
          }}
        >
          <option value="">請選擇</option>
          {targets.map((target) => (
            <option key={target.key} value={target.key}>
              {target.label}
            </option>
          ))}
        </select>
      </span>
      {action.pointId && (
        <>
          <ValueInput
            catalog={catalog}
            pointId={action.pointId}
            arming={action.arming}
            allowNone
            label="成立時"
            value={action.onTrue}
            onChange={(onTrue) => onChange({ ...action, onTrue })}
          />
          <ValueInput
            catalog={catalog}
            pointId={action.pointId}
            arming={action.arming}
            allowNone
            label="解除時"
            value={action.onFalse}
            onChange={(onFalse) => onChange({ ...action, onFalse })}
          />
        </>
      )}
    </>
  );
}

export type NoticeValue = { level: AlarmLevel | null; text: string };

/** 警報／紀錄：產生某等級的警報（標示由連動觸發），或只寫入操作紀錄。 */
export function NoticeFields({
  value,
  onChange,
}: {
  value: NoticeValue;
  onChange: (next: NoticeValue) => void;
}) {
  const id = useId();
  return (
    <>
      <span className="rule-field">
        <label htmlFor={`${id}-level`}>方式</label>
        <select
          id={`${id}-level`}
          value={value.level ?? ''}
          onChange={(event) =>
            onChange({
              ...value,
              level: (event.target.value || null) as AlarmLevel | null,
            })
          }
        >
          {alarmLevels.map((level) => (
            <option key={level} value={level}>
              產生{level}警報
            </option>
          ))}
          <option value="">只寫操作紀錄</option>
        </select>
      </span>
      <span className="rule-field rule-field--labeled rule-field--grow">
        <label htmlFor={`${id}-text`}>說明</label>
        <input
          id={`${id}-text`}
          value={value.text}
          placeholder="例如：3F 火警，空調已停止"
          onChange={(event) => onChange({ ...value, text: event.target.value })}
        />
      </span>
    </>
  );
}
