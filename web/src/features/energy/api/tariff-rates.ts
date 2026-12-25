import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { RateVersion } from '../model/rate-periods';

/** 一個方案的費率版本，依生效日期由舊到新。 */
export type TariffPlanRates = {
  readonly id: string;
  readonly revision: number;
  readonly versions: readonly RateVersion[];
};

export const tariffPlansQuery = queryOptions({
  queryKey: ['tariff-plans'],
  queryFn: async () => {
    const body: unknown = await send(api.GET('/api/tariff-plans'));
    return body as readonly TariffPlanRates[];
  },
});

export type RateVersionInput = {
  readonly revision: number;
  readonly effectiveFrom: string;
  readonly rates: Record<string, number>;
};

/** versionId 未給時新增版本。 */
export const saveRateVersion = (
  planId: string,
  body: RateVersionInput,
  versionId?: string,
) =>
  send(
    versionId
      ? api.PUT('/api/tariff-plans/{planId}/rate-versions/{versionId}', {
          params: { path: { planId, versionId } },
          body,
        })
      : api.POST('/api/tariff-plans/{planId}/rate-versions', {
          params: { path: { planId } },
          body,
        }),
  );

export const deleteRateVersion = (
  planId: string,
  versionId: string,
  revision: number,
) =>
  send(
    api.DELETE('/api/tariff-plans/{planId}/rate-versions/{versionId}', {
      params: { path: { planId, versionId }, query: { revision } },
    }),
  );
