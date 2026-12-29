import { queryOptions } from '@tanstack/react-query';
import {
  create,
  keyResolver,
  windowedFiniteBatchScheduler,
} from '@yornaath/batshit';
import { api, NotFoundError, send } from '@/shared/api';
import type { ApiControlRecord } from '../model/control-history';

type Client = typeof api;
export type ControlKind = 'control' | 'arming';

export type ApiControlSummary = {
  readonly pointId: string;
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

/** 多個點位的摘要；不存在或無權查看的點位不在結果內。 */
export async function loadSummaries(
  pointId: string[],
  kind: ControlKind,
  client: Client = api,
) {
  const body: unknown = await send(
    client.GET('/api/control/targets', {
      params: { query: { pointId, kind } },
    }),
  );
  return body as ApiControlSummary[];
}

/** 畫面上的多張卡片各自查詢，同時提出的合併成一次請求。 */
const summaryBatch = (kind: ControlKind) =>
  create({
    fetcher: (pointIds: string[]) => loadSummaries(pointIds, kind),
    resolver: keyResolver('pointId'),
    scheduler: windowedFiniteBatchScheduler({
      windowMs: 10,
      maxBatchSize: 100,
    }),
  });
const summaries = {
  control: summaryBatch('control'),
  arming: summaryBatch('arming'),
};

async function loadSummary(pointId: string, kind: ControlKind) {
  const summary = await summaries[kind].fetch(pointId);
  if (!summary) throw new NotFoundError();
  return summary;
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
