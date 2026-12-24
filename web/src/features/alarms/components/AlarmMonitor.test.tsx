// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { AlarmMonitor } from './AlarmMonitor';

function fakeHub() {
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
  return {
    connection: new RealtimeConnection(hub),
    emit: (event: string, ...args: unknown[]) =>
      act(() => handlers.get(event)?.(...args)),
  };
}

function view(connection: RealtimeConnection, element: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <RealtimeProvider connection={connection}>{element}</RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const alarm = {
  id: 'a1',
  change: 'raised',
  level: '重大',
  text: '空調箱故障',
  subsystemId: 'hvac',
  pageName: '3F',
  equipmentName: 'AHU-01',
  raisedAt: '2026-12-24T01:00:00Z',
  href: null,
  acknowledgedBy: null,
  acknowledgedAt: null,
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json([]))),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('警報事件彈窗，他人確認後關閉', () => {
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);
  expect(screen.queryByText('空調箱故障')).toBeNull();

  emit('AlarmEvent', alarm);
  expect(screen.getByText('空調箱故障')).toBeTruthy();

  emit('AlarmEvent', { ...alarm, change: 'acknowledged' });
  expect(screen.queryByText('空調箱故障')).toBeNull();
});

it('重大警報重複發聲，他人確認後停止', () => {
  const close = vi.fn(() => Promise.resolve());
  const oscillator = () => ({
    frequency: { value: 0 },
    connect: (next: { connect: () => object }) => next,
    start: vi.fn(),
    stop: vi.fn(),
  });
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function () {
      return {
        currentTime: 0,
        state: 'running',
        destination: {},
        close,
        createOscillator: oscillator,
        createGain: () => ({
          gain: {
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
        }),
      };
    }),
  );
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);

  emit('AlarmEvent', alarm);
  expect(AudioContext).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();

  emit('AlarmEvent', { ...alarm, change: 'acknowledged' });
  expect(close).toHaveBeenCalledOnce();
});
