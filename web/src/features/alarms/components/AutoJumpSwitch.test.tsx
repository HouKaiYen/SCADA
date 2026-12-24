// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { AutoJumpSwitch } from './AutoJumpSwitch';

function Location() {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
}

beforeEach(() => localStorage.setItem('scada-preview-auto-jump', 'true'));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it.each([
  [true, '/monitoring/subsystems/hvac?page=p3&from=alarm'],
  [false, '/monitoring'],
])('警報事件依是否在監控總覽（%s）切換畫面', (onOverview, expected) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json([]))),
  );
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const hub: HubLike = {
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
    invoke: () => Promise.resolve(),
    on: (event, handler) => void handlers.set(event, handler),
    off: (event) => void handlers.delete(event),
    onreconnecting: () => undefined,
    onreconnected: () => undefined,
    onclose: () => undefined,
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/monitoring']}>
        <RealtimeProvider connection={new RealtimeConnection(hub)}>
          <AutoJumpSwitch onOverview={onOverview} />
          <Location />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  act(() =>
    handlers.get('AlarmEvent')?.({
      id: 'a1',
      change: 'raised',
      level: '重大',
      href: '/monitoring/subsystems/hvac?page=p3',
    }),
  );

  expect(screen.getByRole('status').textContent).toBe(expected);
});
