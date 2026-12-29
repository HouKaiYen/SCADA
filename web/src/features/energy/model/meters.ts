import {
  type Equipment,
  type EquipmentData,
  type MeterItemKey,
  type MeterKind,
  energySubsystem,
  meterKindOf,
  meterPoint,
  displayedItems,
  meterSettings,
  liveValue,
  pointOnline,
  type LiveReadings,
  type Simulation,
} from '@/features/equipment';

export type Reading = {
  readonly label: string;
  readonly value: string;
  readonly unit: string;
  /** 未四捨五入的數值；離線或未設定時沒有 */
  readonly amount?: number;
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
  data: EquipmentData,
  live: LiveReadings,
  sim: Simulation = {},
): MeterCard {
  const kind = meterKindOf(equipment);
  const links: boolean[] = [];
  const readings = displayedItems(equipment).map(
    ({ key, label, digits }): Reading => {
      const point = meterPoint(equipment.id, key, data.points);
      if (!point) return { label, value: '未設定', unit: '' };
      const online = pointOnline(point, data) && !sim[point.id]?.offline;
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
        ...(Number.isFinite(value) && { amount: value }),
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
  data: EquipmentData,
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

/** 不套用卡片的顯示設定，列出全部量測項目；虛擬電表依此加總。 */
export const measuredCards = (
  data: EquipmentData,
  live: LiveReadings,
  kind: MeterKind,
): MeterCard[] =>
  meterCards(
    {
      ...data,
      equipment: data.equipment.map((item) =>
        item.meter?.display
          ? { ...item, meter: { ...item.meter, display: undefined } }
          : item,
      ),
    },
    live,
    kind,
  );

/** 套用自選的顯示項目後重新計算卡片（工程區預覽用，尚未儲存）。 */
export function withDisplay(
  card: MeterCard,
  data: EquipmentData,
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

/** 設備識別碼對應卡片自選的顯示項目 */
export type CardDisplays = Readonly<Record<string, readonly MeterItemKey[]>>;

/** 把卡片自選的顯示項目寫回設備資料，其他內容不變。 */
export const withDisplays = (
  data: EquipmentData,
  displays: CardDisplays,
): EquipmentData => ({
  ...data,
  equipment: data.equipment.map((item) =>
    displays[item.id]
      ? {
          ...item,
          meter: { ...meterSettings(item, data), display: displays[item.id] },
        }
      : item,
  ),
});
