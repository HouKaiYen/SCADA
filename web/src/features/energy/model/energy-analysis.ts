import type { MeterKind } from '@/features/equipment';
import type { VirtualMeter } from './virtual-meter';

/** 電表、水表分頁底下可切換的內容。 */
export type AnalysisView =
  'cards' | 'usage' | 'live' | 'cost' | 'compare' | 'ranges';

/** 電表為電價分析，水表為水費分析。 */
export const analysisViews = (
  kind: MeterKind,
): readonly { key: AnalysisView; label: string }[] => [
  { key: 'cards', label: '卡片' },
  { key: 'usage', label: '用量分析' },
  { key: 'live', label: '即時分析' },
  { key: 'cost', label: kind === 'electric' ? '電價分析' : '水費分析' },
  { key: 'compare', label: '同期比較' },
  { key: 'ranges', label: '區間比較' },
];

export const units = {
  electric: {
    rate: 'kW',
    amount: 'kWh',
    rateName: '功率',
    amountName: '用電量',
  },
  water: {
    rate: 'm³/h',
    amount: 'm³',
    rateName: '瞬間流量',
    amountName: '用水量',
  },
} as const;

/** 一顆表的即時值與各期用量；沒有資料時為 null。 */
export type MeterUsage = {
  readonly id: string;
  readonly name: string;
  readonly virtual: boolean;
  readonly live: number | null;
  readonly usage: number | null;
  readonly previous: number | null;
  readonly lastYear: number | null;
};

/** 可比較的對象：實體表或虛擬電表（虛擬電表帶成員）。 */
export type Subject = MeterUsage & { readonly members?: readonly string[] };

export const withMembers = (
  usages: readonly MeterUsage[],
  virtualMeters: readonly VirtualMeter[],
): Subject[] =>
  usages.map((item) => ({
    ...item,
    members: virtualMeters.find(({ id }) => id === item.id)?.memberIds,
  }));

const round = (value: number) => Math.round(value * 10) / 10;

/** 實體表 id 集合；虛擬電表為成員。 */
const parts = (subject: Subject) => subject.members ?? [subject.id];

/**
 * 是否屬於總表：總表為虛擬電表時依成員判斷；
 * 總表為實體表時無法得知配線，視為其他勾選的表都在它底下。
 */
export function within(subject: Subject, total: Subject) {
  if (subject.id === total.id) return false;
  if (!total.members) return true;
  const inTotal = parts(total);
  return parts(subject).every((id) => inTotal.includes(id));
}

export type Share = {
  readonly label: string;
  readonly value: number;
};

export type ShareResult = {
  /** 圓餅各塊（最後一塊可能是「其他」） */
  readonly slices: readonly Share[];
  /** 100% 的數值；總表沒有資料時為 undefined */
  readonly total: number | undefined;
  /** 勾選了但不在總表內，只出現在長條圖 */
  readonly outside: readonly Subject[];
  /** 沒有資料，無法列入圓餅 */
  readonly missing: readonly Subject[];
  /** 勾選的表彼此重疊，加總超過總表 */
  readonly overlap: boolean;
};

/** 以總表為 100%，勾選的表各佔一塊，剩下的算「其他」；未指定總表時以勾選加總為 100%。 */
export function shareOf(
  selected: readonly Subject[],
  total: Subject | undefined,
  valueOf: (subject: Subject) => number | null,
): ShareResult {
  const inside = total
    ? selected.filter((item) => within(item, total))
    : selected;
  const outside = total
    ? selected.filter((item) => item.id !== total.id && !within(item, total))
    : [];
  const slices = inside.flatMap((item) => {
    const value = valueOf(item);
    return value === null ? [] : [{ label: item.name, value }];
  });
  const missing = inside.filter((item) => valueOf(item) === null);
  const used = slices.reduce((sum, { value }) => sum + value, 0);
  if (!total) return { slices, total: used, outside, missing, overlap: false };
  const whole = valueOf(total);
  if (whole === null)
    return { slices: [], total: undefined, outside, missing, overlap: false };
  const rest = round(whole - used);
  return {
    slices: rest > 0 ? [...slices, { label: '其他', value: rest }] : slices,
    total: whole,
    outside,
    missing,
    overlap: rest < -0.05,
  };
}

/** 同期比較的基準。 */
export type Baseline = 'lastYear' | 'previous';

export const baselineNames: Record<Baseline, string> = {
  lastYear: '去年同期',
  previous: '上一期',
};

/** 一個對象的本期與基準期；沒有去年資料時改與上一期比較。 */
export function compareRow(item: Subject, baseline: Baseline) {
  const used: Baseline =
    baseline === 'lastYear' && item.lastYear === null ? 'previous' : baseline;
  const base = item[used];
  const diff =
    item.usage !== null && base
      ? ((item.usage - base) / base) * 100
      : undefined;
  return { item, base, used, diff };
}
