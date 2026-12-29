import {
  defaultEquipmentIcon,
  IconPicker,
  runPointCandidates,
  type Equipment,
  type Point,
} from '@/features/equipment';
import { nameOrUnnamed } from '@/shared/lib';

/** 設備在監控畫面的顯示方式：圖示與狀態點位。 */
export function EquipmentDisplayFields({
  equipment,
  points,
  onUpdate,
}: {
  equipment: Equipment;
  points: readonly Point[];
  onUpdate: (values: Partial<Equipment>) => void;
}) {
  return (
    <>
      <IconPicker
        label="設備圖示"
        value={equipment.icon}
        fallback={defaultEquipmentIcon(equipment.subsystemId)}
        onChange={(icon) => onUpdate({ icon })}
      />
      {equipment.subsystemId !== 'lighting' && (
        <label className="equipment-summary__state">
          狀態點位
          <select
            value={equipment.runPointId ?? ''}
            onChange={(event) =>
              onUpdate({ runPointId: event.target.value || undefined })
            }
          >
            <option value="">（無，圖示固定顯示停止）</option>
            {runPointCandidates(points).map((item) => (
              <option key={item.id} value={item.id}>
                {nameOrUnnamed(item.pointName)}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
