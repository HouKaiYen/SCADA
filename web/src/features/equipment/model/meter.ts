import { defaultNumber, newPoint, replaceAddress } from './point-draft';
import { pointsOnAddress, removePoint, sourceUsers } from './point-usage';
import {
  type Equipment,
  type EquipmentData,
  type Point,
  type MeterItemKey,
  type MeterKind,
} from './equipment';
import {
  isRegister,
  sortAddresses,
  type Address,
  type RegisterFormat,
} from '@/features/communication';
import { decodeFor } from './point-shared';

export const energySubsystem = 'energy';

export type MeterItem = {
  readonly key: MeterItemKey;
  readonly label: string;
  readonly unit: string;
  /** 能源管理卡片顯示的小數位 */
  readonly digits: number;
};

export const meterItems: Record<MeterKind, readonly MeterItem[]> = {
  electric: [
    { key: 'voltage', label: '電壓', unit: 'V', digits: 1 },
    { key: 'current', label: '電流', unit: 'A', digits: 1 },
    { key: 'power', label: '功率', unit: 'kW', digits: 1 },
    { key: 'frequency', label: '頻率', unit: 'Hz', digits: 2 },
    { key: 'reactivePower', label: '虛功率', unit: 'kvar', digits: 1 },
    { key: 'powerFactor', label: '功率因數', unit: '', digits: 2 },
    { key: 'energy', label: '累計電量', unit: 'kWh', digits: 1 },
  ],
  water: [
    { key: 'flow', label: '瞬間流量', unit: 'm³/h', digits: 1 },
    { key: 'volume', label: '累計流量', unit: 'm³', digits: 1 },
  ],
};

export const meterKindNames: Record<MeterKind, string> = {
  electric: '電表',
  water: '水表',
};

/** 由其他子系統改為能源管理的設備尚未選類型，視為電表。 */
export const meterKindOf = (equipment: Equipment): MeterKind =>
  equipment.meter?.kind ?? 'electric';

export const meterPoint = (
  equipmentId: string,
  key: MeterItemKey,
  points: readonly Point[],
) =>
  points.find(
    (item) => item.equipmentId === equipmentId && item.meterItem === key,
  );

/** 勾選顯示的項目。 */
export function shownItems(equipment: Equipment): readonly MeterItem[] {
  const all = meterItems[meterKindOf(equipment)];
  const keys = equipment.meter?.items;
  return keys ? all.filter(({ key }) => keys.includes(key)) : all;
}

/** 卡片實際顯示的項目：有自選顯示時依自選（維持固定順序），否則為勾選的項目。 */
export function displayedItems(equipment: Equipment): readonly MeterItem[] {
  const display = equipment.meter?.display;
  if (!display) return shownItems(equipment);
  return meterItems[meterKindOf(equipment)].filter(({ key }) =>
    display.includes(key),
  );
}

/** 已勾選但尚未選擇位址的項目。 */
export function missingItems(
  equipment: Equipment,
  points: readonly Point[],
): MeterItem[] {
  return shownItems(equipment).filter(
    ({ key }) => !meterPoint(equipment.id, key, points),
  );
}

/** 電表與水表的項目都是數值，只能選暫存器或 BACnet 類比物件。 */
export const isMeterAddress = ({ area }: Pick<Address, 'area'>) =>
  isRegister(area) || area.startsWith('analog');

/** 尚未選擇時的通訊模組：第一個有數值位址的模組。 */
export function defaultMeterModule({
  modules,
  addresses,
}: EquipmentData): string {
  const usable = modules.find(({ id }) =>
    addresses.some((item) => item.moduleId === id && isMeterAddress(item)),
  );
  return (usable ?? modules[0])?.id ?? '';
}

export type MeterFormat = {
  readonly format: RegisterFormat;
  readonly lowWordFirst: boolean;
};

