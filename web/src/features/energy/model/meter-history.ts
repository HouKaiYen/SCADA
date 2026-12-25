import type { MeterKind } from '@/features/equipment';

/** 歷史區間；資料粒度隨區間放大，由伺服器決定。 */
export type HistoryRange = 'day' | 'week' | 'month';

export const historyRanges: readonly {
  readonly key: HistoryRange;
  readonly label: string;
}[] = [
  { key: 'day', label: '近 24 小時' },
  { key: 'week', label: '近 7 天' },
  { key: 'month', label: '近 30 天' },
];

export function seeded(text: string) {
  let state = 2166136261;
  for (const char of text)
    state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 即時變動係數：讓最新一筆資料隨「現在」緩慢起伏，示範即時更新（約 0.97～1.03）。
 * 正式版由最新樣本取代。
 */
export const liveFactor = (now: number, phase = 0) =>
  0.97 + 0.06 * (0.5 + 0.5 * Math.sin(now / 9000 + phase));

export function formatHistoryTime(range: HistoryRange, time: number) {
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = `${date.getMonth() + 1}/${date.getDate()}`;
  if (range === 'day') return `${pad(date.getHours())}:00`;
  if (range === 'week') return `${day} ${pad(date.getHours())}:00`;
  return day;
}

/** 歷史趨勢可顯示的量測項目。 */
export type MeasureKey =
  | 'voltage'
  | 'current'
  | 'power'
  | 'frequency'
  | 'reactivePower'
  | 'powerFactor'
  | 'energy'
  | 'flow'
  | 'volume';

export type HistoryMeasure = {
  readonly key: MeasureKey;
  readonly label: string;
  readonly unit: string;
  readonly digits: number;
  /** line：瞬時量；column：每個區間的累計量 */
  readonly form: 'line' | 'column';
};

const electricMeasures: readonly HistoryMeasure[] = [
  { key: 'voltage', label: '電壓', unit: 'V', digits: 1, form: 'line' },
  { key: 'current', label: '電流', unit: 'A', digits: 1, form: 'line' },
  { key: 'power', label: '功率', unit: 'kW', digits: 1, form: 'line' },
  { key: 'frequency', label: '頻率', unit: 'Hz', digits: 2, form: 'line' },
  {
    key: 'reactivePower',
    label: '虛功率',
    unit: 'kvar',
    digits: 1,
    form: 'line',
  },
  { key: 'powerFactor', label: '功率因數', unit: '', digits: 2, form: 'line' },
  { key: 'energy', label: '用電量', unit: 'kWh', digits: 1, form: 'column' },
];

const waterMeasures: readonly HistoryMeasure[] = [
  { key: 'flow', label: '瞬間流量', unit: 'm³/h', digits: 1, form: 'line' },
  { key: 'volume', label: '用水量', unit: 'm³', digits: 1, form: 'column' },
];

/** 可選的量測項目；虛擬電表只有能相加的功率與用電量。 */
export function historyMeasures(
  kind: MeterKind,
  virtual: boolean,
): readonly HistoryMeasure[] {
  const all = kind === 'water' ? waterMeasures : electricMeasures;
  return virtual
    ? all.filter(({ key }) => key === 'power' || key === 'energy')
    : all;
}

/** 預設勾選的項目：電表為功率、水表為瞬間流量。 */
export const defaultMeasure = (kind: MeterKind): MeasureKey =>
  kind === 'water' ? 'flow' : 'power';
