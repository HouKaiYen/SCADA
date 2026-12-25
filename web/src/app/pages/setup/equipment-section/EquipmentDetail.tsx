import type { ModbusConnection } from '@/features/communication';
import {
  energySubsystem,
  EquipmentPagesField,
  type Equipment,
  type EquipmentData,
} from '@/features/equipment';
import type { useBoardPlacement } from '@/features/point-board';
import { pointLinks } from '../point-links';
import { EquipmentDisplayFields } from './EquipmentDisplayFields';
import { EquipmentHeadFields } from './EquipmentHeadFields';
import { EquipmentLivePreview } from './EquipmentLivePreview';
import { EquipmentPointsSection } from './EquipmentPointsSection';
import { updatedEquipmentData } from './equipment-update';
import type { EquipmentSelection } from './use-equipment-selection';
import type { usePointBinding } from './use-point-binding';

/** 中間的設備內容：設備欄位、點位與預覽。 */
export function EquipmentDetail({
  equipment,
  data,
  connections,
  selection,
  binding,
  boardPlacement,
  onChange,
  onRemove,
  onCopy,
}: {
  equipment: Equipment;
  data: EquipmentData;
  connections: readonly ModbusConnection[];
  selection: EquipmentSelection;
  binding: ReturnType<typeof usePointBinding>;
  boardPlacement: ReturnType<typeof useBoardPlacement>;
  onChange: (next: EquipmentData) => void;
  onRemove: () => void;
  onCopy: () => void;
}) {
  const points = data.points.filter(
    (item) => item.equipmentId === equipment.id,
  );
  const update = (values: Partial<Equipment>) =>
    onChange(updatedEquipmentData(data, equipment, values));

  return (
    <>
      <div className="equipment-summary">
        <EquipmentHeadFields
          equipment={equipment}
          onUpdate={update}
          onRemove={onRemove}
          onCopy={onCopy}
        />

        {equipment.subsystemId !== energySubsystem && (
          <EquipmentDisplayFields
            equipment={equipment}
            points={points}
            onUpdate={update}
          />
        )}
        <EquipmentPagesField
          key={equipment.id}
          equipment={equipment}
          onPlacementsChange={(placements) => update({ placements })}
          boardPlacement={boardPlacement}
        />
        {pointLinks.alarmTargetField({ equipment, data, onChange })}
      </div>

      <div className="detail-main">
        <EquipmentPointsSection
          equipment={equipment}
          data={data}
          connections={connections}
          selection={selection}
          binding={binding}
          onChange={onChange}
          onUpdate={update}
        />
        <EquipmentLivePreview
          equipment={equipment}
          data={data}
          onUpdate={update}
        />
      </div>
    </>
  );
}
