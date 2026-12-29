import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';

/** 監控總覽的彙總（快照與 `OverviewChanged` 推送內容相同）。 */
export type Overview = {
  readonly subsystems: readonly SubsystemSummary[];
  /** 沒有設定需量來源或不能查看能源管理時為 null */
  readonly loadShedding: {
    readonly demandKw: number | null;
    readonly stage: number;
  } | null;
};

export type SubsystemSummary = {
  readonly id: string;
  readonly unacknowledged: number;
  readonly activeAlarms: number;
  readonly offlineEquipment: number;
  /** 有啟用的點位從未讀到的設備數 */
  readonly unreadEquipment: number;
  /** unknown：有設備從未讀到；unmonitored：沒有監看中的點位 */
  readonly state: 'normal' | 'abnormal' | 'unknown' | 'unmonitored';
};

export async function loadOverview(client: typeof api = api) {
  return (await send(
    client.GET('/api/screens/{screen}/snapshot', {
      params: { path: { screen: 'overview' } },
    }),
  )) as unknown as Overview;
}

export const overviewQuery = queryOptions({
  queryKey: ['overview'],
  queryFn: () => loadOverview(),
  refetchOnWindowFocus: false,
  // 快取只供本次停留使用，每次進入總覽都以伺服器目前的內容為準
  gcTime: 0,
});
