import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { SamplingDefaults } from '../model/history-sampling';

export type SavedSamplingDefaults = SamplingDefaults & {
  readonly revision: number;
};

/** 水電表歷史儲存的案場預設；點位未自訂時沿用。 */
export const samplingDefaultsQuery = queryOptions({
  queryKey: ['meter-sampling-defaults'],
  queryFn: async () => {
    const body: unknown = await send(api.GET('/api/meter-sampling-defaults'));
    return body as SavedSamplingDefaults;
  },
});

export const saveSamplingDefaults = ({
  revision,
  periodSec,
  changeBy,
}: SavedSamplingDefaults) =>
  send(
    api.PUT('/api/meter-sampling-defaults', {
      body: { revision, periodSec, changeBy },
    }),
  );
