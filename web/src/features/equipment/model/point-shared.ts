import { currentSiteConfig, isBoardPage } from '@/features/site';
import {
  isConfigured,
  subsystems,
  orderedSubsystems,
} from '@/features/subsystems';
import type { PlaceInfo } from './alarm-defaults';
import { bacnetDecode } from './bacnet-decode';
import { indexById } from './equipment-index';
import { isBacnetArea, isBitArea, type Area } from '@/features/communication';
import { defaultNumber } from './point-draft';
import {
  type AlarmLevel,
  type Decoding,
  type Equipment,
  type EquipmentData,
} from './equipment';

export const levels: AlarmLevel[] = ['重大', '一般', '提示'];

export const decodeKinds: { kind: Decoding['kind']; label: string }[] = [
  { kind: 'number', label: '數值' },
  { kind: 'registerBit', label: '暫存器位元' },
  { kind: 'codeMap', label: '代碼對照' },
  { kind: 'bitField', label: '位元欄位（多個位元）' },
];

export function emptyDecode(kind: Decoding['kind']): Decoding {
  if (kind === 'number') return defaultNumber;
  if (kind === 'analog') return { kind, decimals: 1 };
  if (kind === 'registerBit') return { kind, bit: 0 };
  if (kind === 'codeMap') return { kind, codes: [{ code: '0', text: '' }] };
  if (kind === 'bitField') return { kind, startBit: 0, length: 2, codes: [] };
  return { kind: 'bit' };
}

/** 綁定位址時的解碼：暫存器依選擇的方式，位元位址與 BACnet 物件由位址決定。 */
export function decodeFor(area: Area, kind: Decoding['kind']): Decoding {
  if (isBacnetArea(area)) return bacnetDecode(area);
  return emptyDecode(isBitArea(area) ? 'bit' : kind);
}

/** 案場資訊：已啟用的子系統、各子系統配置的頁面。 */
export function siteInfo() {
  const config = currentSiteConfig();
  // 平面圖頁：放設備標記用
  const pages = config.pages.filter((floor) => !isBoardPage(floor));
  // 能源管理的設備不指定頁面（id 為空），不顯示頁面名稱
  const pageName = (id: string) =>
    id === ''
      ? ''
      : (config.pages.find((item) => item.id === id)?.name ?? '未指定頁面');
  const subsystemName = (id: string) =>
    subsystems.find((item) => item.id === id)?.name ?? id;
  const linked = (subsystemId: string, floor: { id: string }) =>
    (config.subsystemPages[subsystemId] ?? []).includes(floor.id);
  return {
    isEnabled: isConfigured,
    pages: pages,
    /** 可作為設備所在頁面的頁面：含點位總表 */
    homePages: config.pages,
    /** 子系統可選的所在頁面，平面圖頁排在點位總表前面 */
    homePagesOf: (subsystemId: string) =>
      [...pages, ...config.pages.filter(isBoardPage)].filter((floor) =>
        linked(subsystemId, floor),
      ),
    enabledSubsystems: orderedSubsystems().filter((item) =>
      isConfigured(item.id),
    ),
    /** 子系統配置的頁面（清單由下到上） */
    pagesOf: (subsystemId: string) =>
      pages.filter((floor) => linked(subsystemId, floor)),
    pageName,
    subsystemName,
    label: (equipment: Equipment) =>
      [
        subsystemName(equipment.subsystemId),
        pageName(equipment.pageId),
        equipment.name,
      ]
        .filter(Boolean)
        .join('｜'),
  };
}

/** 設備的位置與名稱，用於警報文字。 */
export const placeOf =
  (data: EquipmentData, site: ReturnType<typeof siteInfo>) =>
  (equipmentId: string): PlaceInfo => {
    const equipment = indexById(data.equipment).get(equipmentId);
    return {
      floor: site.pageName(equipment?.pageId ?? ''),
      subsystemId: equipment?.subsystemId ?? '',
      equipmentName: equipment?.name ?? '',
    };
  };
