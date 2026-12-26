import { dayStart } from '@/shared/lib';

/** 正在記錄或仍有保存歷史的數值點位 */
export type RecordedPoint = {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
  readonly equipmentId: string;
  readonly equipmentName: string;
  readonly subsystemId: string;
  /** false 為已停止記錄，只剩先前保存的資料 */
  readonly recording: boolean;
};

export type ValueSample = {
  readonly sampledAt: string;
  readonly value: number | null;
  readonly quality: string;
};

export type DayRange = { readonly from: string; readonly to: string };

/** 一次載入的筆數；剛好取滿代表可能還有更早的紀錄 */
export const pageSize = 200;

const dateText = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');

/** 到今天為止的最近幾天，含今天。 */
export const recentDays = (days: number, now = new Date()): DayRange => ({
  from: dateText(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1),
  ),
  to: dateText(now),
});

export const rangeProblem = ({ from, to }: DayRange) =>
  !from || !to
    ? '請選擇起訖日期。'
    : from > to
      ? '起日不能晚於迄日。'
      : undefined;

/** 歷史查詢參數：含起訖日整天；before 為已載入最舊一筆的時間。 */
export const historyQuery = ({ from, to }: DayRange, before?: string) => ({
  from: dayStart(from),
  before: before ?? dayStart(to, 1),
  limit: pageSize,
});

const qualityNames: Record<string, string> = {
  communicationLost: '通訊中斷',
  indeterminate: '無法判定',
  disabled: '已停用',
};

export const sampleText = ({ value, quality }: ValueSample, unit: string) =>
  value === null
    ? (qualityNames[quality] ?? '沒有數值')
    : `${value.toLocaleString('zh-TW', { maximumFractionDigits: 6 })} ${unit}`.trim();

export type PickedPoint = {
  readonly subsystem?: string;
  readonly equipment?: string;
  readonly point?: string;
};

/** 選取的設備與點位；選取的不在篩選結果中時改用第一個。 */
export function pickPoint(
  points: readonly RecordedPoint[],
  picked: PickedPoint,
) {
  const inSubsystem = points.filter(
    ({ subsystemId }) => !picked.subsystem || subsystemId === picked.subsystem,
  );
  const equipment = [
    ...new Map(
      inSubsystem.map((item) => [item.equipmentId, item.equipmentName]),
    ),
  ].map(([id, name]) => ({ id, name }));
  const equipmentId = equipment.some(({ id }) => id === picked.equipment)
    ? picked.equipment
    : equipment[0]?.id;
  const choices = inSubsystem.filter(
    (item) => item.equipmentId === equipmentId,
  );
  const point = choices.find(({ id }) => id === picked.point) ?? choices[0];
  return { equipment, equipmentId, choices, point };
}
