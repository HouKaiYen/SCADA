// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { siteQuery } from '@/features/site';
import { loadTestEquipment } from '../test-equipment';
import { useBoardGroups, useBoardPlacement } from './use-board-placement';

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

const ref = {
  subsystemId: 'fire',
  subsystemName: '消防',
  page: { id: 'b', name: '消防總表', kind: 'board' as const },
};
const item = { kind: 'equipment', id: 'pump' } as const;
const board = '*/api/subsystem-graphics/fire/pages/b/board';

async function setup(...handlers: Parameters<typeof server.use>) {
  server.use(
    http.get('*/api/site/configuration', () =>
      HttpResponse.json({
        revision: 1,
        plans: [],
        pages: [{ id: 'b', name: '消防總表', planId: null, kind: 'board' }],
        subsystems: [{ id: 'fire', enabled: true, pageIds: ['b'] }],
      }),
    ),
    ...handlers,
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await client.fetchQuery(siteQuery);
  await loadTestEquipment((...more) => server.use(...more));
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    () => ({ placement: useBoardPlacement(), groups: useBoardGroups() }),
    { wrapper },
  );
  await waitFor(() =>
    expect(hook.result.current.placement.ready(ref)).toBe(true),
  );
  return hook;
}

it('勾選狀態與群組清單取自伺服器的總表內容，儲存後跟著更新', async () => {
  let stored = {
    version: 1,
    sections: [
      { id: 's', title: '甲', items: [{ kind: 'group', id: 'g' }] as object[] },
    ],
  };
  const { result } = await setup(
    http.get(board, () => HttpResponse.json(stored)),
    http.put(board, async ({ request }) => {
      const body = (await request.json()) as typeof stored;
      stored = { ...body, version: 2 };
      return HttpResponse.json(stored);
    }),
  );
  expect(result.current.placement.shows(ref, item)).toBe(false);
  expect(result.current.groups).toEqual([
    { subsystemId: 'fire', pageId: 'b', groups: ['g'] },
  ]);
  await act(() => result.current.placement.setShows(ref, item, true));
  await waitFor(() =>
    expect(result.current.placement.shows(ref, item)).toBe(true),
  );
});

it('儲存時版本過期：說明已被更新並重新讀取，勾選依伺服器的內容', async () => {
  let version = 1;
  let reads = 0;
  const { result } = await setup(
    http.get(board, () => {
      reads += 1;
      return HttpResponse.json({ version: version++, sections: [] });
    }),
    http.put(board, () =>
      HttpResponse.json({ code: 'conflict' }, { status: 409 }),
    ),
  );
  const before = reads;
  await act(() =>
    expect(result.current.placement.setShows(ref, item, true)).rejects.toThrow(
      '消防總表已被其他人更新',
    ),
  );
  // 一次儲存前讀最新，一次衝突後重新讀取
  expect(reads).toBe(before + 2);
  expect(result.current.placement.shows(ref, item)).toBe(false);
});

it('總表被他人持有編輯登記時顯示編輯者', async () => {
  const { result } = await setup(
    http.get(board, () => HttpResponse.json({ version: 1, sections: [] })),
    http.put(board, () =>
      HttpResponse.json(
        { code: 'lockedByOther', detail: '「wang」正在編輯此圖控頁面' },
        { status: 409 },
      ),
    ),
  );
  await act(() =>
    expect(result.current.placement.setShows(ref, item, true)).rejects.toThrow(
      '「wang」正在編輯此圖控頁面',
    ),
  );
});
