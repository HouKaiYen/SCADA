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
