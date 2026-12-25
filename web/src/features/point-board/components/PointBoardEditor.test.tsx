// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { loadTestEquipment } from '../test-equipment';
import { PointBoardEditor } from './PointBoardEditor';

const server = setupServer(
  http.get('*/api/alarm-groups', () =>
    HttpResponse.json({ revision: 0, groups: [] }),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

const board = '*/api/subsystem-graphics/water/pages/p/board';
const section = (title: string) => ({ id: title, title, items: [] });

function open(onDirtyChange = vi.fn()) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <PointBoardEditor
          subsystemId="water"
          page={{ id: 'p', name: '總表', kind: 'board' }}
          onDirtyChange={onDirtyChange}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onDirtyChange;
}
const button = (name: string | RegExp) => screen.findByRole('button', { name });

it('按儲存才送出，帶讀到的版本；下一次儲存帶伺服器回傳的版本', async () => {
  const sent: { version: number; sections: { title: string }[] }[] = [];
  server.use(
    http.get(board, () =>
      HttpResponse.json({ version: 3, sections: [section('甲')] }),
    ),
    http.put(board, async ({ request }) => {
      const body = (await request.json()) as (typeof sent)[number];
      sent.push(body);
      return HttpResponse.json({ ...body, version: body.version + 1 });
    }),
  );
  const onDirtyChange = open();
  fireEvent.click(await button('＋ 新增分區'));
  expect(sent).toEqual([]);
  fireEvent.click(await button('儲存圖控'));
  await screen.findByText(/已儲存/);
  expect(sent[0].version).toBe(3);
  expect(sent[0].sections.map(({ title }) => title)).toEqual(['甲', '新分區']);
  expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  fireEvent.click(await button('＋ 新增分區'));
  fireEvent.click(await button('儲存圖控'));
  await waitFor(() => expect(sent[1]?.version).toBe(4));
});

it('被別人更新（409）時說明並保留畫面內容，按重新讀取才換成伺服器內容', async () => {
  let puts = 0;
  let title = '甲';
  server.use(
    http.get(board, () =>
      HttpResponse.json({ version: 1, sections: [section(title)] }),
    ),
    http.put(board, () => {
      puts += 1;
      title = '別人的分區';
      return HttpResponse.json({ code: 'conflict' }, { status: 409 });
    }),
  );
  const onDirtyChange = open();
  fireEvent.click(await button('＋ 新增分區'));
  fireEvent.click(await button('儲存圖控'));
  expect((await screen.findByRole('alert')).textContent).toContain(
    '已被其他人更新',
  );
  expect(screen.getByRole('heading', { name: /新分區/ })).toBeTruthy();
  expect(puts).toBe(1);
  fireEvent.click(await button('重新讀取'));
  await screen.findByRole('heading', { name: /別人的分區/ });
  expect(screen.queryByRole('heading', { name: /新分區/ })).toBeNull();
  expect(onDirtyChange).toHaveBeenLastCalledWith(false);
});

it('引用的對象已不存在（400）時顯示伺服器說明', async () => {
  server.use(
    http.get(board, () => HttpResponse.json({ version: 0, sections: [] })),
    http.put(board, () =>
      HttpResponse.json(
        { errors: { sections: ['有設備或點位已不存在'] } },
        { status: 400 },
      ),
    ),
  );
  open();
  fireEvent.click(await button('＋ 新增分區'));
  fireEvent.click(await button('儲存圖控'));
  expect((await screen.findByRole('alert')).textContent).toContain(
    '有設備或點位已不存在',
  );
});

it('只能加入選了這張總表的設備，加入後移到新的分區並儲存', async () => {
  await loadTestEquipment((...handlers) => server.use(...handlers));
  const pump = { kind: 'equipment', id: 'pump' };
  let sent: { title: string; items: { id: string }[] }[] = [];
  server.use(
    http.get(board, () =>
      HttpResponse.json({
        version: 1,
        sections: [{ id: 'a', title: '未分區', items: [pump] }],
      }),
    ),
    http.put(board, async ({ request }) => {
      const body = (await request.json()) as { sections: typeof sent };
      sent = body.sections;
      return HttpResponse.json({ ...body, version: 2 });
    }),
  );
  open();
  fireEvent.click(await button('＋ 新增分區'));
  const select = await screen.findByLabelText('加入到 新分區');
  expect(select.textContent).toContain('泵');
  expect(select.textContent).not.toContain('受信總機');
  fireEvent.change(select, { target: { value: 'equipment:pump' } });
  fireEvent.click(await button('加入'));
  fireEvent.click(await button('儲存圖控'));
  await screen.findByText(/已儲存/);
  expect(sent.map(({ items }) => items.map(({ id }) => id))).toEqual([
    [],
    ['pump'],
  ]);
});
