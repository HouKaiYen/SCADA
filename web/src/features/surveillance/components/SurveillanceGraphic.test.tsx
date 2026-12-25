// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { SurveillanceGraphic } from './SurveillanceGraphic';

const player = vi.hoisted(() => ({ loaded: [] as string[], fail: () => {} }));
vi.mock('hls.js', () => ({
  default: class {
    static isSupported = () => true;
    static Events = { ERROR: 'error' };
    on(_name: string, handler: (event: string, data: object) => void) {
      player.fail = () => handler('error', { fatal: true });
    }
    loadSource = (src: string) => player.loaded.push(src);
    attachMedia = () => {};
    destroy = () => {};
  },
}));
vi.mock('@/features/graphics', async (original) => ({
  ...(await original<typeof import('@/features/graphics')>()),
  PinnedEquipment: () => null,
}));

const camera = (id: string, number: number, name: string) => ({
  id,
  revision: 1,
  pageId: 'p1',
  number,
  name,
  x: 50,
  y: 50,
  bearing: 0,
  fieldOfView: 70,
  configured: true,
  // 錄影主機連得上，伺服器判斷為連線中
  online: true,
  source: null,
});
const server = setupServer(
  http.get('*/api/cameras', () =>
    HttpResponse.json([
      camera('c1', 1, '大廳'),
      camera('c2', 2, '走廊'),
      { ...camera('c3', 3, '梯間'), online: false },
    ]),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  player.loaded.length = 0;
});
afterAll(() => server.close());

it('主機連得上但影像中斷時，清單也標示影像中斷；恢復後取消，其他攝影機不受影響', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, { username: 'op' } as never);
  render(
    <QueryClientProvider client={client}>
      <SurveillanceGraphic
        floor={{ id: 'p1', name: '1F' } as never}
        controlSummary={() => null}
      />
    </QueryClientProvider>,
  );
  const item = (name: string) =>
    screen.findByRole('button', { name: new RegExp(name) });
  expect((await item('大廳')).textContent).toBe('大廳CAM-01');

  await vi.waitFor(() => expect(player.loaded).toHaveLength(1));
  act(() => player.fail());
  expect((await item('大廳')).textContent).toBe('大廳影像中斷');
  expect((await item('走廊')).textContent).toBe('走廊CAM-02');

  fireEvent.playing(screen.getByLabelText('CAM-01 大廳'));
  expect((await item('大廳')).textContent).toBe('大廳CAM-01');

  act(() => player.fail());
  fireEvent.click(await item('走廊'));
  expect((await item('走廊')).textContent).toBe('走廊CAM-02');

  // 伺服器還沒更新連線狀態，但影像已經恢復播放
  expect((await item('梯間')).textContent).toBe('梯間影像中斷');
  fireEvent.click(await item('梯間'));
  fireEvent.playing(screen.getByLabelText('CAM-03 梯間'));
  expect((await item('梯間')).textContent).toBe('梯間CAM-03');
});
