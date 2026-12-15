import type { TrendPoint } from '@/shared/charts/TrendChart';
import type { MeterKind } from '@/features/io/io';

/** 歷史區間：粒度隨區間放大，點數都在 24～42 之間。 */
export type HistoryRange = 'day' | 'week' | 'month';

export const historyRanges: readonly {
  readonly key: HistoryRange;
  readonly label: string;
  /** 每筆資料涵蓋的小時數 */
  readonly stepHours: number;
  readonly count: number;
}[] = [
  { key: 'day', label: '近 24 小時', stepHours: 1, count: 24 },
  { key: 'week', label: '近 7 天', stepHours: 4, count: 42 },
  { key: 'month', label: '近 30 天', stepHours: 24, count: 30 },
];

const hour = 3_600_000;

/** 取整到小時，讓同一小時內重新開啟時資料一致。 */
export const hourOf = (time: number) => Math.floor(time / hour) * hour;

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

/** 預覽用示範資料：以目前功率為基準，加上日夜起伏與小幅雜訊；正式版改由歷史樣本取得。 */
export function demoPowerSeries(
  seed: string,
  basePower: number,
  range: HistoryRange,
  now: number,
): TrendPoint[] {
  const { stepHours, count } = historyRanges.find(({ key }) => key === range)!;
  const random = seeded(`${seed}/${range}`);
  const end = hourOf(now);
  return Array.from({ length: count }, (_, index) => {
    const time = end - (count - 1 - index) * stepHours * hour;
    const hourOfDay = new Date(time).getHours();
    const daily = 0.5 + 0.5 * Math.sin(((hourOfDay - 9) / 24) * Math.PI * 2);
    const noise = 0.95 + random() * 0.1;
    // 最新一筆是正在進行的區間，隨現在變動
    const live = index === count - 1 ? liveFactor(now, basePower) : 1;
    const value = basePower * (0.6 + 0.5 * daily) * noise * live;
    return { time, value: Math.round(value * 10) / 10 };
  });
}

/**
 * 每筆資料區間的用電量（kWh）＝平均功率 × 區間小時數。
 * 傳入 now 時，正在進行的最後一個區間只計到現在，會隨時間增加。
 */
export function energySeries(
  power: readonly TrendPoint[],
  range: HistoryRange,
  now?: number,
): TrendPoint[] {
  const { stepHours } = historyRanges.find(({ key }) => key === range)!;
  return power.map(({ time, value }, index) => {
    const elapsed =
      now !== undefined && index === power.length - 1
        ? Math.min(Math.max((now - time) / hour, 0), stepHours)
        : stepHours;
    return { time, value: Math.round(value * elapsed * 10) / 10 };
  });
}

/** 虛擬電表：成員逐點相加。 */
export function sumSeries(series: readonly (readonly TrendPoint[])[]) {
  const [first, ...rest] = series;
  return (first ?? []).map(({ time }, index) => ({
    time,
    value:
      Math.round(
        [first, ...rest].reduce((sum, item) => sum + item[index].value, 0) * 10,
      ) / 10,
  }));
}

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

/**
 * 依基準功率（或流量）序列產生各項目的示範資料；正式版改由各點位歷史樣本取得。
 * 電流、虛功率隨功率變化，電壓、頻率、功率因數在額定值附近小幅波動。
 */
export function measureSeries(
  measure: MeasureKey,
  base: readonly TrendPoint[],
  seed: string,
  range: HistoryRange,
  now?: number,
): TrendPoint[] {
  if (measure === 'power' || measure === 'flow') return [...base];
  if (measure === 'energy' || measure === 'volume')
    return energySeries(base, range, now);
  const random = seeded(`${seed}/${measure}/${range}`);
  const round = (value: number, digits: number) =>
    Math.round(value * 10 ** digits) / 10 ** digits;
  return base.map(({ time, value }, index) => {
    // 最新一筆隨現在小幅變動（約 ±0.15%）
    const live =
      now !== undefined && index === base.length - 1
        ? 1 + (liveFactor(now, seed.length) - 1) * 0.05
        : 1;
    switch (measure) {
      case 'voltage':
        return {
          time,
          value: round(380 * (0.99 + random() * 0.02) * live, 1),
        };
      case 'current':
        // I = P / (√3 × V × PF)
        return {
          time,
          value: round((value * 1000) / (Math.sqrt(3) * 380 * 0.93), 1),
        };
      case 'frequency':
        return {
          time,
          value: round((60 + (random() - 0.5) * 0.1) * live, 2),
        };
      case 'reactivePower':
        return { time, value: round(value * 0.4 * (0.9 + random() * 0.2), 1) };
      default:
        return {
          time,
          value: round(Math.min((0.93 + (random() - 0.5) * 0.06) * live, 1), 2),
        };
    }
  });
}
