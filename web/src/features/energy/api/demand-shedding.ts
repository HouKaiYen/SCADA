import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';

/** 需量卸載的設定；契約容量也供電價試算使用。 */
export type DemandSettings = {
  readonly revision: number;
  readonly contractKw: number | null;
};

export const demandSettingsQuery = queryOptions({
  queryKey: ['demand-shedding', 'settings'],
  queryFn: async () => {
    const body: unknown = await send(
      api.GET('/api/energy/demand-shedding/settings'),
    );
    return body as DemandSettings;
  },
});
