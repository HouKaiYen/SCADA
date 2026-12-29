// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { answerConfirm } from '@/shared/test';
import type { ControlGroup } from '../model/virtual-button';
import { ControlGroups } from './ControlGroups';

vi.mock('@/features/equipment', async (load) => ({
  ...(await load<object>()),
  loadEquipmentData: () => ({
    modules: [],
    addresses: [],
    equipment: [
      {
        id: 'lamp',
        name: 'A 燈',
        subsystemId: 'lighting',
        pageId: '1f',
        lighting: {
          dimmer: { mode: 'stepless', pointId: 'dim', min: 0, max: 255 },
        },
      },
    ],
    points: ['sw', 'dim'].map((id) => ({
      id,
      equipmentId: 'lamp',
      addressId: id,
      pointName: id === 'sw' ? '開關' : '調光',
      writable: true,
      unit: '',
      offText: '關',
      onText: '開',
      decode: { kind: id === 'sw' ? 'bit' : 'number' },
      alarm: { enabled: false },
    })),
  }),
}));

type Sent = { method: string; body?: ControlGroup };
let stored: ControlGroup[] = [];
let sent: Sent[] = [];
let refuse: Response | undefined;

const member = (pointId: string | null, position: number, value: number) => ({
  pointId,
  position,
  value,
  equipmentName: pointId ? 'A 燈' : 'B 燈',
  pointName: pointId === 'dim' ? '調光' : '開關',
  valid: pointId !== null,
});

