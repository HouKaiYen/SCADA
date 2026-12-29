// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { RealtimeProvider, type RealtimeConnection } from '@/shared/realtime';
import { ElevatorMonitor } from './ElevatorMonitor';

const screenId = 'subsystem:elevator';
const elevator = (id: string, name: string, pageId: string) => ({
  id,
  name,
  subsystemId: 'elevator',
  pageId,
  points: [
    {
      id: `${id}-load`,
      name: '載重',
      unit: 'kg',
      decode: { mode: 'registers', format: 'uint16' },
    },
  ],
});
const sample = (pointId: string, value: number, version: number) => ({
  pointId,
  value,
  quality: 'good',
  version: String(version),
});
let snapshot = () =>
  HttpResponse.json({
    screen: screenId,
    equipment: [elevator('e1', '客梯', 'p1'), elevator('e2', '貨梯', 'p2')],
    samples: [sample('e1-load', 320, 1), sample('e2-load', 80, 1)],
    arming: [],
  });
const server = setupServer(
  http.get('*/api/screens/:screen/snapshot', ({ params }) =>
    params.screen === screenId
      ? snapshot()
      : new HttpResponse(null, { status: 404 }),
  ),
  http.get('*/api/elevator-cameras', () => HttpResponse.json([])),
  http.get('*/api/capabilities', () => HttpResponse.json([])),
  http.get('*/api/alarms', () => HttpResponse.json([])),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(cleanup);
afterAll(() => server.close());

function open() {
  const listeners = new Map<string, (payload: never) => void>();
  const subscribed: unknown[] = [];
  const connection = {
    invoke: async (method: string, ...args: unknown[]) => {
      subscribed.push([method, ...args]);
    },
    on: (event: string, listener: (payload: never) => void) => {
      listeners.set(event, listener);
      return () => listeners.delete(event);
    },
    onReconnected: () => () => {},
    onState: () => () => {},
  } as unknown as RealtimeConnection;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'operator',
    canControl: false,
    canEngineer: false,
    viewableSubsystems: null,
  } as never);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RealtimeProvider connection={connection}>
          <ElevatorMonitor controlSummary={() => null} />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { listeners, subscribed };
}

it('直接開啟電梯頁就列出各頁的電梯與讀值，並隨推送更新', async () => {
  const { listeners, subscribed } = open();

  expect(await screen.findByText('客梯')).toBeTruthy();
  expect(screen.getByText('貨梯')).toBeTruthy();
  expect(document.body.textContent).toContain('320');
  expect(subscribed).toContainEqual(['SubscribeScreen', screenId]);

  act(() =>
    listeners.get('ScreenPointSamplesChanged')?.({
      screen: screenId,
      changes: [sample('e2-load', 95, 2)],
    } as never),
  );
  expect(document.body.textContent).toContain('95');
});

it('讀取失敗時說明原因並可重試，不誤說尚未建立電梯', async () => {
  snapshot = () => new HttpResponse(null, { status: 500 });
  open();

  expect(await screen.findByRole('button', { name: /重試|重新/ })).toBeTruthy();
  expect(screen.queryByText(/尚未建立電梯/)).toBeNull();
});
