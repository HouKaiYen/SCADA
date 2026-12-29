import { useId } from 'react';
import { siteInfo } from '@/features/equipment';
import {
  pickPoint,
  type PickedPoint,
  type RecordedPoint,
} from '../model/value-records';

export type PointFieldsProps = {
  points: readonly RecordedPoint[];
  picked: PickedPoint;
  onPick: (next: PickedPoint) => void;
};

/** 子系統、設備、數值三個選單。 */
export function ValuePointFields({ points, picked, onPick }: PointFieldsProps) {
  const id = useId();
  const { equipment, equipmentId, choices, point } = pickPoint(points, picked);
  const subsystems = siteInfo().enabledSubsystems.filter((item) =>
    points.some(({ subsystemId }) => subsystemId === item.id),
  );

  return (
    <>
      {subsystems.length > 1 && (
        <span className="rule-field">
          <label htmlFor={`${id}-subsystem`}>子系統</label>
          <select
            id={`${id}-subsystem`}
            value={picked.subsystem ?? ''}
            onChange={(event) =>
              onPick({ subsystem: event.target.value || undefined })
            }
          >
            <option value="">全部</option>
            {subsystems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </span>
      )}
      <span className="rule-field">
        <label htmlFor={`${id}-equipment`}>設備</label>
        <select
          id={`${id}-equipment`}
          value={equipmentId}
          onChange={(event) =>
            onPick({
              subsystem: picked.subsystem,
              equipment: event.target.value,
            })
          }
        >
          {equipment.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </span>
      <span className="rule-field">
        <label htmlFor={`${id}-point`}>數值</label>
        <select
          id={`${id}-point`}
          value={point.id}
          onChange={(event) =>
            onPick({
              ...picked,
              equipment: equipmentId,
              point: event.target.value,
            })
          }
        >
          {choices.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </span>
    </>
  );
}
