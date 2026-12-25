import {
  type MeterKind,
  liveReadings,
  loadEquipmentData,
} from '@/features/equipment';
import { orderCards } from './card-order';
import { historySource } from './history-source';
import {
  energySeries,
  historyRanges,
  seeded,
  type HistoryRange,
} from './meter-history';
import { meterCards, type MeterCard } from './meters';
import { virtualCard, type VirtualMeter } from './virtual-meter';

/** 電表、水表分頁底下可切換的內容。 */
export type AnalysisView = 'cards' | 'usage' | 'live' | 'cost' | 'compare';

/** 電表為電價分析，水表為水費分析。 */
export const analysisViews = (
  kind: MeterKind,
): readonly { key: AnalysisView; label: string }[] => [
  { key: 'cards', label: '卡片' },
  { key: 'usage', label: '用量分析' },
  { key: 'live', label: '即時分析' },
  { key: 'cost', label: kind === 'electric' ? '電價分析' : '水費分析' },
  { key: 'compare', label: '同期比較' },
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

/** 可比較的對象：實體表或虛擬電表（虛擬電表帶成員）。 */
export type Subject = {
  readonly id: string;
  readonly name: string;
  readonly card: MeterCard;
  readonly members?: readonly MeterCard[];
};

/** 虛擬電表在前，實體表依卡片順序。 */
export function loadSubjects(
  kind: MeterKind,
  order: readonly string[],
  virtualMeters: readonly VirtualMeter[],
): Subject[] {
  const cards = orderCards(
    meterCards(loadEquipmentData(), liveReadings, kind),
    order,
  );
  const virtuals: Subject[] =
    kind === 'electric'
      ? virtualMeters.map((item) => {
          const card = virtualCard(item, cards);
          return {
            id: card.equipment.id,
            name: item.name,
            card,
            members: cards.filter(({ equipment }) =>
              item.memberIds.includes(equipment.id),
            ),
          };
        })
      : [];
  return [
    ...virtuals,
    ...cards.map((card) => ({
      id: card.equipment.id,
      name: card.equipment.name,
      card,
    })),
  ];
}

const round = (value: number) => Math.round(value * 10) / 10;

/** 期間內的用量（kWh 或 m³）；正在進行的區間只計到現在。 */
export function usageOf(subject: Subject, range: HistoryRange, now: number) {
  const power = historySource(subject.card, subject.members)(range, now);
  return round(
    energySeries(power, range, now).reduce((sum, { value }) => sum + value, 0),
  );
}

/** 目前的功率或瞬間流量。 */
export function liveOf(subject: Subject, now: number) {
  const power = historySource(subject.card, subject.members)('day', now);
  return power.at(-1)?.value ?? 0;
}

/** 實體表 id 集合；虛擬電表為成員。 */
const parts = (subject: Subject) =>
  subject.members?.map(({ equipment }) => equipment.id) ?? [subject.id];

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
  /** 100% 的數值 */
  readonly total: number;
  /** 勾選了但不在總表內，只出現在長條圖 */
  readonly outside: readonly Subject[];
  /** 勾選的表彼此重疊，加總超過總表 */
  readonly overlap: boolean;
};

/** 以總表為 100%，勾選的表各佔一塊，剩下的算「其他」；未指定總表時以勾選加總為 100%。 */
export function shareOf(
  selected: readonly Subject[],
  total: Subject | undefined,
  valueOf: (subject: Subject) => number,
): ShareResult {
  if (!total) {
    const slices = selected.map((item) => ({
      label: item.name,
      value: valueOf(item),
    }));
    return {
      slices,
      total: slices.reduce((sum, { value }) => sum + value, 0),
      outside: [],
      overlap: false,
    };
  }
  const inside = selected.filter((item) => within(item, total));
  const outside = selected.filter(
    (item) => item.id !== total.id && !within(item, total),
  );
  const totalValue = valueOf(total);
  const slices = inside.map((item) => ({
    label: item.name,
    value: valueOf(item),
  }));
  const used = slices.reduce((sum, { value }) => sum + value, 0);
  const rest = round(totalValue - used);
  return {
    slices: rest > 0 ? [...slices, { label: '其他', value: rest }] : slices,
    total: totalValue,
    outside,
    overlap: rest < -0.05,
  };
}

/** 同期比較的基準。 */
export type Baseline = 'lastYear' | 'previous';

export const baselineNames: Record<Baseline, string> = {
  lastYear: '去年同期',
  previous: '上一期',
};

const spanHours = (range: HistoryRange) => {
  const { stepHours, count } = historyRanges.find(({ key }) => key === range)!;
  return stepHours * count;
};

/**
 * 基準期用量（示範數據）：上一期為前一段相同長度，去年同期為一年前同一段。
 * 示範中水表上線未滿一年，沒有去年資料，回傳 undefined。
 */
export function baselineUsage(
  subject: Subject,
  range: HistoryRange,
  now: number,
  baseline: Baseline,
): number | undefined {
  if (baseline === 'lastYear' && subject.card.kind === 'water')
    return undefined;
  const shift =
    baseline === 'previous' ? spanHours(range) * 3_600_000 : 365 * 86_400_000;
  const random = seeded(`${subject.id}/${baseline}/${range}`);
  // 示範：讓基準期與本期有 ±15% 的差異
  const factor = 0.85 + random() * 0.3;
  const full = usageOf(subject, range, now - shift);
  return round(full * factor);
}
