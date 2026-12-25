import { queryOptions, type QueryClient } from '@tanstack/react-query';
import type { IconKind } from '@/shared/floor-plan';
import type { AlarmLevel } from '@/features/equipment';
import { api, onIdentityReset, retryOnNetworkError, send } from '@/shared/api';
import type { AlarmGroup } from '../model/alarm-groups';

/** 全案場共用的警報群組與其版本（儲存時帶回，過期會被拒絕）。 */
export type SharedGroups = {
  readonly revision: number;
  readonly groups: readonly AlarmGroup[];
};

type ApiGroup = {
  readonly id: string;
  readonly name: string;
  readonly level: AlarmLevel;
  readonly pageId: string | null;
  readonly category: string | null;
  readonly icon: string | null;
  readonly members: readonly {
    readonly pointId: string;
    readonly code: number | null;
  }[];
};

/** 成員在畫面上是警報列的 key：多狀態點位一個代碼一列。 */
const toKey = ({ pointId, code }: ApiGroup['members'][number]) =>
  code === null ? pointId : JSON.stringify([pointId, String(code)]);

function toMember(key: string) {
  if (!key.startsWith('[')) return { pointId: key, code: null };
  const [pointId, code] = JSON.parse(key) as [string, string];
  return { pointId, code: Number(code) };
}

function toShared(body: unknown): SharedGroups {
  const { revision, groups } = body as {
    revision: number;
    groups: readonly ApiGroup[];
  };
  return {
    revision,
    groups: groups.map(({ pageId, category, icon, members, ...group }) => ({
      ...group,
      pageId: pageId ?? undefined,
      category: category ?? undefined,
      icon: (icon ?? undefined) as IconKind | undefined,
      members: members.map(toKey),
    })),
  };
}

let current: readonly AlarmGroup[] = [];
onIdentityReset(() => {
  current = [];
});

/** 最近一次讀到的群組，供點位總表與控制目錄同步查詢；由下面的查詢載入。 */
export const currentAlarmGroups = () => current;

export const alarmGroupsQuery = queryOptions({
  queryKey: ['alarm-groups'],
  queryFn: async () => {
    const shared = toShared(await send(api.GET('/api/alarm-groups')));
    current = shared.groups;
    return shared;
  },
  retry: retryOnNetworkError,
});

let chain: Promise<unknown> = Promise.resolve();
let writing = 0;
/** 下一筆排隊中的儲存以此版本為基礎 */
let base = 0;

export const savingAlarmGroups = () => writing > 0;

/**
 * 整份儲存。畫面先顯示新內容；連續修改依序送出，各自接在前一筆的版本之後，
 * 期間他人儲存過仍會得到衝突。全部送完後重新讀取。
 */
export function saveAlarmGroups(
  client: QueryClient,
  groups: readonly AlarmGroup[],
): Promise<void> {
  const { queryKey } = alarmGroupsQuery;
  const shown = client.getQueryData(queryKey);
  if (!shown) return Promise.reject(new Error('警報群組尚未讀到'));
  if (!writing) base = shown.revision;
  writing++;
  void client.cancelQueries({ queryKey });
  client.setQueryData(queryKey, { revision: shown.revision, groups });
  current = groups;
  const run = chain.then(async () => {
    const body = {
      revision: base,
      groups: groups.map((group) => ({
        id: group.id,
        name: group.name,
        level: group.level,
        pageId: group.pageId ?? null,
        category: group.category ?? null,
        icon: group.icon ?? null,
        members: group.members.map(toMember),
      })),
    };
    const saved = await send(api.PUT('/api/alarm-groups', { body }));
    base = toShared(saved).revision;
  });
  const settled = run.finally(async () => {
    if (--writing === 0) await client.invalidateQueries({ queryKey });
  });
  chain = settled.catch(() => undefined);
  return settled;
}
