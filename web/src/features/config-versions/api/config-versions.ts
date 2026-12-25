import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';

export type ConfigVersion = {
  readonly id: string;
  readonly name: string;
  readonly note: string | null;
  /** auto 為退回前自動儲存 */
  readonly kind: 'manual' | 'auto';
  readonly savedBy: string;
  readonly savedAt: string;
  /** 是否能套用在目前的軟體 */
  readonly compatible: boolean;
};

/** 全部版本，由新到舊。 */
export const configVersionsQuery = queryOptions({
  queryKey: ['config-versions'],
  queryFn: async () => {
    const body: unknown = await send(api.GET('/api/config/versions'));
    return body as readonly ConfigVersion[];
  },
});

export const saveConfigVersion = (name: string, note: string) =>
  send(api.POST('/api/config/versions', { body: { name, note } }));

export const deleteConfigVersion = (id: string) =>
  send(api.DELETE('/api/config/versions/{id}', { params: { path: { id } } }));

/** 整份退回；伺服器會先自動存下目前狀態。 */
export const restoreConfigVersion = (versionId: string) =>
  send(api.POST('/api/config/restorations', { body: { versionId } }));
