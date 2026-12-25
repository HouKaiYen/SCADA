// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { RealtimeConnection, type HubLike } from './connection';
import {
  RealtimeProvider,
  useScreenSubscription,
} from './use-screen-subscription';

afterEach(cleanup);

function connection() {
  const hub = {
    start: vi.fn(() => Promise.resolve()),
    stop: vi.fn(() => Promise.resolve()),
    invoke: vi.fn(() => Promise.resolve()),
    on: vi.fn(),
    off: vi.fn(),
    onreconnecting: vi.fn(),
    onreconnected: vi.fn(),
    onclose: vi.fn(),
  } satisfies HubLike;
  return { hub, value: new RealtimeConnection(hub) };
}

it('依畫面訂閱，換畫面時改訂新畫面並要求重讀快照，沒有畫面時取消訂閱', () => {
  const { hub, value } = connection();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <RealtimeProvider connection={value}>{children}</RealtimeProvider>
  );
  const onSnapshotRequired = vi.fn();
  const { rerender } = renderHook(
    ({ screen }: { screen: string | null }) =>
      useScreenSubscription(screen, { onChanges: vi.fn(), onSnapshotRequired }),
    { wrapper, initialProps: { screen: 'page:hvac:p1' as string | null } },
  );
  expect(hub.invoke).toHaveBeenLastCalledWith(
    'SubscribeScreen',
    'page:hvac:p1',
  );
  expect(onSnapshotRequired).not.toHaveBeenCalled();

  rerender({ screen: 'page:hvac:p2' });
  expect(hub.invoke).toHaveBeenCalledWith('UnsubscribeScreen');
  expect(hub.invoke).toHaveBeenLastCalledWith(
    'SubscribeScreen',
    'page:hvac:p2',
  );
  expect(onSnapshotRequired).toHaveBeenCalledOnce();

  rerender({ screen: null });
  expect(hub.invoke).toHaveBeenLastCalledWith('UnsubscribeScreen');
});

it('沒有提供連線時不訂閱', () => {
  expect(() =>
    renderHook(() =>
      useScreenSubscription('page:hvac:p1', {
        onChanges: vi.fn(),
        onSnapshotRequired: vi.fn(),
      }),
    ),
  ).not.toThrow();
});

it('診斷畫面才接收 ModuleReadingsChanged', () => {
  const { hub, value } = connection();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <RealtimeProvider connection={value}>{children}</RealtimeProvider>
  );
  const onReadings = vi.fn();
  const { rerender } = renderHook(
    ({ screen }: { screen: string }) =>
      useScreenSubscription(screen, {
        onChanges: vi.fn(),
        onSnapshotRequired: vi.fn(),
        onReadings,
      }),
    { wrapper, initialProps: { screen: 'page:hvac:p1' } },
  );
  const readingsHandlers = () =>
    hub.on.mock.calls.filter(([event]) => event === 'ModuleReadingsChanged');
  expect(readingsHandlers()).toHaveLength(0);

  rerender({ screen: 'diagnostic:m1' });
  const [[, handler]] = readingsHandlers() as [string, (v: unknown) => void][];
  handler({ moduleId: 'm1' });
  expect(onReadings).toHaveBeenCalledWith({ moduleId: 'm1' });
});
