import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { TrendSample } from '@/shared/charts';
import type { HistoryRange, MeasureKey } from '../model/meter-history';
import type { OlderWindow } from '../model/older-history';

type Meter = { readonly id: string; readonly virtual: boolean };
export type MeterHistory = {
  readonly range: HistoryRange;
  readonly series: Series;
  readonly refreshSec: number | undefined;
  readonly requestedStep: number | undefined;
  /** 每一點涵蓋的秒數 */
  readonly step: number | undefined;
};

/** 尚未取得儲存週期（含讀取失敗）時的重讀間隔（秒）。 */
const defaultRefreshSec = 10;

type Series = Readonly<Partial<Record<MeasureKey, readonly TrendSample[]>>>;
type HistoryQuery = { measure: MeasureKey[] } & (
  | { range: HistoryRange; step?: number }
  | { from: string; to: string; step: number }
);

async function readHistory({ id, virtual }: Meter, query: HistoryQuery) {
  const params = { path: { id }, query };
  const body = await send(
    virtual
      ? api.GET('/api/virtual-meters/{id}/history', { params })
      : api.GET('/api/meters/{id}/history', { params }),
  );
  const series: Series = Object.fromEntries(
    body.series.map(({ measure, points }) => [
      measure,
      points.map(({ at, value }) => ({
        time: Date.parse(at),
        value: value == null ? null : Number(value),
      })),
    ]),
  );
  return {
    series,
    refreshSec: body.refreshSec == null ? undefined : Number(body.refreshSec),
    step: body.step == null ? undefined : Number(body.step),
  };
}

/** 讀取一顆表的歷史；時間用預設範圍，或自訂起訖與每筆涵蓋的秒數。 */
export async function loadMeterHistory(
  meter: Meter,
  query: HistoryQuery,
): Promise<Series> {
  return (await readHistory(meter, query)).series;
}

/** 一顆表的歷史；暫停時不重新讀取。加選數據期間先沿用目前的圖。 */
export const meterHistoryQuery = (
  meter: Meter,
  range: HistoryRange,
  measures: readonly MeasureKey[],
  paused: boolean,
  step?: number,
) =>
  queryOptions({
    queryKey: ['meter-history', meter, range, step, measures],
    queryFn: async (): Promise<MeterHistory> => ({
      range,
      requestedStep: step,
      ...(await readHistory(meter, { range, step, measure: [...measures] })),
    }),
    // 依歷史儲存週期重讀；分頁在背景時不更新，回到前景立即補一次
    refetchInterval: paused
      ? false
      : ({ state }) => (state.data?.refreshSec ?? defaultRefreshSec) * 1000,
    refetchOnWindowFocus: paused ? false : 'always',
    placeholderData: keepPreviousData,
  });

/** 讀到現在的較長時段資料量大，最快多久重讀一次（秒） */
const liveWindowRefreshSec = 60;

/** 往回查看時補讀的時段；讀取新時段期間先沿用前一個時段的資料。 */
export const olderHistoryQuery = (
  meter: Meter,
  window: OlderWindow | undefined,
  measures: readonly MeasureKey[],
  paused: boolean,
) =>
  queryOptions({
    queryKey: ['meter-history', meter, 'older', window, measures],
    enabled: window !== undefined,
    queryFn: async () => {
      const { from, to, step, live } = window!;
      const { series } = await readHistory(meter, {
        from: new Date(from).toISOString(),
        to: new Date(live ? Date.now() : to).toISOString(),
        step,
        measure: [...measures],
      });
      return { window: window!, series };
    },
    refetchInterval:
      window?.live && !paused
        ? Math.max(liveWindowRefreshSec, Math.min(window.step, 900)) * 1000
        : false,
    placeholderData: keepPreviousData,
  });
