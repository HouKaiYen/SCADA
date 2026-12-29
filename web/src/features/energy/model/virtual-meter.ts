import { meterItems } from '@/features/equipment';
import type { MeterCard } from './meters';

/**
 * 虛擬電表：把數顆實體電表的功率、虛功率與累計電量加總成一張卡片，
 * 並由總功率與總虛功率計算功率因數，
 * 例如空調、動力、插座、電梯或全部。成員只能是實體電表，
 * 同一顆電表可屬於多個虛擬電表。
 */
export type VirtualMeter = {
  readonly id: string;
  readonly name: string;
  /** 實體電表的設備 id */
  readonly memberIds: readonly string[];
  /** 卡片顯示的項目；未設定時全部顯示 */
  readonly items?: readonly VirtualItemKey[];
};

/** 伺服器上的虛擬電表，帶修訂號避免互相覆蓋。 */
export type SavedVirtualMeter = VirtualMeter & { readonly revision: number };

/** 內容是否相同，不看修訂號。 */
export const sameVirtual = (a: VirtualMeter, b: VirtualMeter) =>
  JSON.stringify([a.id, a.name, a.memberIds, a.items]) ===
  JSON.stringify([b.id, b.name, b.memberIds, b.items]);

export type VirtualItemKey =
  'power' | 'reactivePower' | 'powerFactor' | 'energy';
export const virtualItems: readonly { key: VirtualItemKey; label: string }[] = [
  { key: 'power', label: '功率' },
  { key: 'reactivePower', label: '虛功率' },
  { key: 'powerFactor', label: '功率因數' },
  { key: 'energy', label: '累計電量' },
];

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

const itemOf = (key: VirtualItemKey) =>
  meterItems.electric.find((item) => item.key === key)!;

/**
 * 各項總和；沒有讀值為 undefined。有成員只有功率或只有虛功率時，
 * 總虛功率與功率因數會失真，兩項都不提供。
 */
function memberTotals(
  members: readonly MeterCard[],
): Partial<Record<VirtualItemKey, number>> {
  const valuesOf = (key: VirtualItemKey) =>
    members.map(({ readings }) => {
      const reading = readings.find(({ label }) => label === itemOf(key).label);
      return reading ? (reading.amount ?? parseReading(reading.value)) : NaN;
    });
  const total = (values: readonly number[]) => {
    const known = values.filter(Number.isFinite);
    return known.length
      ? known.reduce((sum, value) => sum + value, 0)
      : undefined;
  };
  const powers = valuesOf('power');
  const reactives = valuesOf('reactivePower');
  const paired = powers.every(
    (value, index) =>
      Number.isFinite(value) === Number.isFinite(reactives[index]),
  );
  const power = total(powers);
  const reactivePower = paired ? total(reactives) : undefined;
  const apparent = Math.hypot(power ?? 0, reactivePower ?? 0);
  return {
    power,
    reactivePower,
    powerFactor:
      power !== undefined && reactivePower !== undefined && apparent > 0
        ? Math.abs(power) / apparent
        : undefined,
    energy: total(valuesOf('energy')),
  };
}

/** 以成員卡片（measuredCards）算出虛擬電表卡片；離線成員不計入並降為部分離線。 */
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
  const totals = memberTotals(members);
  const readings = virtualItems
    .filter(({ key }) => !meter.items || meter.items.includes(key))
    .map(({ key }) => {
      const { label, unit, digits } = itemOf(key);
      return {
        label,
        unit,
        value:
          totals[key]?.toLocaleString('en-US', {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
          }) ?? '—',
      };
    });
  return {
    equipment: {
      id: meter.id,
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
  `${meter.memberIds.length} 顆電表加總`;
