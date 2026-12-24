// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
  currentButtons,
  buttonsQuery,
  deleteButton,
  loadGroups,
  pressButton,
  saveButton,
  saveGroup,
  virtualFailure,
} from './virtual-button-api';
import { resetIdentityStores } from '@/shared/api';

afterEach(() => vi.unstubAllGlobals());

function answer(body: unknown, status = 200) {
  const request = vi.fn<(request: Request) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body, { status })),
  );
  vi.stubGlobal('fetch', request);
  return request;
}

const button = {
  id: 'b1',
  revision: 2,
  name: '全棟全開',
  kind: 'button',
  subsystemId: 'lighting',
  placement: { scope: 'subsystem', pageId: null },
  state: 0,
  canPress: true,
} as const;

it('讀取按鍵後可同步查詢，換帳號時清除', async () => {
  answer([button]);
  await buttonsQuery.queryFn!({} as never);
  expect(currentButtons()).toEqual([
    { ...button, placement: { scope: 'subsystem' } },
  ]);
  resetIdentityStores();
  expect(currentButtons()).toEqual([]);
});

it('儲存帶修訂號與顯示位置', async () => {
  const request = answer({ ...button, revision: 3 });
  const saved = await saveButton({
    ...button,
    placement: { scope: 'page', pageId: 'p1' },
  });
  expect(saved.revision).toBe(3);
  const sent = request.mock.calls[0][0];
  expect([sent.method, new URL(sent.url).pathname]).toEqual([
    'PUT',
    '/api/virtual-buttons/b1',
  ]);
  expect(await sent.json()).toEqual({
    revision: 2,
    name: '全棟全開',
    kind: 'button',
    subsystemId: 'lighting',
    placement: { scope: 'page', pageId: 'p1' },
  });
});

it('使用中無法刪除時列出使用它的連動與排程', async () => {
  answer(
    {
      code: 'inUse',
      detail: '按鍵正在被連動或排程使用，請先移除引用。',
      users: [
        { kind: 'interlock', id: 'r', name: '下班關燈' },
        { kind: 'schedule', id: 's', name: '每日關燈' },
      ],
    },
    409,
  );
  const error = await deleteButton('b1', 2).catch((reason: unknown) => reason);
  expect(virtualFailure(error)).toBe(
    '按鍵正在被連動或排程使用，請先移除引用。（連動「下班關燈」、排程「每日關燈」）',
  );
});

it('同名與他人已修改各有說明', async () => {
  answer({ code: 'nameTaken', detail: '已有同名控制群組。' }, 409);
  const group = { id: 'g', revision: 1, name: '會議', members: [] };
  expect(virtualFailure(await saveGroup(group).catch((e: unknown) => e))).toBe(
    '已有同名控制群組。',
  );
  answer({ detail: 'x' }, 409);
  expect(virtualFailure(await saveGroup(group).catch((e: unknown) => e))).toBe(
    '其他人已修改或刪除，已重新讀取最新內容。',
  );
});

it('群組成員保留名稱；儲存時失效成員以位置帶回', async () => {
  const members = [
    {
      position: 0,
      pointId: 'p',
      value: 60,
      equipmentName: 'A 燈',
      pointName: '調光',
      valid: true,
    },
    {
      position: 1,
      pointId: null,
      value: 1,
      equipmentName: 'B 燈',
      pointName: '開關',
      valid: false,
    },
  ];
  answer([{ id: 'g', revision: 4, name: '會議', members, invalidCount: 1 }]);
  const [group] = await loadGroups();
  expect(group.members).toEqual(members);
  const request = answer({ ...group, revision: 5 });
  await saveGroup(group);
  expect(await request.mock.calls[0][0].json()).toEqual({
    revision: 4,
    name: '會議',
    members: [
      { pointId: 'p', value: 60 },
      { pointId: null, value: 1, position: 1 },
    ],
  });
});

it('按下按鍵回傳伺服器的結果', async () => {
  const outcome = {
    id: 'x',
    buttonId: 'b1',
    name: '全棟全開',
    kind: 'button',
    value: 1,
    outcome: 'executed',
    rules: ['全開'],
    results: [
      { pointId: 'p', device: 'A 燈', target: '開關', ok: true, reason: null },
    ],
  };
  const request = answer(outcome, 201);
  expect(await pressButton('b1')).toEqual(outcome);
  expect(new URL(request.mock.calls[0][0].url).pathname).toBe(
    '/api/virtual-buttons/b1/presses',
  );
});
