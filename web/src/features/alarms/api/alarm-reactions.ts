import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { alarmLevels } from '../model/alarm-rows';
import { api, retryOnNetworkError, send } from '@/shared/api';
import {
  defaultReactions,
  type AlarmReaction,
  type AlarmReactions,
} from './alarm-store';

/** 全案場共用的警報反應與其版本（儲存時帶回，過期會被拒絕）。 */
export type SharedReactions = {
  readonly revision: number;
  readonly reactions: AlarmReactions;
};

type Body = {
  readonly revision: number;
  readonly reactions: readonly (AlarmReaction & {
    readonly level: keyof AlarmReactions;
  })[];
};

/** 缺少任何等級都視為讀取失敗，避免該等級沒有提醒。 */
function toShared(body: unknown): SharedReactions {
  const { revision, reactions } = body as Body;
  const entries = alarmLevels.map((level) => {
    const found = reactions.find((item) => item.level === level);
    if (!found) throw new Error(`警報反應缺少「${level}」等級`);
    const { popup, sound, jump } = found;
    return [level, { popup, sound, jump }] as const;
  });
  return {
    revision,
    reactions: Object.fromEntries(entries) as AlarmReactions,
  };
}

export const alarmReactionsQuery = queryOptions({
  queryKey: ['alarm-reactions'],
  queryFn: async () => toShared(await send(api.GET('/api/alarm-reactions'))),
  retry: retryOnNetworkError,
  // 讀到過的內容一直保留，之後讀取失敗時沿用
  gcTime: Infinity,
});

/** 補齊錯過的警報時最多等這麼久，讀取太慢不可耽誤提醒。 */
const patienceMs = 500;

/** 盡量取得剛讀到的反應；讀取失敗或太慢時用上次讀到的內容，沒讀到過用預設值。 */
export async function latestReactions(
  client: QueryClient,
): Promise<AlarmReactions> {
  const fresh = await Promise.race([
    client
      .fetchQuery({ ...alarmReactionsQuery, staleTime: 0 })
      .catch(() => undefined),
    new Promise<undefined>((resolve) => setTimeout(resolve, patienceMs)),
  ]);
  const shared = fresh ?? client.getQueryData(alarmReactionsQuery.queryKey);
  return shared?.reactions ?? defaultReactions;
}

export async function saveAlarmReactions({
  revision,
  reactions,
}: SharedReactions): Promise<SharedReactions> {
  const body = {
    revision,
    reactions: alarmLevels.map((level) => ({ level, ...reactions[level] })),
  };
  return toShared(await send(api.PUT('/api/alarm-reactions', { body })));
}
