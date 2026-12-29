import { hasPages } from '@/features/subsystems';
import { equipmentPlace, refreshAlarmTexts } from './alarm-defaults';
import { type Equipment, type EquipmentData, type Point } from './equipment';
import { equipmentIconFor } from './icons';
import { siteInfo } from './point-shared';
import { hasOnOff } from './simulation';

/** 新增設備對話框填的欄位，加上代號與預設圖示。 */
export const newEquipment = (
  id: string,
  values: Omit<Equipment, 'id' | 'icon'>,
): Equipment => ({
  id,
  ...values,
  icon: equipmentIconFor(values.subsystemId, values.meter?.kind),
});

/** 同一子系統同一頁面不可同名、不分大小寫，與伺服器的規則相同。 */
export const isNameTaken = (
  equipment: readonly Equipment[],
  {
    name,
    subsystemId,
    pageId,
  }: Pick<Equipment, 'name' | 'subsystemId' | 'pageId'>,
) =>
  equipment.some(
    (item) =>
      item.subsystemId === subsystemId &&
      (item.pageId || '') === pageId &&
      item.name.toLowerCase() === name.trim().toLowerCase(),
  );

/** 可當設備狀態點的點位：唯讀，且是組合位元或有開關兩態。 */
export const runPointCandidates = (points: readonly Point[]) =>
  points.filter(
    (point) =>
      !point.writable && (point.decode.kind === 'bitCombo' || hasOnOff(point)),
  );

/** 換子系統時改到該子系統的第一個首頁頁面；不分頁的子系統清空頁面。 */
export const subsystemChange = (
  equipment: Equipment,
  subsystemId: string,
  homePagesOf: (subsystemId: string) => readonly { readonly id: string }[],
): Pick<Equipment, 'subsystemId' | 'pageId'> => ({
  subsystemId,
  pageId: hasPages(subsystemId)
    ? (homePagesOf(subsystemId)[0]?.id ?? equipment.pageId)
    : '',
});

/** 套用設備欄位的修改；仍為預設值的警報文字跟著設備名稱與頁面更新。 */
export function updatedEquipmentData(
  data: EquipmentData,
  equipment: Equipment,
  values: Partial<Equipment>,
): EquipmentData {
  const site = siteInfo();
  const next = { ...equipment, ...values };
  const refreshed = refreshAlarmTexts(
    data.points.filter((item) => item.equipmentId === equipment.id),
    equipmentPlace(equipment, site.pageName),
    equipmentPlace(next, site.pageName),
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
