import {
  refreshAlarmTexts,
  siteInfo,
  type Equipment,
  type EquipmentData,
} from '@/features/equipment';

/** 套用設備欄位的修改；仍為預設值的警報文字跟著設備名稱與頁面更新。 */
export function updatedEquipmentData(
  data: EquipmentData,
  equipment: Equipment,
  values: Partial<Equipment>,
): EquipmentData {
  const site = siteInfo();
  const next = { ...equipment, ...values };
  const placeOf = (item: Equipment) => ({
    floor: site.pageName(item.pageId),
    subsystemId: item.subsystemId,
    equipmentName: item.name,
  });
  const refreshed = refreshAlarmTexts(
    data.points.filter((item) => item.equipmentId === equipment.id),
    placeOf(equipment),
    placeOf(next),
  );
  return {
    ...data,
    equipment: data.equipment.map((item) =>
      item.id === equipment.id ? next : item,
    ),
    points: data.points.map(
      (item) => refreshed.find((point) => point.id === item.id) ?? item,
    ),
  };
}
