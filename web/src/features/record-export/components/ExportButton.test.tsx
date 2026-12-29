// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { sessionQuery, type Session } from '@/features/auth';
import { ExportLimitError } from '../model/collect';
import * as file from '../model/export-file';
import type { ExportSheet } from '../model/table';
import { ExportButton, type ExportContext } from './ExportButton';

const recorded: unknown[] = [];
let recordStatus = 204;
const server = setupServer(
  http.post(
    new URL('/api/exports', window.location.href).href,
    async ({ request }) => {
      recorded.push(await request.json());
      return new HttpResponse(null, { status: recordStatus });
    },
  ),
);
const save = vi.spyOn(file, 'saveFile').mockImplementation(() => {});
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  recorded.length = 0;
  recordStatus = 204;
  save.mockClear();
  cleanup();
});
afterAll(() => server.close());

const sheet = (rows: number): ExportSheet => ({
  name: '警報歷史',
  headers: ['值'],
  rows: Array.from({ length: rows }, (_, index) => [index]),
});

function show(
  load: (context: ExportContext) => Promise<readonly ExportSheet[]> = () =>
    Promise.resolve([sheet(350)]),
  { empty = false, session = {} as Partial<Session> } = {},
) {
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, {
    viewOnly: false,
    ...session,
  } as Session);
  render(
    <QueryClientProvider client={client}>
      <ExportButton content="alarm-history" empty={empty} load={load} />
    </QueryClientProvider>,
  );
  return screen.getByRole<HTMLButtonElement>('button', { name: '匯出' });
}
const choose = (button: HTMLElement, format: string) => {
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('menuitem', { name: new RegExp(format) }));
};

it('選格式後讀取全部、留下紀錄，再下載含紀錄名稱與時間的檔案', async () => {
  choose(show(), 'CSV');
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(recorded).toEqual([
    { content: 'alarm-history', format: 'csv', rows: 350 },
  ]);
  expect(save.mock.calls[0]![1]).toMatch(/^警報歷史_\d{8}-\d{6}\.csv$/);
  expect(screen.getByRole('status').textContent).toContain('已匯出 350 筆');
});

it('選單可用鍵盤操作，Esc 關閉後焦點回到按鈕', () => {
  const button = show();
  fireEvent.click(button);
  const items = screen.getAllByRole('menuitem');
  expect(items.map((item) => item.textContent)).toEqual([
    'Excel（.xlsx）',
    'CSV（.csv）',
    'JSON（.json）',
  ]);
  expect(document.activeElement).toBe(items[0]);
  fireEvent.keyDown(items[0]!, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(items[1]);
  fireEvent.keyDown(items[1]!, { key: 'ArrowUp' });
  fireEvent.keyDown(items[0]!, { key: 'ArrowUp' });
  expect(document.activeElement).toBe(items[2]);
  fireEvent.keyDown(items[2]!, { key: 'Escape' });
  expect(screen.queryByRole('menu')).toBeNull();
  expect(document.activeElement).toBe(button);
});

it('按選單以外的地方會關閉選單', () => {
  fireEvent.click(show());
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('menu')).toBeNull();
});

it('沒有紀錄時停用並說明原因', () => {
  expect(show(undefined, { empty: true }).disabled).toBe(true);
  expect(screen.getByText('沒有可匯出的紀錄')).toBeTruthy();
});

it.each([
  [{ viewOnly: true }, '登入已到期'],
  [{ visitor: true }, '請先登入'],
])('不能匯出的身分提示登入，不讀取也不產生檔案 %o', async (session, text) => {
  const load = vi.fn(() => Promise.resolve([sheet(1)]));
  choose(show(load, { session }), 'Excel');
  expect(screen.getByRole('alert').textContent).toContain(text);
  expect(screen.getByRole('link', { name: /登入/ })).toBeTruthy();
  expect(load).not.toHaveBeenCalled();
  expect(recorded).toEqual([]);
});

it('讀取中顯示進度，取消後不留紀錄也不下載', async () => {
  let signal: AbortSignal | undefined;
  const button = show((context) => {
    signal = context.signal;
    context.onProgress(1200);
    return new Promise((_, reject) =>
      context.signal.addEventListener('abort', () =>
        reject(new DOMException('', 'AbortError')),
      ),
    );
  });
  choose(button, 'JSON');
  expect((await screen.findByRole('status')).textContent).toContain(
    '已讀 1,200 筆',
  );
  expect(button.disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '取消' }));
  expect(signal!.aborted).toBe(true);
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toContain('已取消'),
  );
  expect(save).not.toHaveBeenCalled();
  expect(recorded).toEqual([]);
});

it.each([
  ['讀取失敗', () => Promise.reject(new Error('連線中斷')), '匯出失敗'],
  ['超過上限', () => Promise.reject(new ExportLimitError()), '100,000'],
  [
    '多張工作表合計超過上限',
    () => Promise.resolve([sheet(60_000), sheet(40_001)]),
    '100,000',
  ],
  ['讀到的結果是空的', () => Promise.resolve([sheet(0)]), '沒有可匯出'],
])('%s時不記錄也不下載', async (_, load, text) => {
  choose(show(load), 'CSV');
  expect((await screen.findByRole('alert')).textContent).toContain(text);
  expect(save).not.toHaveBeenCalled();
  expect(recorded).toEqual([]);
});

it('無法記錄時不下載', async () => {
  recordStatus = 503;
  choose(show(), 'CSV');
  expect((await screen.findByRole('alert')).textContent).toContain(
    '無法記錄這次匯出',
  );
  expect(save).not.toHaveBeenCalled();
});

it('完成的訊息幾秒後自動消失；失敗的訊息保留到使用者關閉', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const button = show();
    choose(button, 'CSV');
    await vi.waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('已匯出'),
    );
    act(() => void vi.advanceTimersByTime(5000));
    expect(screen.queryByRole('status')).toBeNull();

    recordStatus = 503;
    choose(button, 'CSV');
    await vi.waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    act(() => void vi.advanceTimersByTime(60_000));
    fireEvent.click(screen.getByRole('button', { name: '關閉訊息' }));
    expect(screen.queryByRole('alert')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
