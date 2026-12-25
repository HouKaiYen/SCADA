import { useId } from 'react';
import type { ControlTargetCatalog } from '../model/control-target';
import { ValueInput } from './ValueInput';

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
