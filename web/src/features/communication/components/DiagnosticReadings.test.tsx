// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import type { ModuleReadingsPush } from '../api/module-readings-source';
import {
  DiagnosticReadingsProvider,
  useModuleReadings,
} from './DiagnosticReadings';

vi.mock('../api/module-readings-source', async (original) => ({
  ...(await original<object>()),
  loadModuleReadings: vi.fn((moduleId: string) =>
    Promise.resolve({
      [`${moduleId}-1`]: { reading: { value: 1 }, at: 1000 },
    }),
  ),
}));

afterEach(cleanup);

function Table({ id }: { id: string }) {
  const { readings, paused } = useModuleReadings(id);
  return (
    <output aria-label={id}>
      {JSON.stringify(readings[`${id}-1`] ?? null)}
      {paused ? '暫停' : ''}
    </output>
  );
}

function setup() {
  const handlers = new Map<string, (value: unknown) => void>();
  const invoke = vi.fn(() => Promise.resolve());
  const hub = {
    start: vi.fn(() => Promise.resolve()),
    stop: vi.fn(() => Promise.resolve()),
    invoke,
    on: (event: string, handler: (value: unknown) => void) =>
      void handlers.set(event, handler),
    off: vi.fn(),
    onreconnecting: vi.fn(),
    onreconnected: vi.fn(),
    onclose: vi.fn(),
  } satisfies HubLike;
  const connection = new RealtimeConnection(hub);
  const client = new QueryClient();
  const view = (ids: string[]) => (
    <QueryClientProvider client={client}>
      <RealtimeProvider connection={connection}>
        <DiagnosticReadingsProvider>
          {ids.map((id) => (
            <Table key={id} id={id} />
          ))}
        </DiagnosticReadingsProvider>
      </RealtimeProvider>
    </QueryClientProvider>
  );
  const push = (value: ModuleReadingsPush) =>
    act(() => handlers.get('ModuleReadingsChanged')!(value));
  return { invoke, view, push };
}

it('展開時載入快照並訂閱，推送更新讀值，收起後改訂剩下的模組，全部收起即取消', async () => {
  const { invoke, view, push } = setup();
  const { rerender } = render(view(['a', 'b']));
  expect(
    await screen.findByText('{"value":1}', { selector: '[aria-label="a"]' }),
  ).toBeTruthy();
  expect(invoke).toHaveBeenLastCalledWith('SubscribeScreen', 'diagnostic:a,b');

  push({
    moduleId: 'a',
    readAt: new Date(5000).toISOString(),
    changes: [{ addressId: 'a-1', value: 7 }],
  });
  expect(screen.getByLabelText('a').textContent).toBe('{"value":7}');

  rerender(view(['a']));
  expect(invoke).toHaveBeenLastCalledWith('SubscribeScreen', 'diagnostic:a');

  rerender(view([]));
  expect(invoke).toHaveBeenLastCalledWith('UnsubscribeScreen');
});

it('超過 4 個展開時只訂閱最近的 4 個，較早者標示暫停', async () => {
  const { invoke, view } = setup();
  render(view(['a', 'b', 'c', 'd', 'e']));
  await screen.findByText('{"value":1}暫停');
  expect(invoke).toHaveBeenLastCalledWith(
    'SubscribeScreen',
    'diagnostic:b,c,d,e',
  );
});
