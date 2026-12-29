import type { PeriodCharge } from '@/features/energy';
import type { MeterKind } from '@/features/equipment';
import { dateKey, periodRange, type Period } from '@/shared/lib';

export const reportNames: Record<Period, string> = {
  day: '日報',
  month: '月報',
  year: '年報',
};

export const sectionNames = {
  usage: '用電用水',
  values: '環境與設備數值',
  alarms: '警報統計',
  equipment: '設備運轉',
} as const;

export type SectionId = keyof typeof sectionNames;

export const kindNames: Record<MeterKind, string> = {
  electric: '電',
  water: '水',
};

export const kindUnits: Record<MeterKind, string> = {
  electric: 'kWh',
  water: '度',
};

export type MeterReport = {
  readonly id: string;
  readonly name: string;
  /** 整個期間沒有讀值時為 null */
  readonly usage: number | null;
  /** 期間中途才有讀值或中斷，用量不完整 */
  readonly partial: boolean;
  /** 電表的最高需量 */
  readonly peak: { readonly at: string; readonly kw: number } | null;
};

export type UsageReport = {
  readonly kind: MeterKind;
  /** 總表，與能源管理頁相同；沒有設定時為 null */
  readonly total: MeterReport | null;
  readonly meters: readonly MeterReport[];
  /** 總表以外的虛擬電表；可能含相同的電表，不可相加 */
  readonly virtualMeters: readonly MeterReport[];
  /** 總表的明細：日報 24 小時、月報逐日、年報 12 個月 */
  readonly details: readonly (number | null)[];
  /** 電費或水費試算；日報沒有 */
  readonly charge: PeriodCharge | null;
};

export type ReportData = {
  readonly period: Period;
  readonly from: string;
  readonly to: string;
  readonly generatedAt: string;
  /** 期間尚未結束時的資料截至時間 */
  readonly asOf: string | null;
  /** 包含的子系統代碼；null 為全部 */
  readonly subsystems: readonly string[] | null;
  /** 沒有能源管理的查看權限時為 null */
  readonly usage: readonly UsageReport[] | null;
  readonly values: readonly {
    readonly id: string;
    readonly name: string;
    readonly unit: string;
    readonly equipmentId: string;
    readonly equipmentName: string;
    readonly subsystemId: string;
    readonly minimum: number | null;
    readonly average: number | null;
    readonly maximum: number | null;
  }[];
  readonly alarms: {
    readonly total: number;
    readonly unacknowledged: number;
    readonly averageAckMinutes: number | null;
    readonly levels: readonly {
      readonly level: string;
      readonly count: number;
    }[];
    readonly subsystems: readonly {
      readonly id: string | null;
      readonly name: string | null;
      readonly count: number;
    }[];
    readonly top: readonly {
      readonly name: string;
      readonly equipmentName: string | null;
      readonly count: number;
    }[];
  };
  readonly equipment: readonly {
    readonly id: string;
    readonly name: string;
    readonly subsystemId: string;
    /** 期間內無法判斷狀態時為 null */
    readonly operatingSeconds: number | null;
    readonly overloadSeconds: number | null;
    readonly offlineSeconds: number | null;
  }[];
};

/** 報表期間到資料截至時間為止的時間點。 */
const until = ({ period, from, asOf }: Span) =>
  asOf === null ? new Date(periodRange(period, from).to - 1) : new Date(asOf);
type Span = Pick<ReportData, 'period' | 'from' | 'asOf'>;

/** 期間內已開始的月份（YYYY-MM）。 */
export function monthsOf(data: Span) {
  const months: string[] = [];
  const last = dateKey(until(data)).slice(0, 7);
  const [year, first] = data.from.split('-').map(Number);
  for (let month = first!; month <= 12; month += 1) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    if (key > last) break;
    months.push(key);
  }
  return months;
}

/** 有裝表的種類。 */
export const metered = (usage: ReportData['usage']) =>
  usage?.filter(({ meters, total }) => meters.length > 0 || total !== null) ??
  [];

/** 明細列，用量依 metered 的順序；還沒到的時間不列。 */
export function detailRows(data: ReportData) {
  const reports = metered(data.usage);
  const last = until(data);
  const count = {
    day: last.getHours() + 1,
    month: last.getDate(),
    year: last.getMonth() + 1,
  }[data.period];
  const label = {
    day: (index: number) => `${String(index).padStart(2, '0')}:00`,
    month: (index: number) => `${Number(data.from.slice(5, 7))}/${index + 1}`,
    year: (index: number) => `${index + 1} 月`,
  }[data.period];
  return Array.from({ length: count }, (_, index) => ({
    label: label(index),
    usage: reports.map(({ details }) => details[index] ?? null),
  }));
}

/** 總表以外的各表；總表本身是實體表時只列在總計。 */
export const subMeters = ({ total, meters }: UsageReport) =>
  meters.filter(({ id }) => id !== total?.id);

/** 佔總表用量的百分比。 */
export const shareOf = (
  { total }: UsageReport,
  { usage }: MeterReport,
): number | null =>
  total?.usage && usage !== null ? (usage / total.usage) * 100 : null;

export const hoursOf = (seconds: number | null) =>
  seconds === null ? null : seconds / 3600;

export const numberText = (value: number | null, digits = 1) =>
  value === null
    ? '沒有資料'
    : value.toLocaleString('zh-TW', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
