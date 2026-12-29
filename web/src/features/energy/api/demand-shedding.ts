import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { TrendSample } from '@/shared/charts';
import type { AlarmLevel } from '@/features/equipment';
import { loadMeterHistory } from './meter-history';

export type DemandStage = {
  readonly deviceIds: readonly string[];
  /** 工程人員指定啟停點的設備；其餘由系統判斷 */
  readonly switchPoints: readonly {
    readonly equipmentId: string;
    readonly pointId: string;
  }[];
  readonly estimatedKw: number | null;
  readonly alarmLevel: AlarmLevel;
  readonly alarmText: string;
};

/** 需量卸載的設定；契約容量也供電價試算使用。沒有設定過的數值為 null。 */
export type DemandSettings = {
  readonly revision: number;
  readonly enabled: boolean;
  readonly stageCount: 2 | 3;
  readonly sourceId: string | null;
  readonly contractKw: number | null;
  readonly thresholdKw: number | null;
  readonly delaySec: number | null;
  readonly restoreBelowKw: number | null;
  readonly restoreDelaySec: number | null;
  readonly sampleIntervalSec: number | null;
  readonly stages: readonly DemandStage[];
  /** 由舊版轉換而來，工程人員確認並儲存後才能啟用 */
  readonly needsReview: boolean;
};

export type DemandEvent = {
  readonly stage: number;
  /** shed 卸載、restore 復歸、end 因停用而結束 */
  readonly direction: 'shed' | 'restore' | 'end';
  readonly at: string;
  readonly demandKw: number | null;
  readonly commands: readonly {
    readonly equipmentId: string;
    readonly equipmentName: string;
    readonly result: 'pending' | 'written' | 'failed' | 'skipped';
    readonly reason: string | null;
  }[];
};

export type DemandState = {
  readonly enabled: boolean;
  /** 目前讀不到需量時為 null */
  readonly demandKw: number | null;
  readonly stages: readonly {
    readonly stage: number;
    readonly shedAt: string | null;
  }[];
  /** 由新到舊 */
  readonly events: readonly DemandEvent[];
};

/** 設備可用的啟停點；pointId 為系統判斷的結果，null 代表無法決定。 */
export type LoadSwitch = {
  readonly equipmentId: string;
  readonly name: string;
  readonly pointId: string | null;
  readonly points: readonly {
    readonly pointId: string;
    readonly name: string;
  }[];
};

/** 需量卸載所有查詢共用的鍵，寫入後以它整批重新讀取。 */
export const demandSheddingKey = ['demand-shedding'] as const;

export const demandSettingsQuery = queryOptions({
  queryKey: [...demandSheddingKey, 'settings'],
  queryFn: async () => {
    const body: unknown = await send(
      api.GET('/api/energy/demand-shedding/settings'),
    );
    return body as DemandSettings;
  },
});

/** 一般讀取間隔；總覽有推送時只需偶爾讀取，例如他人停用 */
const stateIntervalMs = 10_000;
const pushedStateIntervalMs = 60_000;

/** 有推送的需量時放慢讀取；命令結果沒有推送，等待回報期間仍照一般間隔。 */
export const demandStateInterval = (
  state: DemandState | undefined,
  pushed: boolean,
) => {
  const waiting =
    state?.enabled &&
    state.events.some(({ commands }) =>
      commands.some(({ result }) => result === 'pending'),
    );
  return pushed && !waiting ? pushedStateIntervalMs : stateIntervalMs;
};

export const demandStateQuery = queryOptions({
  queryKey: [...demandSheddingKey, 'state'],
  queryFn: async () => {
    const body: unknown = await send(
      api.GET('/api/energy/demand-shedding/state'),
    );
    return body as DemandState;
  },
  refetchInterval: stateIntervalMs,
});

export const loadSwitchesQuery = (equipmentIds: readonly string[]) =>
  queryOptions({
    queryKey: [...demandSheddingKey, 'load-switches', ...equipmentIds],
    queryFn: async () => {
      if (!equipmentIds.length) return [];
      const body: unknown = await send(
        api.GET('/api/energy/demand-shedding/load-switches', {
          params: { query: { equipmentId: [...equipmentIds] } },
        }),
      );
      return body as LoadSwitch[];
    },
  });

/** 需量折線圖顯示最近多久（毫秒）與每筆涵蓋的秒數。 */
const trendSpanMs = 2 * 3_600_000;
const trendStepSec = 60;

/** 需量來源電表最近的實際功率。 */
export const demandTrendQuery = (
  source: { readonly id: string; readonly virtual: boolean } | undefined,
  paused: boolean,
) =>
  queryOptions({
    queryKey: [...demandSheddingKey, 'trend', source?.id],
    queryFn: async (): Promise<readonly TrendSample[]> => {
      const now = Date.now();
      const series = await loadMeterHistory(source!, {
        from: new Date(now - trendSpanMs).toISOString(),
        to: new Date(now).toISOString(),
        step: trendStepSec,
        measure: ['power'],
      });
      return series.power ?? [];
    },
    enabled: source !== undefined,
    refetchInterval: paused ? false : 30_000,
  });

export const saveDemandSettings = (
  settings: Omit<DemandSettings, 'needsReview'>,
) =>
  send(
    api.PUT('/api/energy/demand-shedding/settings', {
      body: {
        ...settings,
        stages: settings.stages.map((stage) => ({
          ...stage,
          deviceIds: [...stage.deviceIds],
          switchPoints: [...stage.switchPoints],
        })),
      },
    }),
  );

export const switchDemandShedding = (revision: number, enabled: boolean) =>
  send(
    api.PATCH('/api/energy/demand-shedding/settings', {
      body: { revision, enabled },
    }),
  );
