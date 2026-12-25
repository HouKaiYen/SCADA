import { useState } from 'react';
import type { EquipmentData, LightingSlot } from '@/features/equipment';

export type Picking =
  | { mode: 'add' }
  | { mode: 'replace'; pointId: string }
  /** 為照明設備的功能格綁定位址；格子已有點位時為更換位址 */
  | { mode: 'slot'; slot: LightingSlot };

/** 目前開啟的設備、點位與位址挑選狀態。 */
export function useEquipmentSelection(
  data: EquipmentData,
  initialEquipment?: string,
  initialPoint?: string,
) {
  const [selected, setSelected] = useState<string | undefined>(
    () =>
      (
        data.equipment.find((item) => item.id === initialEquipment) ??
        data.equipment[0]
      )?.id,
  );
  const [selectedPoint, setSelectedPoint] = useState(initialPoint);
  const [picking, setPicking] = useState<Picking>();
  const [slotMessage, setSlotMessage] = useState<string>();

  function selectEquipment(id: string | undefined) {
    setSelected(id);
    setSelectedPoint(undefined);
    setPicking(undefined);
    setSlotMessage(undefined);
  }

  /** 開啟點位設定，同時結束位址挑選。 */
  function openPoint(id: string) {
    setSelectedPoint(id);
    setPicking(undefined);
  }

  /** 開始挑選新點位或功能格的位址。 */
  function startPicking(next: Picking) {
    setPicking(next);
    setSelectedPoint(undefined);
  }

  return {
    selected,
    selectedPoint,
    setSelectedPoint,
    picking,
    setPicking,
    slotMessage,
    setSlotMessage,
    selectEquipment,
    openPoint,
    startPicking,
  };
}

export type EquipmentSelection = ReturnType<typeof useEquipmentSelection>;
