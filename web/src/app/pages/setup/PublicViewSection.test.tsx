// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { isNetwork, PublicViewSection } from './PublicViewSection';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Saved = {
  revision: number;
  subsystems: string[];
  networks: { network: string; excluded: boolean; description: string }[];
  externalEntry: boolean;
};

function show(initial: Partial<Saved> = {}) {
  let value: Saved = {
    revision: 1,
    subsystems: [],
    networks: [],
    externalEntry: false,
    ...initial,
  };
  const saved: Saved[] = [];
  vi.stubGlobal('fetch', async (request: Request) => {
    if (request.method === 'PUT') {
      const body = (await request.json()) as Saved;
      saved.push(body);
      value = { ...body, revision: body.revision + 1 };
    }
    return Response.json(value);
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PublicViewSection subsystems={[{ id: 'ventilation', name: '通風' }]} />
    </QueryClientProvider>,
  );
  return saved;
}

const add = (label: string, button: string, text: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: button }));
};

it('只接受 /8 到 /32 的 IPv4 網段', () => {
  expect(
    ['192.168.1.0/24', '10.0.0.0/8', '192.168.1.20'].every(isNetwork),
  ).toBe(true);
  expect(
    ['192.168.1.300/24', '0.0.0.0/0', '192.168.1', 'abc'].some(isNetwork),
  ).toBe(false);
});

it('預設全部要登入；勾選後立即存到伺服器並列出可看與仍要登入的內容', async () => {
  const saved = show();
  const box = await screen.findByLabelText<HTMLInputElement>('通風');
  expect(box.checked).toBe(false);
  expect(screen.queryByText('不登入可以看')).toBeNull();
  fireEvent.click(box);
  expect(await screen.findByText(/通風的圖控與即時狀態/)).toBeTruthy();
  expect(screen.getByText(/控制設備、確認警報、攝影機畫面/)).toBeTruthy();
  expect(screen.getByText(/目前所有人都要登入/)).toBeTruthy();
  expect(saved).toEqual([
    {
      revision: 1,
      subsystems: ['ventilation'],
      networks: [],
      externalEntry: false,
    },
  ]);
  expect(screen.queryByText(/畫面範例/)).toBeNull();
});

it('內部網段與排除位址分開管理，儲存時保留原本的說明', async () => {
  const saved = show({
    subsystems: ['ventilation'],
    networks: [
      { network: '192.168.1.0/24', excluded: false, description: '機房' },
    ],
  });
  await screen.findByText('192.168.1.0/24');
  add('新增排除位址', '＋排除', '192.168.1.1');
  await waitFor(() => expect(saved).toHaveLength(1));
  expect(saved[0].networks).toEqual([
    { network: '192.168.1.0/24', excluded: false, description: '機房' },
    { network: '192.168.1.1', excluded: true, description: '' },
  ]);
  fireEvent.click(
    await screen.findByRole('button', { name: '移除 192.168.1.0/24' }),
  );
  await waitFor(() => expect(saved).toHaveLength(2));
  expect(saved[1].revision).toBe(2);
});

it('外部入口預設要登入；另外開啟時說明風險並立即儲存', async () => {
  const saved = show({ subsystems: ['ventilation'] });
  const box =
    await screen.findByLabelText<HTMLInputElement>('外部入口也可免登入查看');
  expect(box.checked).toBe(false);
  expect(screen.queryByText(/從外部連進來的人都能看到/)).toBeNull();
  fireEvent.click(box);
  expect(await screen.findByText(/從外部連進來的人都能看到通風/)).toBeTruthy();
  expect(saved[0].externalEntry).toBe(true);
  expect(screen.queryByText(/目前所有人都要登入/)).toBeNull();
});
