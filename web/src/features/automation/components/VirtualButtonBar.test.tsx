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
import { sessionQuery } from '@/features/auth';
import { VirtualButtonBar } from './VirtualButtonBar';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const button = (id: string, name: string, extra: object = {}) => ({
  id,
  revision: 1,
  name,
  kind: 'button',
  subsystemId: 'lighting',
  placement: { scope: 'subsystem', pageId: null },
  state: 0,
  canPress: true,
  ...extra,
});

function open(
  session: { canControl: boolean; visitor?: boolean },
  buttons: object[] = [button('b1', '全棟全關')],
  pressed: object = {},
) {
  const request = vi.fn((input: Request) =>
    Promise.resolve(
      input.method === 'POST'
        ? Response.json(pressed, { status: 201 })
        : Response.json(buttons),
    ),
  );
  vi.stubGlobal('fetch', request);
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, session as never);
  render(
    <QueryClientProvider client={client}>
      <VirtualButtonBar subsystemId="lighting" pageId="p" />
    </QueryClientProvider>,
  );
  return request;
}

const find = (name = /全棟全關/) =>
  screen.findByRole<HTMLButtonElement>('button', { name });

it('有控制權的帳號可以按虛擬按鍵', async () => {
  open({ canControl: true });
  expect((await find()).disabled).toBe(false);
});

it('沒有控制權的帳號看得到按鍵但不能按', async () => {
  open({ canControl: false });
  expect((await find()).disabled).toBe(true);
});

it('有控制權但不是這個子系統的，也不能按', async () => {
  open({ canControl: true }, [button('b1', '全棟全關', { canPress: false })]);
  expect((await find()).disabled).toBe(true);
});

it('訪客不顯示按鍵，也不讀取', () => {
  const request = open({ canControl: false, visitor: true });
  expect(screen.queryByRole('button')).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it('本頁專屬排在共用前面，其他頁與其他子系統的不顯示', async () => {
  open({ canControl: true }, [
    button('b1', '全棟全開'),
    button('b2', '會議', { placement: { scope: 'page', pageId: 'p' } }),
    button('b3', '別頁', { placement: { scope: 'page', pageId: 'q' } }),
    button('b4', '空調', { subsystemId: 'hvac' }),
  ]);
  await find(/全棟全開/);
  expect(screen.getAllByRole('button').map((item) => item.textContent)).toEqual(
    ['會議', '全棟全開'],
  );
});

it('按下後列出觸發的連動與失敗的設備及原因', async () => {
  const request = open({ canControl: true }, undefined, {
    name: '全棟全關',
    kind: 'button',
    value: 1,
    outcome: 'executed',
    rules: ['下班'],
    results: [
      { pointId: 'a', device: 'A 燈', target: '開關', ok: true, reason: null },
      {
        pointId: 'b',
        device: 'B 燈',
        target: '開關',
        ok: false,
        reason: '寫入失敗',
      },
    ],
  });
  fireEvent.click(await find());
  const status = await screen.findByRole('status');
  expect(status.textContent).toContain(
    '「全棟全關」：觸發 1 條連動，1 項完成，1 項失敗。',
  );
  expect(status.textContent).toContain('B 燈 開關：寫入失敗');
  expect(status.querySelector('details')?.open).toBe(true);
  expect(
    request.mock.calls.filter(([input]) => input.method === 'POST'),
  ).toHaveLength(1);
});

it('沒有連動使用與連動全部暫停各有說明', async () => {
  const base = {
    name: '走道',
    kind: 'switch',
    value: 1,
    rules: [],
    results: [],
  };
  open({ canControl: true }, undefined, { ...base, outcome: 'noRules' });
  fireEvent.click(await find());
  expect((await screen.findByRole('status')).textContent).toContain(
    '「走道」開：沒有已啟用的連動使用這顆按鍵。',
  );
  cleanup();
  open({ canControl: true }, undefined, { ...base, outcome: 'paused' });
  fireEvent.click(await find());
  expect((await screen.findByRole('status')).textContent).toContain(
    '連動全部暫停中，沒有執行。',
  );
});

it('無法送出時說明原因', async () => {
  open({ canControl: true });
  const pressing = await find();
  vi.stubGlobal('fetch', (input: Request) =>
    Promise.resolve(
      input.method === 'POST'
        ? new Response(null, { status: 403 })
        : Response.json([button('b1', '全棟全關')]),
    ),
  );
  fireEvent.click(pressing);
  await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
});
