import type {
  Equipment,
  IoData,
  MeterItemKey,
  MeterKind,
} from '@/features/io/io';
import {
  energySubsystem,
  meterKindOf,
  meterPoint,
  displayedItems,
  meterSettings,
} from '@/features/io/meter';
import {
  liveValue,
  type LiveReadings,
  type Simulation,
} from '@/features/io/simulation';

export type Reading = {
  readonly label: string;
  readonly value: string;
  readonly unit: string;
};
export type MeterCard = {
  readonly equipment: Equipment;
  readonly kind: MeterKind;
  readonly status: '正常' | '離線' | '部分離線' | '未設定';
  readonly readings: readonly Reading[];
};

/** sim 為「設備與點位」預覽的模擬值，優先於實際讀值。 */
export function meterCard(
  equipment: Equipment,
  data: IoData,
  live: LiveReadings,
  sim: Simulation = {},
): MeterCard {
  const kind = meterKindOf(equipment);
  const links: boolean[] = [];
  const readings = displayedItems(equipment).map(
    ({ key, label, digits }): Reading => {
      const point = meterPoint(equipment.id, key, data.points);
      if (!point) return { label, value: '未設定', unit: '' };
      const address = data.addresses.find(({ id }) => id === point.addressId);
      const module = data.modules.find(({ id }) => id === address?.moduleId);
      const online = module?.online === true && !sim[point.id]?.offline;
      links.push(online);
      const raw = sim[point.id]?.value ?? liveValue(point, live);
      const value = online && raw !== '' ? Number(raw) : NaN;
      return {
        label,
        unit: point.unit,
        value: Number.isFinite(value)
          ? value.toLocaleString('en-US', {
              minimumFractionDigits: digits,
              maximumFractionDigits: digits,
            })
          : '—',
      };
    },
  );
  const status = !links.length
    ? '未設定'
    : links.every(Boolean)
      ? '正常'
      : links.some(Boolean)
        ? '部分離線'
        : '離線';
  return { equipment, kind, status, readings };
}

/** ③ 建立的電表或水表，各一張卡片，只列勾選的項目。 */
export function meterCards(
  data: IoData,
  live: LiveReadings,
  kind: MeterKind,
): MeterCard[] {
  return data.equipment
    .filter(
      (item) =>
        item.subsystemId === energySubsystem && meterKindOf(item) === kind,
    )
    .map((item) => meterCard(item, data, live));
}

/** 套用自選的顯示項目後重新計算卡片（工程區預覽用，尚未儲存）。 */
export function withDisplay(
  card: MeterCard,
  data: IoData,
  live: LiveReadings,
  display: readonly MeterItemKey[],
): MeterCard {
  const { equipment } = card;
  return meterCard(
    { ...equipment, meter: { ...meterSettings(equipment, data), display } },
    data,
    live,
  );
}
