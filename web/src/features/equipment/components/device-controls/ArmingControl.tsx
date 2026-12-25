import { ControlSwitch } from '@/shared/floor-plan';
import { armingStates } from '@/features/equipment/api/equipment-store';
import { armingText } from '@/features/equipment/model/arming';
import { rangeLabel, type Point } from '@/features/equipment/model/equipment';
import type { ControlContext } from './control-context';

/** 點位的警報開關；沒有切換權限時只顯示狀態。 */
export function ArmingControl({
  point,
  canArm,
  armingControl,
  onToggle,
  context: { data, readings },
}: {
  point: Point;
  canArm: boolean;
  /** 監控畫面：顯示伺服器的開關狀態 */
  armingControl?: boolean;
  onToggle: (armed: boolean) => void;
  context: ControlContext;
}) {
  const label = point.pointName || '（未命名）';
  const armed = readings.armedOf(point);
  const state = armingStates[point.id];
  const unknown = armingControl && !state;
  return (
    <div className="device-control">
      {canArm ? (
        <ControlSwitch
          label={`${label} ${rangeLabel(point, data)} 警報開關`}
          on={armed}
          onToggle={() => onToggle(!armed)}
          onText="警報開啟"
          offText="警報關閉"
          disabled={unknown}
          text={unknown ? '狀態未知' : undefined}
        />
      ) : (
        <strong>
          {unknown ? '狀態未知' : armed ? '警報開啟' : '警報關閉'}
        </strong>
      )}
      <span className="device-control__feedback">{label}</span>
      {armingControl && (
        <span className="device-control__feedback">{armingText(state)}</span>
      )}
    </div>
  );
}
