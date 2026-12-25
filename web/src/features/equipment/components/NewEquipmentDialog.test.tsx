// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { siteQuery } from '@/features/site';
import type { EquipmentData } from '../model/equipment';
import { NewEquipmentDialog } from './NewEquipmentDialog';

// 消防只配置點位總表，給排水有平面圖頁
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
        { id: 'fire', enabled: true, pageIds: ['b'] },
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

function open() {
  const onCreate = vi.fn();
  render(
    <MemoryRouter>
      <NewEquipmentDialog
        data={
          { equipment: [], points: [], modules: [] } as unknown as EquipmentData
        }
        defaultSubsystem="fire"
        onCreate={onCreate}
        onCancel={vi.fn()}
      />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText('設備名稱'), {
    target: { value: 'R型受信總機' },
  });
  return onCreate;
}
const create = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: /^(新增|建立)/ });

it('消防只有點位總表時仍可新增受信總機，不必選頁面', () => {
  const onCreate = open();
  fireEvent.change(screen.getByLabelText('類型'), {
    target: { value: 'panel' },
  });
  expect(screen.queryByLabelText('頁面')).toBeNull();
  fireEvent.click(create());
  expect(onCreate).toHaveBeenCalledWith({
    name: 'R型受信總機',
    subsystemId: 'fire',
    pageId: '',
    firePanel: true,
  });
});

it('其他設備沒有平面圖頁時說明原因並可前往設定', () => {
  open();
  expect(create().disabled).toBe(true);
  expect(screen.getByText(/沒有平面圖頁/)).toBeTruthy();
  expect(
    screen
      .getByRole('link', { name: '前往「子系統及頁面」' })
      .getAttribute('href'),
  ).toBe('/engineering?step=pages');
});
