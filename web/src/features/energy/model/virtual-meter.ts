import { meterItems } from '@/features/equipment';
import type { MeterCard } from './meters';

/**
 * 虛擬電表：把數顆實體電表的功率與累計電量加總成一張卡片，
 * 例如空調、動力、插座、電梯或全部。成員只能是實體電表，
 * 同一顆電表可屬於多個虛擬電表。預覽以瀏覽器保存。
 */
export type VirtualMeter = {
  readonly id: string;
  readonly name: string;
  /** 實體電表的設備 id */
  readonly memberIds: readonly string[];
  /** 卡片顯示的項目；未設定時兩項都顯示 */
  readonly items?: readonly SumKey[];
};

export type SumKey = 'power' | 'energy';
export const sumItems: readonly { key: SumKey; label: string }[] = [
  { key: 'power', label: '功率' },
  { key: 'energy', label: '累計電量' },
];

const key = 'scada-preview-virtual-meters';
const prefix = 'virtual:';

export const virtualEquipmentId = (id: string) => `${prefix}${id}`;
export const isVirtualId = (id: string) => id.startsWith(prefix);

export function loadVirtualMeters(): readonly VirtualMeter[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? (value as readonly VirtualMeter[]) : [];
  } catch {
    return [];
  }
}

export function saveVirtualMeters(list: readonly VirtualMeter[]) {
  localStorage.setItem(key, JSON.stringify(list));
}

/** 儲存前的檢查；回傳每個問題的文字。 */
export function virtualProblems(
  list: readonly VirtualMeter[],
  physicalIds: readonly string[],
): string[] {
  const problems: string[] = [];
  const names = new Set<string>();
  list.forEach((item, index) => {
    const label = item.name.trim() || `第 ${index + 1} 個虛擬電表`;
    if (!item.name.trim()) problems.push(`${label}：請輸入名稱。`);
    else if (names.has(item.name.trim())) problems.push(`${label}：名稱重複。`);
    names.add(item.name.trim());
    if (item.items?.length === 0)
      problems.push(`${label}：請至少選一個顯示項目。`);
    if (item.memberIds.length === 0)
      problems.push(`${label}：請至少選一顆電表。`);
    if (item.memberIds.some((id) => !physicalIds.includes(id)))
      problems.push(`${label}：有電表已不存在，請取消勾選。`);
  });
  return problems;
}

/** 卡片上的讀值文字轉數字；離線或未設定為 NaN。 */
export const parseReading = (text: string) =>
  text === '—' || text === '未設定' ? NaN : Number(text.replaceAll(',', ''));

/** 以成員卡片加總出虛擬電表卡片；離線成員不計入並降為部分離線。 */
export function virtualCard(
  meter: VirtualMeter,
  cards: readonly MeterCard[],
): MeterCard {
  const members = meter.memberIds
    .map((id) => cards.find(({ equipment }) => equipment.id === id))
    .filter((card): card is MeterCard => card !== undefined);
  const online = members.filter(({ status }) => status === '正常').length;
  const status: MeterCard['status'] = !members.length
    ? '未設定'
    : online === members.length
      ? '正常'
      : online > 0 || members.some(({ status }) => status === '部分離線')
        ? '部分離線'
        : '離線';
  const readings = sumItems
    .map(({ key }) => key)
    .filter((itemKey) => !meter.items || meter.items.includes(itemKey))
    .map((itemKey) => {
      const item = meterItems.electric.find(({ key }) => key === itemKey)!;
      const values = members
        .map(({ readings }) =>
          readings.find(({ label }) => label === item.label),
        )
        .map((reading) => (reading ? parseReading(reading.value) : NaN))
        .filter(Number.isFinite);
      return {
        label: item.label,
        unit: item.unit,
        value: values.length
          ? values
              .reduce((sum, value) => sum + value, 0)
              .toLocaleString('en-US', {
                minimumFractionDigits: item.digits,
                maximumFractionDigits: item.digits,
              })
          : '—',
      };
    });
  return {
    equipment: {
      id: virtualEquipmentId(meter.id),
      name: meter.name,
      subsystemId: 'energy',
      pageId: '',
      meter: { kind: 'electric', moduleId: '' },
    },
    kind: 'electric',
    status,
    readings,
  };
}

export const virtualPlace = (meter: VirtualMeter) =>
  `虛擬電表 · ${meter.memberIds.length} 顆電表加總`;
