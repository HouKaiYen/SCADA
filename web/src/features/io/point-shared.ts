import { loadSiteConfig } from '@/features/site/site-floor-store';
import { isBoardPage } from '@/features/site/site-floors';
import {
  isConfigured,
  subsystems,
} from '@/features/subsystems/preview-subsystems';
import { orderedSubsystems } from '@/features/subsystems/subsystem-order';
import type { PlaceInfo } from './alarm-defaults';
import { bacnetDecode } from './bacnet';
import { isBacnetArea } from './bacnet-objects';
import {
  defaultNumber,
  isBitArea,
  type AlarmLevel,
  type Area,
  type Decode,
  type Equipment,
  type IoData,
} from './io';

export const levels: AlarmLevel[] = ['重大', '一般', '提示'];

export const decodeKinds: { kind: Decode['kind']; label: string }[] = [
  { kind: 'number', label: '數值' },
  { kind: 'registerBit', label: '暫存器位元' },
  { kind: 'codeMap', label: '代碼對照' },
  { kind: 'bitField', label: '位元欄位（多個位元）' },
];

export function emptyDecode(kind: Decode['kind']): Decode {
  if (kind === 'number') return defaultNumber;
  if (kind === 'analog') return { kind, decimals: 1 };
  if (kind === 'registerBit') return { kind, bit: 0 };
  if (kind === 'codeMap') return { kind, codes: [{ code: '0', text: '' }] };
  if (kind === 'bitField') return { kind, startBit: 0, length: 2, codes: [] };
  return { kind: 'bit' };
}

/** 綁定位址時的解碼：暫存器依選擇的方式，位元位址與 BACnet 物件由位址決定。 */
export function decodeFor(area: Area, kind: Decode['kind']): Decode {
  if (isBacnetArea(area)) return bacnetDecode(area);
  return emptyDecode(isBitArea(area) ? 'bit' : kind);
}

/** 案場資訊：已啟用的子系統、各子系統配置的頁面。 */
export function siteInfo() {
  const config = loadSiteConfig(subsystems.map((item) => item.id));
  // 點位總表不放設備
  const pages = config.floors.filter((floor) => !isBoardPage(floor));
  // 能源管理的設備不指定頁面（id 為空），不顯示頁面名稱
  const floorName = (id: string) =>
    id === ''
      ? ''
      : (config.floors.find((item) => item.id === id)?.name ?? '未指定頁面');
  const subsystemName = (id: string) =>
    subsystems.find((item) => item.id === id)?.name ?? id;
  return {
    floors: pages,
    enabledSubsystems: orderedSubsystems().filter((item) =>
      isConfigured(item.id),
    ),
    /** 子系統配置的頁面（清單由下到上） */
    floorsOf: (subsystemId: string) =>
      pages.filter((floor) =>
        (config.subsystemFloors[subsystemId] ?? []).includes(floor.id),
      ),
    floorName,
    subsystemName,
    label: (equipment: Equipment) =>
      [
        subsystemName(equipment.subsystemId),
        floorName(equipment.floorId),
        equipment.name,
      ]
        .filter(Boolean)
        .join('｜'),
  };
}

/** 設備的位置與名稱，用於警報文字。 */
export const placeOf =
  (data: IoData, site: ReturnType<typeof siteInfo>) =>
  (equipmentId: string): PlaceInfo => {
    const equipment = data.equipment.find(({ id }) => id === equipmentId);
    return {
      floor: site.floorName(equipment?.floorId ?? ''),
      subsystemId: equipment?.subsystemId ?? '',
      equipmentName: equipment?.name ?? '',
    };
  };
