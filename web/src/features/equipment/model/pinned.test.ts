// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { siteQuery } from '@/features/site';
import { canPin, isPinned } from './pinned';

const server = setupServer(
  http.get('*/api/site/configuration', () =>
    HttpResponse.json({
      revision: 1,
      plans: [],
      pages: [
        { id: '3F', name: '3F', planId: null, kind: 'plan' },
        { id: 'b', name: '消防總表', planId: null, kind: 'board' },
      ],
      subsystems: [],
    }),
  ),
);
beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'error' });
  await new QueryClient().fetchQuery(siteQuery);
});
afterAll(() => server.close());

const equipment = (subsystemId: string, pinned?: boolean) => ({
  id: 'e',
  name: '',
  pageId: '3F',
  subsystemId,
  pinned,
});

it('未設定時不顯示在旁邊', () => {
  expect(isPinned(equipment('power'))).toBe(false);
  expect(isPinned(equipment('safety'))).toBe(false);
});

it('每台設備可自行開啟或關閉', () => {
  expect(isPinned(equipment('safety', true))).toBe(true);
  expect(isPinned(equipment('power', false))).toBe(false);
});

it('照明、能源管理與電梯固定列出，不提供選擇', () => {
  expect(
    ['lighting', 'energy', 'elevator'].some((subsystemId) =>
      canPin({ subsystemId, pageId: '3F' }),
    ),
  ).toBe(false);
  expect(isPinned(equipment('lighting', true))).toBe(false);
});

it('所在頁面是點位總表的設備不放平面圖，沒有固定顯示可選', () => {
  expect(canPin({ subsystemId: 'fire', pageId: '3F' })).toBe(true);
  expect(canPin({ subsystemId: 'fire', pageId: 'b' })).toBe(false);
});
