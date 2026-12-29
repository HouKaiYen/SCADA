import type { ReactNode } from 'react';
import { MeterPreview } from '@/features/energy';
import {
  energySubsystem,
  EquipmentPreview,
  useEquipmentReadings,
  type Equipment,
  type EquipmentData,
} from '@/features/equipment';
import { LightingEquipmentPreview } from '@/features/lighting';
import { pointLinks } from '../point-links';

/** 持續接收設備的實際讀值，只重新繪製內含的預覽，不影響正在編輯的欄位。 */
function LiveReadings({
  equipment,
  children,
}: {
  equipment: Equipment;
  children: () => ReactNode;
}) {
  useEquipmentReadings(equipment);
  return <>{children()}</>;
}

/** 依子系統顯示設備的監控畫面預覽。 */
export function EquipmentLivePreview({
  equipment,
  data,
  onUpdate,
}: {
  equipment: Equipment;
  data: EquipmentData;
  onUpdate: (values: Partial<Equipment>) => void;
}) {
  return (
    <LiveReadings equipment={equipment}>
      {() =>
        equipment.subsystemId === energySubsystem ? (
          <MeterPreview equipment={equipment} data={data} />
        ) : equipment.subsystemId === 'lighting' ? (
          <LightingEquipmentPreview
            key={equipment.id}
            equipment={equipment}
            data={data}
          />
        ) : (
          <EquipmentPreview
            equipment={equipment}
            data={data}
            onArrange={(cardRows) => onUpdate({ cardRows })}
            controlSummary={pointLinks.controlSummary}
          />
        )
      }
    </LiveReadings>
  );
}