export function bindMeterItem(
  equipment: Equipment,
  item: MeterItem,
  address: Address,
  format: MeterFormat,
): Point {
  const decode = isRegister(address.area)
    ? { ...defaultNumber, ...format }
    : decodeFor(address.area, 'number');
  return {
    ...newPoint(address, equipment.id, decode),
    // 電表與水表只讀取量測值，即使位址可寫入也不開放控制
    writable: false,
    pointName: item.label,
    unit: item.unit,
    meterItem: item.key,
  };
}

export type PointRow =
  | {
      readonly item: MeterItem;
      readonly shown: boolean;
      readonly point?: Point;
    }
  | { readonly item?: undefined; readonly point: Point };

/** 點位表的列：能源管理的表先固定列出各項目，再列另外綁定的點位。 */
export function pointRows(
  equipment: Equipment,
  points: readonly Point[],
): PointRow[] {
  if (equipment.subsystemId !== energySubsystem)
    return points.map((point) => ({ point }));
  const shown = shownItems(equipment);
  const items = meterItems[meterKindOf(equipment)].map((item) => ({
    item,
    shown: shown.includes(item),
    point: meterPoint(equipment.id, item.key, points),
  }));
  return [
    ...items,
    ...points
      .filter((point) => !items.some((row) => row.point?.id === point.id))
      .map((point) => ({ point })),
  ];
}

/** 表的設定；尚未選擇時帶入預設。 */
export const meterSettings = (equipment: Equipment, data: EquipmentData) => ({
  kind: meterKindOf(equipment),
  moduleId: equipment.meter?.moduleId ?? defaultMeterModule(data),
  items: equipment.meter?.items,
});

/** 同一顆表的資料型別通常相同，沿用最近一個暫存器點位；之後可在點位設定修改。 */
function inheritedFormat(
  equipment: Equipment,
  data: EquipmentData,
): MeterFormat {
  const last = data.points
    .filter((item) => item.equipmentId === equipment.id)
    .flatMap(({ decode }) => (decode.kind === 'number' ? [decode] : []))
    .at(-1);
  return {
    format: last?.format ?? 'float32',
    lowWordFirst: last?.lowWordFirst ?? false,
  };
}

/** 模組中尚未使用的數值位址。 */
export const freeMeterAddresses = (moduleId: string, data: EquipmentData) =>
  sortAddresses(
    data.addresses.filter(
      (item) =>
        item.moduleId === moduleId &&
        isMeterAddress(item) &&
        pointsOnAddress(item.id, data).length === 0 &&
        sourceUsers(item.id, data).length === 0,
    ),
  );

/** 為項目選擇位址；已有點位時只更換位址，保留其他設定。 */
export function chooseMeterAddress(
  data: EquipmentData,
  equipment: Equipment,
  item: MeterItem,
  address: Address,
): EquipmentData {
  const created = bindMeterItem(
    equipment,
    item,
    address,
    inheritedFormat(equipment, data),
  );
  const current = meterPoint(equipment.id, item.key, data.points);
  return {
    ...data,
    points: current
      ? data.points.map((point) =>
          point.id === current.id
            ? replaceAddress(point, address, created.decode)
            : point,
        )
      : [...data.points, created],
  };
}

/** 勾選或取消顯示項目；取消時一併移除點位，位址改回未使用。 */
export function toggleMeterItem(
  data: EquipmentData,
  equipment: Equipment,
  key: MeterItemKey,
  shown: boolean,
): EquipmentData {
  const keys = shownItems(equipment)
    .map((item) => item.key)
    .filter((item) => item !== key);
  const meter = {
    ...meterSettings(equipment, data),
    items: shown ? [...keys, key] : keys,
  };
  const point = meterPoint(equipment.id, key, data.points);
  const next = !shown && point ? removePoint(data, point.id) : data;
  return {
    ...next,
    equipment: next.equipment.map((item) =>
      item.id === equipment.id ? { ...item, meter } : item,
    ),
  };
}
