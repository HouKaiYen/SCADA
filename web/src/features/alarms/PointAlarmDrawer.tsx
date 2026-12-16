import { useEffect } from 'react';
import { ControlSummary } from '@/features/control-history/ControlSummary';
import { pointUsage, usageText } from '@/features/control-usage/point-usage';
import {
  rangeLabel,
  type EquipmentData,
  type PointLinks,
  PointAlarmFields,
} from '@/features/equipment';
import { AlarmTargetField } from '@/features/point-board/AlarmTargetField';

const links: PointLinks = {
  usageWarning: (pointId, kind, action) =>
    usageText(pointUsage(pointId, kind), action),
  controlSummary: (pointId, arming) => (
    <ControlSummary pointId={pointId} arming={arming} previewNote />
  ),
  alarmTargetField: (props) => <AlarmTargetField {...props} />,
};

/**
 * 「警報」步驟的點位側邊欄：直接修改點位的警報設定，不離開這一步。
 * 通訊位址、解碼等其他設定仍在「設備與點位」。
 */
export function PointAlarmDrawer({
  data,
  pointId,
  pointHref,
  onOpenPoint,
  onChange,
  onClose,
}: {
  data: EquipmentData;
  pointId: string;
  pointHref: (equipmentId: string, pointId: string) => string;
  onOpenPoint: (equipmentId: string, pointId: string) => void;
  onChange: (next: EquipmentData) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  const point = data.points.find(({ id }) => id === pointId);
  const equipment = data.equipment.find(({ id }) => id === point?.equipmentId);
  if (!point || !equipment) return null;
  const address = data.addresses.find(({ id }) => id === point.addressId);
  const moduleName = data.modules.find(
    ({ id }) => id === address?.moduleId,
  )?.name;
  const name = point.pointName || '（未命名）';

  return (
    <aside
      className="panel alarm-drawer"
      aria-label={`${equipment.name} ${name} 警報設定`}
    >
      <div className="alarm-drawer__head">
        <div>
          <h3>
            {equipment.name}／{name}
          </h3>
          <small>
            {moduleName && `${moduleName}｜`}
            {rangeLabel(point, data)}
          </small>
        </div>
        <button type="button" onClick={onClose}>
          關閉
        </button>
      </div>
      <div className="point-editor">
        <PointAlarmFields
          point={point}
          data={data}
          onChange={onChange}
          links={links}
        />
        {/* 設備的預設目標也可在這裡改，與「設備與點位」相同 */}
        <AlarmTargetField
          equipment={equipment}
          data={data}
          onChange={onChange}
        />
      </div>
      <a
        href={pointHref(equipment.id, point.id)}
        onClick={(event) => {
          event.preventDefault();
          onOpenPoint(equipment.id, point.id);
        }}
      >
        通訊位址、解碼等其他設定：在設備與點位中開啟 →
      </a>
    </aside>
  );
}
