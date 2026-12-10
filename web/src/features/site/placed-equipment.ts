import type { SubsystemFloors } from './site-floors';

export type PlacedEquipment = {
  readonly id: string;
  readonly name: string;
  readonly subsystemId: string;
  readonly floorId: string;
};

export type Placement = {
  readonly enabled: Readonly<Record<string, boolean>>;
  readonly subsystemFloors: SubsystemFloors;
};

export type Displaced<T extends PlacedEquipment = PlacedEquipment> = {
  readonly equipment: T;
  /** 停用子系統，或取消子系統的頁面 */
  readonly reason: 'subsystem' | 'floor';
};

/**
 * 列出會因這次變更失去子系統或頁面的設備。
 * 只比對與已儲存設定的差異，原本就不符的設備不會擋住其他變更。
 */
export function displacedEquipment<T extends PlacedEquipment>(
  equipment: readonly T[],
  saved: Placement,
  next: Placement,
): Displaced<T>[] {
  const hasFloor = (placement: Placement, item: T) =>
    (placement.subsystemFloors[item.subsystemId] ?? []).includes(item.floorId);
  return equipment.flatMap((item): Displaced<T>[] => {
    if (saved.enabled[item.subsystemId] && !next.enabled[item.subsystemId])
      return [{ equipment: item, reason: 'subsystem' }];
    if (hasFloor(saved, item) && !hasFloor(next, item))
      return [{ equipment: item, reason: 'floor' }];
    return [];
  });
}
