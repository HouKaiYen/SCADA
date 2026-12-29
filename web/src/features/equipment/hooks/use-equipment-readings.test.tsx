// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { equipmentQuery } from '../api/equipment-queries';
import { liveReadings, loadEquipmentData } from '../api/equipment-store';
import { useEquipmentReadings } from './use-equipment-readings';

const temperature = {
  id: 'temp',
  name: '回風溫度',
  unit: '°C',
  decode: { mode: 'registers', format: 'uInt16' },
};
const item = (id: string, subsystemId: string, pageId: string | null) => ({
  id,
  name: id,
  subsystemId,
  pageId,
  revision: 1,
});
let read: string[] = [];
const server = setupServer(
  http.get('*/api/equipment', () =>
    HttpResponse.json([
      item('ahu', 'hvac', 'p'),
      item('meter', 'energy', null),
    ]),
  ),
  http.get('*/api/equipment/points', () =>
    HttpResponse.json([
      { equipmentId: 'ahu', revision: 1, points: [temperature] },
      { equipmentId: 'meter', revision: 1, points: [] },
    ]),
  ),
  http.get('*/api/meters', () =>
    HttpResponse.json([
      {
        equipmentId: 'meter',
        revision: 1,
        kind: 'water',
        moduleId: null,
        items: null,
        display: null,
        points: [],
      },
    ]),
  ),
  http.get('*/api/screens/:screen/snapshot', ({ params }) => {
    const screen = decodeURIComponent(String(params.screen));
    read.push(screen);
    return HttpResponse.json({
      screen,
      equipment:
        screen === 'page:hvac:p'
          ? [{ ...item('ahu', 'hvac', 'p'), points: [temperature] }]
          : [],
      samples:
        screen === 'page:hvac:p'
          ? [
              {
                pointId: 'temp',
                value: 26,
                quality: 'good',
                sampledAt: '2026-12-25T01:00:00Z',
              },
            ]
          : [],
      arming: [],
    });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  read = [];
});
afterAll(() => server.close());

async function open(equipmentId: string | undefined) {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const subscribed: unknown[] = [];
  const hub: HubLike = {
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
    invoke: (_method, ...args) => {
      subscribed.push(...args);
      return Promise.resolve();
    },
    on: (event, handler) => void handlers.set(event, handler),
    off: (event) => void handlers.delete(event),
    onreconnecting: () => undefined,
    onreconnected: () => undefined,
    onclose: () => undefined,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await client.fetchQuery(equipmentQuery);
  const connection = new RealtimeConnection(hub);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <RealtimeProvider connection={connection}>{children}</RealtimeProvider>
    </QueryClientProvider>
  );
  const view = renderHook(
    ({ id }: { id: string | undefined }) => {
      useEquipmentReadings(
        loadEquipmentData().equipment.find((entry) => entry.id === id),
      );
      return liveReadings.temp;
    },
    { wrapper, initialProps: { id: equipmentId } },
  );
  return { view, handlers, subscribed };
}

it('讀取並訂閱設備所在頁面，推送的新讀值會重新繪製', async () => {
  const { view, handlers, subscribed } = await open('ahu');
  await waitFor(() => expect(view.result.current).toBe(26));
  expect(subscribed).toContain('page:hvac:p');
  act(() =>
    handlers.get('ScreenPointSamplesChanged')?.({
      screen: 'page:hvac:p',
      changes: [
        {
          pointId: 'temp',
          value: 27,
          quality: 'good',
          sampledAt: '2026-12-25T01:00:05Z',
        },
      ],
    }),
  );
  expect(view.result.current).toBe(27);
});

it('水表沒有所在頁面，改用水表頁的讀值', async () => {
  const { subscribed } = await open('meter');
  await waitFor(() => expect(read).toEqual(['energy:water']));
  expect(subscribed).toContain('energy:water');
});

it('沒有選取設備時不讀取也不訂閱', async () => {
  const { subscribed } = await open(undefined);
  expect(read).toEqual([]);
  expect(subscribed).toEqual([]);
});
