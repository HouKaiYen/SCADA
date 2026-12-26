// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest';
import { createQueryClient } from '@/shared/api';
import { ControlConflicts } from './ControlConflicts';
import { OperationLog } from './OperationLog';

const at = (path: string) => new URL(path, window.location.href).href;
const command = {
  at: '2026-12-26T01:00:00Z',
  source: 'manual',
  name: '王小明',
  when: null,
  value: 1,
  valueText: '開',
};
const operation = (id: string) => ({
  id,
  at: '2026-12-26T01:00:00Z',
  source: 'manual',
  actor: '王小明',
  target: `設備 ${id}`,
  action: 'control',
  value: 1,
  valueText: '開',
  result: 'success',
  reason: null,
  detail: null,
  scheduledAt: null,
});
const conflict = (id: string) => ({
  id,
  target: `設備 ${id}`,
  first: command,
  second: command,
  final: true,
});

const cursors: (string | null)[] = [];
/** 每頁 2 筆，由新到舊；游標是上一頁最後一筆 */
let ids: number[] = [];
const paged = (item: (id: string) => object) =>
  function respond({ request }: { request: Request }) {
    const before = new URL(request.url).searchParams.get('before');
    cursors.push(before);
    const rest = before ? ids.filter((id) => id < Number(before)) : ids;
    const page = rest.slice(0, 2);
    return HttpResponse.json({
      items: page.map((id) => item(String(id))),
      next: rest.length > 2 ? String(page.at(-1)) : null,
    });
  };
const server = setupServer(
  http.get(at('/api/operation-log'), paged(operation)),
  http.get(at('/api/control-conflicts'), paged(conflict)),
  http.all('*', () => new HttpResponse(null, { status: 404 })),
);
beforeAll(() => server.listen());
beforeEach(() => {
  ids = [4, 3, 2, 1];
  cursors.length = 0;
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
afterAll(() => server.close());

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const names = () =>
  screen.getAllByText(/^設備 \d+$/).map(({ textContent }) => textContent);

it.each([
  ['操作紀錄', OperationLog],
  ['控制衝突', ControlConflicts],
])(
  '%s：只有第一頁時自動更新，載入更早的紀錄後暫停，回到最新後恢復',
  async (_name, List) => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <List />
      </QueryClientProvider>,
    );
    await screen.findByText('設備 4');
    ids = [5, ...ids];
    await pass(15_000);
    await screen.findByText('設備 5');
    expect(screen.queryByRole('button', { name: '回到最新' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '載入更早的紀錄' }));
    await screen.findByText('設備 3');
    expect(names()).toEqual(['設備 5', '設備 4', '設備 3', '設備 2']);

    // 暫停期間不重抓已載入的每一頁
    const before = cursors.length;
    ids = [6, ...ids];
    await pass(40_000);
    expect(cursors).toHaveLength(before);

    // 接著往前載入，不重複也不漏列
    fireEvent.click(screen.getByRole('button', { name: '載入更早的紀錄' }));
    await screen.findByText('設備 1');
    expect(names()).toEqual([5, 4, 3, 2, 1].map((id) => `設備 ${id}`));

    fireEvent.click(screen.getByRole('button', { name: '回到最新' }));
    await screen.findByText('設備 6');
    expect(names()).toEqual(['設備 6', '設備 5']);
    ids = [7, ...ids];
    await pass(15_000);
    await screen.findByText('設備 7');
  },
);
