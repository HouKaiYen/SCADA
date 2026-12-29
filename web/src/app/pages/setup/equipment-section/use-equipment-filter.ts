import { useState } from 'react';
import { siteInfo, type EquipmentData } from '@/features/equipment';

/** 設備清單依子系統與頁面篩選。 */
export function useEquipmentFilter(data: EquipmentData) {
  const site = siteInfo();
  const [subsystemFilter, setSubsystemFilter] = useState('all');
  const [floorFilter, setFloorFilter] = useState('all');

  return {
    subsystemFilter,
    floorFilter,
    setFloorFilter,
    selectSubsystem(id: string) {
      setSubsystemFilter(id);
      setFloorFilter('all');
    },
    filterFloors:
      subsystemFilter === 'all'
        ? site.homePages
        : site.homePagesOf(subsystemFilter),
    equipmentList: data.equipment.filter(
      (item) =>
        (subsystemFilter === 'all' || item.subsystemId === subsystemFilter) &&
        (floorFilter === 'all' || item.pageId === floorFilter),
    ),
  };
}

export type EquipmentFilter = ReturnType<typeof useEquipmentFilter>;
