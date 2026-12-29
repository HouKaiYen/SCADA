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

// 消防只配置點位總表，給排水有平面圖頁與點位總表，空調沒有頁面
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
        { id: 'water', enabled: true, pageIds: ['b', 'f'] },
        { id: 'hvac', enabled: true, pageIds: [] },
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

function open(
  subsystem = 'fire',
  equipment: unknown[] = [],
  onUseTemplate?: () => void,
) {
  const onCreate = vi.fn();
  render(
    <MemoryRouter>
      <NewEquipmentDialog
        data={
          { equipment, points: [], modules: [] } as unknown as EquipmentData
        }
        defaultSubsystem={subsystem}
        onCreate={onCreate}
        onUseTemplate={onUseTemplate}
        onCancel={vi.fn()}
      />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText('設備名稱'), {
    target: { value: 'R型受信總機' },
  });
  return onCreate;
}

it('從新增設備切換到設定檔流程時，不會手動建立設備', () => {
  const useTemplate = vi.fn();
  const onCreate = open('fire', [], useTemplate);
  fireEvent.click(screen.getByRole('button', { name: '從設備設定檔建立' }));
  expect(useTemplate).toHaveBeenCalledOnce();
  expect(onCreate).not.toHaveBeenCalled();
});
const create = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: /^(新增|建立)/ });

const pageOptions = () =>
  [...screen.getByLabelText<HTMLSelectElement>('頁面').options].map(
    ({ textContent }) => textContent,
  );

it('子系統只有點位總表時自動選好，不需選類型', () => {
  const onCreate = open();
  expect(pageOptions()).toEqual(['消防總表（點位總表）']);
  expect(screen.queryByLabelText('類型')).toBeNull();
  fireEvent.click(create());
  expect(onCreate).toHaveBeenCalledWith({
    name: 'R型受信總機',
    subsystemId: 'fire',
    pageId: 'b',
  });
});

it('平面圖頁排在點位總表前面，預設選平面圖頁', () => {
  open('water');
  expect(pageOptions()).toEqual(['3F', '消防總表（點位總表）']);
  expect(screen.getByLabelText<HTMLSelectElement>('頁面').value).toBe('f');
});

it('子系統沒有任何頁面時說明原因並可前往設定', () => {
  open('hvac');
  expect(create().disabled).toBe(true);
  expect(screen.getByText(/沒有頁面/)).toBeTruthy();
  expect(
    screen
      .getByRole('link', { name: '前往「子系統及頁面」' })
      .getAttribute('href'),
  ).toBe('/engineering?step=pages');
});

it('同一子系統同一頁面已有相同名稱時在視窗內提示，換頁或改名後可建立', () => {
  const onCreate = open('water', [
    { id: 'e', name: 'r型受信總機', subsystemId: 'water', pageId: 'f' },
  ]);
  fireEvent.change(screen.getByLabelText('頁面'), { target: { value: 'f' } });
  expect(screen.getByText('此頁面已有相同名稱的設備')).toBeTruthy();
  expect(create().disabled).toBe(true);

  fireEvent.change(screen.getByLabelText('頁面'), { target: { value: 'b' } });
  expect(screen.queryByText('此頁面已有相同名稱的設備')).toBeNull();
  fireEvent.click(create());
  expect(onCreate).toHaveBeenCalledTimes(1);
});