beforeEach(() => {
  stored = [
    {
      id: 'g',
      revision: 3,
      name: '會議',
      members: [member('dim', 0, 60), member(null, 1, 1)],
    },
  ];
  sent = [];
  refuse = undefined;
  vi.stubGlobal('fetch', async (request: Request) => {
    if (request.method === 'GET') return Response.json(stored);
    const id = new URL(request.url).pathname.split('/').at(-1)!;
    const body =
      request.method === 'PUT'
        ? ((await request.json()) as ControlGroup)
        : undefined;
    sent.push({ method: request.method, body });
    if (refuse) return refuse;
    if (!body) {
      stored = stored.filter((item) => item.id !== id);
      return new Response(null, { status: 204 });
    }
    const before = stored.find((item) => item.id === id);
    if ((before?.revision ?? 0) !== body.revision)
      return Response.json({}, { status: 409 });
    const saved = {
      id,
      revision: body.revision + 1,
      name: body.name,
      members: body.members.map(({ pointId, value }, index) =>
        member(pointId, index, value),
      ),
    };
    stored = [...stored.filter((item) => item.id !== id), saved];
    return Response.json(saved);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = (editing = true) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ControlGroups editing={editing} />
    </QueryClientProvider>,
  );

it('列出成員各自的值；點位已刪除的成員保留原本名稱並提示失效', async () => {
  open();
  const slider = await screen.findByRole<HTMLInputElement>('slider');
  expect(slider.value).toBe('60');
  expect(
    screen.getByText('已失效，套用時略過').closest('tr')?.textContent,
  ).toBe('B 燈開關—已失效，套用時略過—✕');
  expect(screen.getByText(/有 1 個成員失效/)).toBeTruthy();
  expect(screen.getByText('2 個點位')).toBeTruthy();
});

it('拖動滑桿時不送出，放開才儲存；失效成員以位置帶回', async () => {
  open();
  const slider = await screen.findByRole('slider');
  fireEvent.change(slider, { target: { value: '70' } });
  fireEvent.change(slider, { target: { value: '80' } });
  expect(sent).toEqual([]);
  fireEvent.pointerUp(slider);
  await waitFor(() => expect(stored[0].revision).toBe(4));
  expect(sent[0].body).toEqual({
    revision: 3,
    name: '會議',
    members: [
      { pointId: 'dim', value: 80 },
      { pointId: null, value: 1, position: 1 },
    ],
  });
});

it('連續修改依序儲存，不會與自己的上一次衝突', async () => {
  open();
  const slider = await screen.findByRole('slider');
  fireEvent.change(slider, { target: { value: '80' } });
  fireEvent.pointerUp(slider);
  fireEvent.click(screen.getByRole('button', { name: '加入 A 燈 開關' }));
  await waitFor(() => expect(sent).toHaveLength(2));
  await waitFor(() => expect(stored[0].revision).toBe(5));
  expect(
    stored[0].members.map(({ pointId, value }) => [pointId, value]),
  ).toEqual([
    ['dim', 80],
    [null, 1],
    ['sw', 1],
  ]);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('他人已修改時說明並改回伺服器的內容', async () => {
  open();
  const slider = await screen.findByRole('slider');
  stored = [{ ...stored[0], revision: 9, members: [member('dim', 0, 10)] }];
  fireEvent.change(slider, { target: { value: '80' } });
  fireEvent.pointerUp(slider);
  expect((await screen.findByRole('alert')).textContent).toContain(
    '其他人已修改或刪除',
  );
  await waitFor(() =>
    expect(screen.getByRole<HTMLInputElement>('slider').value).toBe('10'),
  );
});

it('同名在畫面上擋下，不送出', async () => {
  stored = [...stored, { id: 'h', revision: 1, name: '下班', members: [] }];
  open();
  const name = await screen.findByRole('textbox', { name: /名稱/ });
  fireEvent.change(name, { target: { value: '下班' } });
  fireEvent.blur(name);
  expect(screen.getByRole('alert').textContent).toBe('已有同名群組');
  expect(sent).toEqual([]);
});

it('使用中的群組刪除被拒時列出使用它的連動與排程', async () => {
  refuse = Response.json(
    {
      code: 'inUse',
      detail: '群組正在被連動或排程使用，請先移除引用。',
      users: [{ kind: 'schedule', id: 's', name: '每日會議' }],
    },
    { status: 409 },
  );
  open();
  fireEvent.click(await screen.findByRole('button', { name: '刪除群組' }));
  await answerConfirm(true);
  expect((await screen.findByRole('alert')).textContent).toContain(
    '排程「每日會議」',
  );
});

it('檢視時不能修改', async () => {
  open(false);
  expect((await screen.findByRole<HTMLInputElement>('slider')).disabled).toBe(
    true,
  );
  expect(
    screen.queryByRole('button', { name: /新增|加入|刪除|移除/ }),
  ).toBeNull();
});

it('新增群組取不重複的預設名稱並選取它', async () => {
  open();
  fireEvent.click(await screen.findByRole('button', { name: '＋ 新增群組' }));
  expect(screen.getByRole('region', { name: '群組 新群組 2' })).toBeTruthy();
});

it('移除成員後立即儲存', async () => {
  open();
  fireEvent.click(
    await screen.findByRole('button', { name: '移除 A 燈 調光' }),
  );
  await waitFor(() => expect(stored[0].revision).toBe(4));
  expect(stored[0].members.map(({ pointId }) => pointId)).toEqual([null]);
});

it('搜尋只列出符合的點位，全部加入只加尚未加入的', async () => {
  open();
  const search = await screen.findByRole('searchbox', {
    name: '搜尋設備或點位',
  });
  fireEvent.change(search, { target: { value: '沒有這個' } });
  expect(screen.getByText('沒有符合條件的可控制點位。')).toBeTruthy();
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: '全部加入' })
      .disabled,
  ).toBe(true);
  fireEvent.change(search, { target: { value: '開關' } });
  fireEvent.click(screen.getByRole('button', { name: '全部加入' }));
  expect(screen.getByText('已加入')).toBeTruthy();
  await waitFor(() => expect(stored[0].members).toHaveLength(3));
});

it('開關點位用選單選值，選了就儲存', async () => {
  stored = [{ ...stored[0], members: [member('sw', 0, 1)] }];
  open();
  const select = await screen.findByRole('combobox', {
    name: 'A 燈 開關 的值',
  });
  fireEvent.change(select, { target: { value: '0' } });
  await waitFor(() => expect(stored[0].members[0].value).toBe(0));
});
