// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { alarmGroupsQuery } from '@/features/alarms';
import type { BoardPageRef } from '@/features/site';
import { loadTestEquipment, loadTestSite } from '../test-equipment';
import { setBoardShows } from './board-pages';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  localStorage.clear();
});
afterAll(() => server.close());

const board = (subsystemId: string): BoardPageRef => ({
  subsystemId,
  subsystemName: subsystemId,
  page: { id: 'p', name: '總表', kind: 'board' },
});
const item = { kind: 'equipment', id: 'pump' } as const;

beforeEach(async () => {
  await loadTestSite((...handlers) => server.use(...handlers));
  await loadTestEquipment((...handlers) => server.use(...handlers));
  await serverGroups([]);
});

/** 伺服器上的警報群組讀入同步快取。 */
async function serverGroups(groups: unknown[]) {
  server.use(
    http.get('*/api/alarm-groups', () =>
      HttpResponse.json({ revision: 1, groups }),
    ),
  );
  await new QueryClient().fetchQuery(alarmGroupsQuery);
}

/** 回傳目前內容並記錄儲存的內容。 */
function stored(version: number, sections: unknown[]) {
  const sent: { version: number; sections: unknown }[] = [];
  server.use(
    http.get('*/api/subsystem-graphics/:s/pages/p/board', () =>
      HttpResponse.json({ version, sections }),
    ),
    http.put(
      '*/api/subsystem-graphics/:s/pages/p/board',
      async ({ request }) => {
        const body = (await request.json()) as (typeof sent)[number];
        sent.push(body);
        return HttpResponse.json({ ...body, version: body.version + 1 });
      },
    ),
  );
  return sent;
}

it('勾選時讀最新內容，加到第一個分區最後並帶版本儲存', async () => {
  const sent = stored(4, [
    { id: 'a', title: '甲', items: [{ kind: 'group', id: 'g' }] },
    { id: 'b', title: '乙', items: [] },
  ]);
  const saved = await setBoardShows(board('water'), item, true);
  expect(sent).toEqual([
    {
      version: 4,
      sections: [
        { id: 'a', title: '甲', items: [{ kind: 'group', id: 'g' }, item] },
        { id: 'b', title: '乙', items: [] },
      ],
    },
  ]);
  expect(saved.version).toBe(5);
});

it('沒有分區時建立「未分區」', async () => {
  const sent = stored(0, []);
  await setBoardShows(board('water'), item, true);
  expect(sent[0].sections).toMatchObject([{ title: '未分區', items: [item] }]);
});

it('取消勾選移除該格', async () => {
  const sent = stored(2, [{ id: 'a', title: '甲', items: [item] }]);
  await setBoardShows(board('water'), item, false);
  expect(sent).toEqual([
    { version: 2, sections: [{ id: 'a', title: '甲', items: [] }] },
  ]);
});

it('已經是勾選的狀態時不儲存', async () => {
  const sent = stored(2, [{ id: 'a', title: '甲', items: [item] }]);
  await setBoardShows(board('water'), item, true);
  expect(sent).toEqual([]);
});

it('消防尚未儲存過的總表以受信總機群組為基礎加入', async () => {
  await serverGroups([
    {
      id: 'g',
      name: '3F 火警',
      level: '重大',
      pageId: null,
      category: null,
      icon: null,
      members: [{ pointId: 'smoke', code: null }],
    },
  ]);
  const sent = stored(0, []);
  await setBoardShows(board('fire'), item, true);
  expect(sent[0].sections).toMatchObject([
    { title: '受信總機', items: [{ kind: 'group', id: 'g' }, item] },
  ]);
});
