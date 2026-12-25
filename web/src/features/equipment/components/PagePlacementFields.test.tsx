// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { siteQuery } from '@/features/site';
import { EquipmentPagesField } from './PagePlacementFields';

const server = setupServer(
  http.get('*/api/site/configuration', () =>
    HttpResponse.json({
      revision: 1,
      plans: [],
      pages: [
        { id: 'f', name: '3F', planId: null, kind: 'plan' },
        { id: 'b', name: '消防總表', planId: null, kind: 'board' },
      ],
      subsystems: [
        { id: 'fire', enabled: true, pageIds: ['f', 'b'] },
        { id: 'water', enabled: true, pageIds: ['f'] },
      ],
    }),
  ),
);
beforeAll(async () => {
  server.listen({ onUnhandledRequest: 'error' });
  // jsdom 沒有實作對話框的開啟
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  await new QueryClient().fetchQuery(siteQuery);
});
afterEach(cleanup);
afterAll(() => server.close());

function open(setShows = vi.fn(() => Promise.resolve())) {
  const onPlacementsChange = vi.fn();
  render(
    <EquipmentPagesField
      equipment={{ id: 'e', name: '泵', subsystemId: 'fire', pageId: 'f' }}
      onPlacementsChange={onPlacementsChange}
      boardPlacement={{ ready: () => true, shows: () => false, setShows }}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '設定（1）' }));
  return { onPlacementsChange, setShows };
}
const box = (name: string) =>
  screen.getByRole<HTMLInputElement>('checkbox', { name });

it('勾選平面圖頁改的是設備的出現頁面，勾選總表改的是總表內容', async () => {
  const { onPlacementsChange, setShows } = open();
  fireEvent.click(box('給排水 3F'));
  expect(onPlacementsChange).toHaveBeenCalledWith([
    { subsystemId: 'water', pageId: 'f' },
  ]);
  fireEvent.click(box('消防 消防總表'));
  await vi.waitFor(() =>
    expect(setShows).toHaveBeenCalledWith(
      expect.objectContaining({ subsystemId: 'fire' }),
      { kind: 'equipment', id: 'e' },
      true,
    ),
  );
  expect(onPlacementsChange).toHaveBeenCalledOnce();
});

it('總表沒有存入時顯示說明，勾選維持原狀', async () => {
  open(vi.fn(() => Promise.reject(new Error('消防總表已被其他人更新'))));
  fireEvent.click(box('消防 消防總表'));
  expect((await screen.findByRole('alert')).textContent).toBe(
    '消防總表已被其他人更新',
  );
  expect(box('消防 消防總表').checked).toBe(false);
});

it('所在頁面是點位總表的設備沒有平面圖可勾選，總表標示為所在頁面', () => {
  render(
    <EquipmentPagesField
      equipment={{ id: 'e', name: '泵', subsystemId: 'fire', pageId: 'b' }}
      onPlacementsChange={vi.fn()}
      boardPlacement={{
        ready: () => true,
        shows: () => false,
        setShows: vi.fn(),
      }}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '設定（0）' }));
  expect(screen.queryByRole('checkbox', { name: /3F/ })).toBeNull();
  expect(box('消防 消防總表').disabled).toBe(false);
  expect(screen.getByText('所在頁面')).toBeTruthy();
});
