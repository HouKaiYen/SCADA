// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { PageSaveBar, PageSaveProvider } from '@/shared/ui';
import { SubsystemSettingsPage } from './SubsystemSettingsPage';

const server = setupServer();
beforeAll(() => {
  // jsdom 沒有實作對話框的開關
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;
const configuration = {
  revision: 1,
  plans: [],
  pages: [{ id: 'p3', name: '3F', planId: null }],
  subsystems: [{ id: 'lighting', enabled: true, pageIds: ['p3'] }],
};

it('會刪除版面時先列出子系統與頁面；取消不儲存，確認後帶 removeLayouts 儲存', async () => {
  const bodies: { removeLayouts?: boolean }[] = [];
  server.use(
    http.get(at('/api/site/configuration'), () =>
      HttpResponse.json(configuration),
    ),
    http.put(at('/api/site/configuration'), async ({ request }) => {
      const body = (await request.json()) as { removeLayouts?: boolean };
      bodies.push(body);
      return body.removeLayouts
        ? HttpResponse.json({ ...configuration, revision: 2 })
        : HttpResponse.json(
            {
              code: 'layoutsInUse',
              detail: '有圖控版面會被刪除。',
              layouts: [
                {
                  subsystemId: 'lighting',
                  subsystemName: '照明',
                  pageId: 'p3',
                  pageName: '3F',
                },
              ],
            },
            { status: 409 },
          );
    }),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <PageSaveProvider>
        <PageSaveBar />
        <SubsystemSettingsPage
          equipmentHref={(id) => id}
          onOpenEquipment={() => undefined}
        />
      </PageSaveProvider>
    </QueryClientProvider>,
  );
  fireEvent.change(await screen.findByDisplayValue('3F'), {
    target: { value: '3 樓' },
  });
  const save = screen.getByRole('button', { name: '儲存' });

  fireEvent.click(save);
  expect(await screen.findByText('照明／3F')).toBeTruthy();
  expect(screen.getByText(/設備與點位不會刪除/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '取消' }));
  expect(screen.queryByText('照明／3F')).toBeNull();
  expect(screen.getByText('設定未儲存。')).toBeTruthy();
  expect(bodies).toHaveLength(1);

  fireEvent.click(save);
  fireEvent.click(
    await screen.findByRole('button', { name: '刪除版面並儲存' }),
  );
  expect(await screen.findByText(/^已儲存/)).toBeTruthy();
  expect(bodies.map((body) => body.removeLayouts)).toEqual([
    undefined,
    undefined,
    true,
  ]);
});
