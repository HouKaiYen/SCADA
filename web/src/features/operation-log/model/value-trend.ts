import type { Period } from '@/shared/lib';
import type { TrendSeries } from '@/shared/charts';
import {
  pickPoint,
  type PickedPoint,
  type RecordedPoint,
} from './value-records';

/** 一個時間區段的統計；沒有有效讀值時三者皆為 null，曲線在此斷開。 */
export type TrendBucket = {
  readonly time: number;
  readonly min: number | null;
  readonly avg: number | null;
  readonly max: number | null;
};

export type ValueTrendData = {
  /** 期間結束的時間 */
  readonly until: number;
  readonly points: readonly TrendBucket[];
  /** 整段期間的最低、平均、最高；整段沒有資料時為 null */
  readonly summary: { min: number; avg: number; max: number } | null;
  /** 整段沒有資料的原因 */
  readonly emptyReason?: string;
};

export const trendPeriodNames: Record<Period, string> = {
  day: '日',
  month: '月',
  year: '年',
};

export const trendSeries = (
  points: readonly TrendBucket[],
  unit: string,
): TrendSeries[] => [
  {
    id: 'avg',
    label: '平均',
    unit,
    colorIndex: 0,
    band: '最低到最高範圍',
    fit: true,
    // 點數多，斷開處不逐點標記
    markers: false,
    points: points.map(({ time, min, avg, max }) => ({
      time,
      value: avg,
      low: min,
      high: max,
    })),
  },
];

/**
 * 曲線預設的點位：使用者還沒自己選過數值、而預設值已停止記錄時，
 * 改選第一個仍在記錄的（有選設備時限該設備）；找不到就維持原樣。
 */
export function trendPick(
  points: readonly RecordedPoint[],
  picked: PickedPoint,
): PickedPoint {
  if (picked.point) return picked;
  const { point, choices } = pickPoint(points, picked);
  if (point.recording) return picked;
  const candidates = picked.equipment
    ? choices
    : points.filter(
        (item) => !picked.subsystem || item.subsystemId === picked.subsystem,
      );
  const next = candidates.find((item) => item.recording);
  return next
    ? { ...picked, equipment: next.equipmentId, point: next.id }
    : picked;
}

type Figures = {
  readonly minimum: number | null;
  readonly average: number | null;
  readonly maximum: number | null;
};

/** `GET /api/points/{pointId}/trend` 的內容。 */
export type TrendView = Figures & {
  readonly to: string;
  readonly recordedFrom: string | null;
  readonly points: readonly (Figures & { readonly at: string })[];
};

/** 伺服器回傳的曲線；整段沒有資料時附上原因。 */
export function trendData(view: TrendView): ValueTrendData {
  const until = Date.parse(view.to);
  const points = view.points.map(({ at, minimum, average, maximum }) => ({
    time: Date.parse(at),
    min: minimum,
    avg: average,
    max: maximum,
  }));
  const { minimum: min, average: avg, maximum: max } = view;
  if (min !== null && avg !== null && max !== null)
    return { until, points, summary: { min, avg, max } };
  const from = view.recordedFrom && new Date(view.recordedFrom);
  const reason = !from
    ? '這個數值還沒有保存過紀錄。'
    : from.getTime() >= until
      ? `這個數值從 ${from.getFullYear()}/${two(from.getMonth() + 1)}/${two(from.getDate())} 才開始記錄。`
      : '沒有收到有效的讀值。';
  return {
    until,
    points,
    summary: null,
    emptyReason: `這段期間沒有紀錄：${reason}`,
  };
}

const two = (value: number) => String(value).padStart(2, '0');

export function trendTimeText(period: Period, time: number) {
  const at = new Date(time);
  const day = `${two(at.getMonth() + 1)}/${two(at.getDate())}`;
  const clock = `${two(at.getHours())}:${two(at.getMinutes())}`;
  if (period === 'day') return clock;
  if (period === 'year' || clock === '00:00') return day;
  return `${day} ${clock}`;
}

export const valueText = (value: number, unit: string) =>
  `${value.toLocaleString('zh-TW', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${unit}`.trim();
