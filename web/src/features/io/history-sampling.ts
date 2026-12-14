import type { IoData, IoPoint, PointHistory } from './io';
import { energySubsystem } from './meter';

/** 歷史資料只保存水表與電表（能源管理）的點位。 */
export const hasHistory = (data: IoData, point: IoPoint) =>
  data.equipment.find(({ id }) => id === point.equipmentId)?.subsystemId ===
  energySubsystem;

export const meterPoints = (data: IoData) =>
  data.points.filter((point) => hasHistory(data, point));

/**
 * 歷史儲存設定：多久把水電表的量測值存進資料庫一次。
 * 案場有一組預設，點位可自訂；除了固定週期，數值變化超過門檻時也會立即儲存。
 * 預覽以瀏覽器保存；正式版由伺服器保存並由採集服務依此寫入。
 */
export type SamplingDefaults = {
  readonly periodSec: number;
  /** 數值變化門檻；0 為不依變化儲存 */
  readonly changeBy: number;
};

export const minPeriodSec = 5;
export const maxPeriodSec = 86_400;

export const defaultSampling: SamplingDefaults = { periodSec: 60, changeBy: 0 };

const key = 'scada-preview-history-sampling';

export function loadSamplingDefaults(): SamplingDefaults {
  try {
    const value = JSON.parse(
      localStorage.getItem(key) ?? 'null',
    ) as Partial<SamplingDefaults> | null;
    if (value && periodProblem(Number(value.periodSec)) === undefined)
      return {
        periodSec: Number(value.periodSec),
        changeBy: Math.max(Number(value.changeBy) || 0, 0),
      };
  } catch {
    // 資料損毀時使用預設
  }
  return defaultSampling;
}

export function saveSamplingDefaults(value: SamplingDefaults) {
  localStorage.setItem(key, JSON.stringify(value));
}

/** 週期的檢查：整數秒，介於下限與一天之間。 */
export function periodProblem(periodSec: number): string | undefined {
  if (!Number.isInteger(periodSec)) return '請輸入整數秒數。';
  if (periodSec < minPeriodSec)
    return `儲存週期不可小於 ${minPeriodSec} 秒，以免資料庫負擔過大。`;
  if (periodSec > maxPeriodSec) return '儲存週期不可超過 1 天（86,400 秒）。';
  return undefined;
}

export const changeProblem = (changeBy: number) =>
  Number.isFinite(changeBy) && changeBy >= 0
    ? undefined
    : '變化門檻須為 0 或正數。';

/** 點位實際採用的設定，以及是否自訂。 */
export function effectiveSampling(
  defaults: SamplingDefaults,
  history: PointHistory | undefined,
) {
  return {
    periodSec: history?.periodSec ?? defaults.periodSec,
    changeBy: history?.changeBy ?? defaults.changeBy,
    customPeriod: history?.periodSec !== undefined,
    customChange: history?.changeBy !== undefined,
  };
}

/** 整理點位的自訂設定：沒有任何自訂值時回到 undefined。 */
export function cleanHistory(history: PointHistory): PointHistory | undefined {
  const next: PointHistory = {
    ...(history.periodSec !== undefined
      ? { periodSec: history.periodSec }
      : {}),
    ...(history.changeBy !== undefined ? { changeBy: history.changeBy } : {}),
  };
  return Object.keys(next).length ? next : undefined;
}

/** 固定週期造成的每日筆數（不含變化觸發）。 */
export function dailyRows(
  points: readonly Pick<IoPoint, 'history'>[],
  defaults: SamplingDefaults,
) {
  return points.reduce(
    (sum, { history }) =>
      sum + Math.floor(86_400 / effectiveSampling(defaults, history).periodSec),
    0,
  );
}

/** 每日筆數超過這個值時提醒資料量。 */
export const heavyDailyRows = 1_000_000;

export function formatPeriod(periodSec: number) {
  if (periodSec % 3600 === 0) return `${periodSec / 3600} 小時`;
  if (periodSec % 60 === 0) return `${periodSec / 60} 分鐘`;
  return `${periodSec} 秒`;
}
