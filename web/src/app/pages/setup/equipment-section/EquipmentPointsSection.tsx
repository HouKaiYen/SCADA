import type { ReactNode } from 'react';
import type { ModbusConnection } from '@/features/communication';
import {
  energySubsystem,
  LightingSlots,
  MeterFields,
  pointRows,
  slotPoint,
  withSlots,
  type Equipment,
  type EquipmentData,
  equipmentIconFor,
} from '@/features/equipment';
import { PointTable } from './PointTable';
import type { EquipmentSelection } from './use-equipment-selection';
import type { usePointBinding } from './use-point-binding';

/** 照明設備的「其他點位」收合在功能格下方；其他子系統直接顯示。 */
function OtherPoints({
  grouped,
  count,
  children,
}: {
  grouped: boolean;
  count: number;
  children: ReactNode;
}) {
  if (!grouped) return <>{children}</>;
  return (
    <details className="other-points" open={count > 0}>
      <summary>其他點位（{count}）：例如故障、過載警報</summary>
      {children}
    </details>
  );
}

/** 設備底下的點位：表計設定、照明功能格、點位表與綁定按鈕。 */
export function EquipmentPointsSection({
  equipment,
  data,
  connections,
  selection,
  binding,
  onChange,
  onUpdate,
}: {
  equipment: Equipment;
  data: EquipmentData;
  connections: readonly ModbusConnection[];
  selection: EquipmentSelection;
  binding: ReturnType<typeof usePointBinding>;
  onChange: (next: EquipmentData) => void;
  onUpdate: (values: Partial<Equipment>) => void;
}) {
  const isMeter = equipment.subsystemId === energySubsystem;
  const isLighting = equipment.subsystemId === 'lighting';
  const points = data.points.filter(
    (item) => item.equipmentId === equipment.id,
  );
  // 照明設備的四個功能格各綁一個點位，不再列在「其他點位」
  const slotPointIds = new Set(
    isLighting
      ? (['switch', 'status', 'dimmer', 'colorTemp'] as const).flatMap(
          (slot) => {
            const bound = slotPoint(withSlots(equipment, points), points, slot);
            return bound ? [bound.id] : [];
          },
        )
      : [],
  );
  const rows = pointRows(equipment, points).filter(
    (row) => !(row.point && slotPointIds.has(row.point.id)),
  );

  return (
    <div className="detail-points">
      {isMeter && (
        <MeterFields
          equipment={equipment}
          data={data}
          onChange={(meter) =>
            onUpdate({
              meter,
              icon: equipmentIconFor(equipment.subsystemId, meter.kind),
            })
          }
        />
      )}
      {isLighting && (
        <LightingSlots
          equipment={equipment}
          data={data}
          selectedPointId={selection.selectedPoint}
          message={selection.slotMessage}
          onBind={(slot) => {
            selection.setSlotMessage(undefined);
            selection.startPicking({ mode: 'slot', slot });
          }}
          onUnbind={binding.clearSlot}
          onSelect={selection.openPoint}
          onChange={onUpdate}
        />
      )}
      <OtherPoints grouped={isLighting} count={rows.length}>
        <PointTable
          equipment={equipment}
          data={data}
          rows={rows}
          connections={connections}
          selectedPoint={selection.selectedPoint}
          onOpen={selection.openPoint}
          onChange={onChange}
          onToggleItem={binding.toggleItem}
          onRemove={binding.remove}
        />

        <div className="bind-point">
          <button
            type="button"
            className="link-button add-point-button"
            disabled={selection.picking?.mode === 'add'}
            onClick={() => selection.startPicking({ mode: 'add' })}
          >
            ＋ 綁定點位
          </button>

          <span className="hint">
            從 ② 建好的通訊位址或 BACnet 物件挑選，綁定為此設備的點位。
          </span>
        </div>
      </OtherPoints>
    </div>
  );
}
