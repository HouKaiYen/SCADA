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
import type {
  ControlGroup,
  GroupMemberSetting,
  PressResult,
  VirtualButton,
} from '../model/virtual-button';

type Client = typeof api;

type ApiButton = Omit<VirtualButton, 'placement'> & {
  readonly placement: {
    readonly scope: 'page' | 'subsystem';
    readonly pageId: string | null;
  };
};

const toButton = ({ placement, ...item }: ApiButton): VirtualButton => ({
  ...item,
  placement:
    placement.scope === 'page' && placement.pageId
      ? { scope: 'page', pageId: placement.pageId }
      : { scope: 'subsystem' },
});

const toGroup = ({ id, revision, name, members }: ControlGroup) => ({
  id,
  revision,
  name,
  members,
});

export async function loadButtons(client: Client = api) {
  const body: unknown = await send(client.GET('/api/virtual-buttons'));
  return (body as ApiButton[]).map(toButton);
}

export async function loadGroups(
  client: Client = api,
): Promise<ControlGroup[]> {
  const body: unknown = await send(client.GET('/api/control-groups'));
  return (body as ControlGroup[]).map(toGroup);
}

let buttons: readonly VirtualButton[] = [];
let groups: readonly ControlGroup[] = [];
onIdentityReset(() => {
  buttons = [];
  groups = [];
});

/** 最近一次讀到的按鍵與群組，供控制目錄同步查詢；由下面兩個查詢載入。 */
export const currentButtons = () => buttons;
export const currentGroups = () => groups;

export const buttonsQuery = queryOptions({
  queryKey: ['virtual-buttons'],
  queryFn: async () => (buttons = await loadButtons()),
});

export const groupsQuery = queryOptions({
  queryKey: ['control-groups'],
  queryFn: async () => (groups = await loadGroups()),
});

/** 建立（修訂號 0）或修改按鍵。 */
export async function saveButton(
  {
    id,
    revision,
    name,
    kind,
    subsystemId,
    placement,
  }: Omit<VirtualButton, 'state' | 'canPress'>,
  client: Client = api,
) {
  const body: unknown = await send(
    client.PUT('/api/virtual-buttons/{id}', {
      params: { path: { id } },
      body: { revision, name, kind, subsystemId, placement },
    }),
  );
  return toButton(body as ApiButton);
}

export const deleteButton = (
  id: string,
  revision: number,
  client: Client = api,
) =>
  send(
    client.DELETE('/api/virtual-buttons/{id}', {
      params: { path: { id }, query: { revision } },
    }),
  );

/** 按下按鍵；開關型省略值時切換。 */
export async function pressButton(id: string, client: Client = api) {
  const body: unknown = await send(
    client.POST('/api/virtual-buttons/{id}/presses', {
      params: { path: { id } },
      body: {},
    }),
  );
  return body as PressResult;
}

/** 點位已刪除的成員沒有識別碼，以原本的位置帶回即可保留。 */
const memberBody = ({ pointId, value, position }: GroupMemberSetting) =>
  pointId ? { pointId, value } : { pointId, value, position };

/** 建立（修訂號 0）或修改群組。 */
export async function saveGroup(
  { id, revision, name, members }: ControlGroup,
  client: Client = api,
) {
  const body: unknown = await send(
    client.PUT('/api/control-groups/{id}', {
      params: { path: { id } },
      body: { revision, name, members: members.map(memberBody) },
    }),
  );
  return toGroup(body as ControlGroup);
}

export const deleteGroup = (
  id: string,
  revision: number,
  client: Client = api,
) =>
  send(
    client.DELETE('/api/control-groups/{id}', {
      params: { path: { id }, query: { revision } },
    }),
  );

const userKinds: Record<string, string> = {
  interlock: '連動',
  schedule: '排程',
};

/** 寫入失敗的說明；使用中無法刪除時列出使用它的連動與排程。 */
export function virtualFailure(error: unknown) {
  if (error instanceof ConflictError && error.code === 'inUse') {
    const users = (error.users ?? []) as { kind: string; name: string }[];
    const names = users.map(
      ({ kind, name }) => `${userKinds[kind] ?? ''}「${name}」`,
    );
    return `${error.message}（${names.join('、')}）`;
  }
  if (error instanceof ConflictError && error.code === 'nameTaken')
    return error.message;
  if (error instanceof ConflictError || error instanceof NotFoundError)
    return '其他人已修改或刪除，已重新讀取最新內容。';
  if (error instanceof ValidationError)
    return (
      allMessages(error)
        .map(({ message }) => message)
        .join('、') || '內容無效，請確認後再試。'
    );
  return error instanceof Error ? error.message : '儲存失敗，請稍後再試。';
}
