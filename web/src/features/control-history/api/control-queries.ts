import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { ApiControlRecord } from '../model/control-history';

type Client = typeof api;
export type ControlKind = 'control' | 'arming';

export type ApiControlSummary = {
  readonly last: ApiControlRecord | null;
  /** 啟用中排程的下一次動作 */
  readonly next: {
    readonly at: string;
    readonly value: number;
    readonly name: string;
  } | null;
};

const target = (pointId: string, kind: ControlKind) => ({
  params: { path: { pointId }, query: { kind } },
});

export async function loadSummary(
  pointId: string,
  kind: ControlKind,
  client: Client = api,
) {
  const body: unknown = await send(
    client.GET('/api/control/targets/{pointId}/summary', target(pointId, kind)),
  );
  return body as ApiControlSummary;
}

/** 最近 20 筆，由新到舊。 */
export async function loadHistory(
  pointId: string,
  kind: ControlKind,
  client: Client = api,
) {
  const body: unknown = await send(
    client.GET('/api/control/targets/{pointId}/history', target(pointId, kind)),
  );
  return body as ApiControlRecord[];
}

/** 卡片上的控制結果與排程時間會在背景改變，定時重讀 */
const refetchInterval = 15_000;

export const summaryQuery = (pointId: string, kind: ControlKind) =>
  queryOptions({
    queryKey: ['control-targets', pointId, kind, 'summary'],
    queryFn: () => loadSummary(pointId, kind),
    refetchInterval,
  });

export const historyQuery = (pointId: string, kind: ControlKind) =>
  queryOptions({
    queryKey: ['control-targets', pointId, kind, 'history'],
    queryFn: () => loadHistory(pointId, kind),
    refetchInterval,
  });
