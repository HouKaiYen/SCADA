import type { MeterKind } from '@/features/equipment';

/** 歷史區間。 */
export type HistoryRange = 'day' | 'week' | 'month';

export const historyRanges: readonly {
  readonly key: HistoryRange;
  readonly label: string;
}[] = [
  { key: 'day', label: '近 24 小時' },
  { key: 'week', label: '近 7 天' },
  { key: 'month', label: '近 30 天' },
];

const dayIntervals = [10, 60, 300, 900, 3600] as const;
const longIntervals = [300, 900, 3600, 14400, 86400] as const;

export function historyIntervals(range: HistoryRange): readonly number[] {
  return range === 'day' ? dayIntervals : longIntervals;
}

export function formatHistoryInterval(seconds: number) {
  if (seconds === 86400) return '1 天';
  if (seconds >= 3600) return `${seconds / 3600} 小時`;
  if (seconds >= 60) return `${seconds / 60} 分鐘`;
  return `${seconds} 秒`;
}

/** step 是圖上每一點涵蓋的秒數；比預設粒度細時顯示到分或秒。 */
export function formatHistoryTime(
  range: HistoryRange,
  time: number,
  step?: number,
) {
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = `${date.getMonth() + 1}/${date.getDate()}`;
  const clock = `${pad(date.getHours())}:${step && step < 3600 ? pad(date.getMinutes()) : '00'}`;
  const exact =
    step && step < 60 ? `${clock}:${pad(date.getSeconds())}` : clock;
  if (step === 86_400) return day;
  if (range === 'day') return exact;
  if (range === 'week') return `${day} ${exact}`;
  return step && step < 86_400 ? `${day} ${exact}` : day;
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
