import { releasablePoints } from '@/features/equipment/api/equipment-store';
import type { Equipment, Point } from '@/features/equipment/model/equipment';
import type { PointLinks } from '@/features/equipment/model/point-links';
import { ArmingControl } from './ArmingControl';
import type { ControlContext } from './control-context';
import { PointControl } from './PointControl';
import { nameOrUnnamed } from '@/shared/lib';

/** 監控卡片的控制區：警報開關在前，接著各控制點位與交還自動控制。 */
export function DeviceControls({
  equipment,
  armingPoints,
  controlPoints,
  canControl,
  canArm,
  armingControl,
  onArm,
  controlSummary,
  context,
}: {
  equipment: Equipment;
  armingPoints: readonly Point[];
  controlPoints: readonly Point[];
  /** 沒有權限的控制照樣顯示，但反灰不能操作 */
  canControl: (point: Point) => boolean;
  canArm: boolean;
  armingControl?: boolean;
  onArm?: (pointId: string, armed: boolean) => void;
  controlSummary: PointLinks['controlSummary'];
  context: ControlContext;
}) {
  const { commands } = context;
  return (
    <>
      {armingPoints.map((point) => (
        <div key={`arm-${point.id}`} className="device-control-group">
          <ArmingControl
            point={point}
            canArm={canArm}
            armingControl={armingControl}
            onToggle={(armed) =>
              armingControl
                ? commands.requestArming(equipment, point, armed)
                : onArm?.(point.id, armed)
            }
            context={context}
          />
          {controlSummary(point.id, true)}
        </div>
      ))}
      {controlPoints.map((point) => (
        <div key={`ctl-${point.id}`} className="device-control-group">
          <fieldset
            className="device-control-lock"
            disabled={!canControl(point)}
            title={canControl(point) ? undefined : '目前帳號沒有控制權限'}
          >
            <PointControl point={point} context={context} />
            {armingControl && releasablePoints.has(point.id) && (
              <div className="device-control">
                <button
                  type="button"
                  aria-label={`${nameOrUnnamed(point.pointName)} 交還設備自動控制`}
                  onClick={() => commands.requestRelease(equipment, point)}
                >
                  交還設備自動控制
                </button>
                <span className="device-control__feedback">
                  按下交還前，設備自己的排程不會生效
                </span>
              </div>
            )}
          </fieldset>
          {controlSummary(point.id, false)}
        </div>
      ))}
    </>
  );
}
