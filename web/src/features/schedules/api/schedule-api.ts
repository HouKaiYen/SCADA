import { queryOptions } from '@tanstack/react-query';
import {
  allMessages,
  api,
  ConflictError,
  NotFoundError,
  onIdentityReset,
  send,
  ValidationError,
} from '@/shared/api';
import type { ScheduleDefinition } from '../model/schedule';
import {
  fromApiDefinition,
  targetIdOf,
  toApiDefinition,
  type ApiDefinition,
} from './schedule-conversion';

type Client = typeof api;

/** 清單中的控制對象；valid 為草稿與發布版本的動作都可執行。 */
export type ScheduleTargetView = {
  readonly pointId: string;
  readonly arming: boolean;
  /** 「設備－點位」 */
  readonly name: string;
  readonly subsystemId: string;
  readonly pageId: string;
  readonly valid: boolean;
};

export type ScheduleNextRun = {
  /** ISO 時間 */
  readonly at: string;
  readonly actions: readonly {
    readonly pointId: string;
    readonly arming: boolean;
    readonly value: number;
  }[];
};

export type Schedule = {
  readonly id: string;
  readonly name: string;
  /** 0＝尚未存到伺服器 */
  readonly revision: number;
  readonly enabled: boolean;
  readonly draft: ScheduleDefinition;
  readonly published?: ScheduleDefinition;
  /** 有未發布的修改（或尚未發布） */
  readonly hasDraft: boolean;
  readonly targets: readonly ScheduleTargetView[];
  /** 依發布版本；停用或沒有下次執行時沒有 */
  readonly next?: ScheduleNextRun;
};

type ApiItem = {
  readonly id: string;
  readonly revision: number;
  readonly enabled: boolean;
  readonly draft: ApiDefinition;
  readonly published: ApiDefinition | null;
  readonly hasUnpublishedChanges: boolean;
  readonly targets: readonly {
    kind: string;
    pointId: string;
    name: string;
    subsystemId: string | null;
    pageId: string | null;
    valid: boolean;
  }[];
  readonly next: {
    at: string;
    actions: { kind: string; pointId: string; value: number }[];
  } | null;
};

function toSchedule(item: ApiItem): Schedule {
  return {
    id: item.id,
    // 舊格式沒有名稱，與伺服器紀錄相同用識別碼前 8 碼
    name: item.draft.name ?? `排程 ${item.id.slice(0, 8)}`,
    revision: item.revision,
    enabled: item.enabled,
    draft: fromApiDefinition(item.draft),
    ...(item.published && {
      published: fromApiDefinition(item.published),
    }),
    hasDraft: item.hasUnpublishedChanges,
    targets: item.targets.map((target) => ({
      pointId: targetIdOf(target.kind, target.pointId),
      arming: target.kind === 'arming',
      name: target.name,
      subsystemId: target.subsystemId ?? '',
      pageId: target.pageId ?? '',
      valid: target.valid,
    })),
    ...(item.next && {
      next: {
        at: item.next.at,
        actions: item.next.actions.map(({ kind, pointId, value }) => ({
          pointId: targetIdOf(kind, pointId),
          arming: kind === 'arming',
          value,
        })),
      },
    }),
  };
}

export async function loadSchedules(client: Client = api): Promise<Schedule[]> {
  const body: unknown = await send(client.GET('/api/control/schedules'));
  return (body as ApiItem[]).map(toSchedule);
}

let current: readonly Schedule[] = [];
onIdentityReset(() => {
  current = [];
});

/** 最近一次讀到的排程，供點位設定的確認訊息同步查詢；由 `schedulesQuery` 載入。 */
export const currentSchedules = () => current;

export const schedulesQuery = queryOptions({
  queryKey: ['schedules'],
  queryFn: async () => (current = await loadSchedules()),
});

type Outcome = {
  readonly data?: unknown;
  readonly error?: unknown;
  readonly response: Response;
};

/** 排程的 400 以 `{error}` 回傳原因；轉成帶訊息的驗證錯誤。 */
async function write(request: Promise<Outcome>) {
  const body = await send(
    request.then((outcome) => {
      const { error } = (outcome.error ?? {}) as { error?: unknown };
      if (outcome.response.status === 400 && typeof error === 'string')
        throw new ValidationError({ '': [error] });
      return outcome;
    }),
  );
  return (body as { revision?: number } | undefined)?.revision ?? 0;
}

const at = (id: string, revision: number) => ({
  path: { id },
  query: { revision },
});

/** 儲存草稿（新排程的修訂號為 0），回傳新修訂號。 */
export const saveDraft = (
  id: string,
  revision: number,
  name: string,
  definition: ScheduleDefinition,
  client: Client = api,
) =>
  write(
    client.PUT('/api/control/schedules/{id}/draft', {
      params: { path: { id } },
      body: {
        revision,
        definition: toApiDefinition(name, definition) as never,
      },
    }),
  );

export const publishSchedule = (
  id: string,
  revision: number,
  client: Client = api,
) =>
  write(
    client.POST('/api/control/schedules/{id}/revisions', {
      params: at(id, revision),
    }),
  );

export const setScheduleEnabled = (
  id: string,
  revision: number,
  enabled: boolean,
  client: Client = api,
) =>
  write(
    client.PATCH('/api/control/schedules/{id}', {
      params: at(id, revision),
      body: { enabled },
    }),
  );

export const deleteSchedule = (
  id: string,
  revision: number,
  client: Client = api,
) =>
  write(
    client.DELETE('/api/control/schedules/{id}', {
      params: at(id, revision),
    }),
  );

/** 畫面上的排程已經過期：他人改過（409）或刪除（404）。 */
export const isStale = (error: unknown) =>
  error instanceof ConflictError || error instanceof NotFoundError;

/** 寫入失敗的說明，顯示在表單旁。 */
export function scheduleFailure(error: unknown) {
  if (isStale(error)) return '其他人已修改或刪除這筆排程，已重新讀取最新內容。';
  if (error instanceof ValidationError)
    return Object.keys(error.fieldErrors).length
      ? allMessages(error)
          .map(({ message }) => message)
          .join('、')
      : '控制對象或動作無效，請檢查後再試。';
  return error instanceof Error ? error.message : '儲存失敗，請稍後再試。';
}
