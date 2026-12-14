import type { TrendPoint } from '../../shared/charts/TrendChart';
import { demoPowerSeries, sumSeries, type HistoryRange } from './meter-history';
import type { MeterCard } from './meters';
import { parseReading } from './virtual-meter';

/** 趨勢圖的基準讀值：電表為功率（kW），水表為瞬間流量（m³/h）。 */
const rateLabel = { electric: '功率', water: '瞬間流量' } as const;

/** 卡片目前的基準讀值；離線或未設定時為 undefined。 */
export function cardPower(card: MeterCard): number | undefined {
  const value = parseReading(
    card.readings.find(({ label }) => label === rateLabel[card.kind])?.value ??
      '—',
  );
  return Number.isFinite(value) ? value : undefined;
}

/** 沒有即時讀值時，示範資料使用的基準功率（kW），依設備固定。 */
export function fallbackPower(
  seed: string,
  kind: MeterCard['kind'] = 'electric',
) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 1000;
  const power = 40 + (hash % 80);
  return kind === 'water' ? Math.round(power / 8) : power;
}

/**
 * 歷史功率序列的來源。members 有值時為虛擬電表，逐點加總成員。
 * 預覽一律使用示範資料（沒有即時讀值時以固定基準功率產生）；正式版改由歷史樣本 API 取得。
 */
export function historySource(
  card: MeterCard,
  members: readonly MeterCard[] | undefined,
) {
  const own = (item: MeterCard, range: HistoryRange, now: number) =>
    demoPowerSeries(
      item.equipment.id,
      cardPower(item) ?? fallbackPower(item.equipment.id, item.kind),
      range,
      now,
    );
  return (range: HistoryRange, now: number): TrendPoint[] =>
    members
      ? sumSeries(members.map((item) => own(item, range, now)))
      : own(card, range, now);
}
