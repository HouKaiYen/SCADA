import type { EquipmentData, Point, PointHistory } from './equipment';
import {
  changeProblem,
  formatPeriod,
  hasHistory,
  periodProblem,
} from './history-sampling';

/**
 * 能源管理以外的數值點位要不要記錄歷史。沒有設定就是不記錄；
 * 只設定變化門檻時不依固定時間，門檻 0 為有變動就記錄。
 * 開關、故障等狀態一定在改變時記錄，不在此設定。
 */
export type RecordingMode = 'none' | 'period' | 'change' | 'both';

/** 編輯中的內容，數字保留輸入的文字；通過檢查才寫入點位。 */
export type RecordingDraft = {
  readonly mode: RecordingMode;
  readonly period: string;
  readonly change: string;
};

export const isRecordable = (data: EquipmentData, point: Point) =>
  (point.decode.kind === 'number' ||
    point.decode.kind === 'analog' ||
    (point.decode.kind === 'bitField' && point.decode.codes.length === 0)) &&
  !hasHistory(data, point);

export const recordablePoints = (data: EquipmentData) =>
  data.points.filter((point) => isRecordable(data, point));

const usesPeriod = (mode: RecordingMode) =>
  mode === 'period' || mode === 'both';
const usesChange = (mode: RecordingMode) =>
  mode === 'change' || mode === 'both';

export function recordingDraft(
  history: PointHistory | undefined,
): RecordingDraft {
  const period = history?.periodSec;
  const change = history?.changeBy;
  const mode =
    period === undefined
      ? change === undefined
        ? 'none'
        : 'change'
      : change === undefined
        ? 'period'
        : 'both';
  return { mode, period: String(period ?? 60), change: String(change ?? 0) };
}

export function draftProblem({ mode, period, change }: RecordingDraft) {
  if (usesPeriod(mode)) {
    const problem = periodProblem(Number(period));
    if (problem) return problem;
  }
  if (!usesChange(mode)) return undefined;
  return change.trim() === ''
    ? '請輸入變動門檻。'
    : changeProblem(Number(change));
}

export const historyOf = ({
  mode,
  period,
  change,
}: RecordingDraft): PointHistory | undefined =>
  mode === 'none'
    ? undefined
    : {
        ...(usesPeriod(mode) && { periodSec: Number(period) }),
        ...(usesChange(mode) && { changeBy: Number(change) }),
      };

export function recordingText(history: PointHistory | undefined, unit: string) {
  const { periodSec, changeBy } = history ?? {};
  const period = periodSec === undefined ? '' : `每 ${formatPeriod(periodSec)}`;
  if (changeBy === undefined) return period || '不記錄';
  const change =
    changeBy === 0 ? '有變動' : `變動超過 ${[changeBy, unit].join(' ').trim()}`;
  if (period) return `${period}，${change}${changeBy === 0 ? '' : ' '}也記錄`;
  return changeBy === 0 ? '有變動就記錄' : change;
}

export const sameHistory = (
  a: PointHistory | undefined,
  b: PointHistory | undefined,
) => a?.periodSec === b?.periodSec && a?.changeBy === b?.changeBy;

export function applyRecording(
  data: EquipmentData,
  /** 要修改的點位與新的設定；undefined 為不記錄 */
  histories: ReadonlyMap<string, PointHistory | undefined>,
): EquipmentData {
  return {
    ...data,
    points: data.points.map((point) => {
      if (!histories.has(point.id)) return point;
      const history = histories.get(point.id);
      const next = { ...point, history };
      if (!history) delete next.history;
      return next;
    }),
  };
}

/** 固定時間記錄的每日筆數；變動記錄的筆數無法預估。 */
export const recordingRows = (points: readonly Pick<Point, 'history'>[]) =>
  points.reduce(
    (sum, { history }) =>
      sum + (history?.periodSec ? Math.floor(86_400 / history.periodSec) : 0),
    0,
  );
