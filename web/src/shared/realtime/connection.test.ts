import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RealtimeConnection,
  subscribePage,
  subscribeScreen,
  type HubLike,
} from './connection';

type Handler = (...args: unknown[]) => void;

function fakeHub() {
  const handlers = new Map<string, Set<Handler>>();
  const lifecycle: Record<string, ((error?: Error) => void)[]> = {
    reconnecting: [],
    reconnected: [],
    close: [],
  };
  const hub = {
    start: vi.fn(() => Promise.resolve()),
    stop: vi.fn(() => Promise.resolve()),
    invoke: vi.fn(() => Promise.resolve()),
    on: (event: string, handler: Handler) => {
      handlers.set(event, (handlers.get(event) ?? new Set()).add(handler));
    },
    off: (event: string, handler: Handler) =>
      handlers.get(event)?.delete(handler),
    onreconnecting: (callback: (error?: Error) => void) =>
      lifecycle.reconnecting.push(callback),
    onreconnected: (callback: () => void) =>
      lifecycle.reconnected.push(callback),
    onclose: (callback: (error?: Error) => void) =>
      lifecycle.close.push(callback),
  } satisfies HubLike;
  return {
    hub,
    emit: (event: string, ...args: unknown[]) =>
      handlers.get(event)?.forEach((handler) => handler(...args)),
    fire: (event: 'reconnecting' | 'reconnected' | 'close') =>
      lifecycle[event].forEach((callback) => callback()),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('RealtimeConnection', () => {
  it('斷線時狀態為重新連線中，恢復後通知重新讀取', async () => {
    const { hub, fire } = fakeHub();
    const connection = new RealtimeConnection(hub);
    const statuses: string[] = [];
    connection.subscribe(() => statuses.push(connection.status));
    const reread = vi.fn();
    connection.onReconnected(reread);

    await connection.start();
    fire('reconnecting');
    expect(connection.status).toBe('reconnecting');
    fire('reconnected');
    expect(connection.status).toBe('connected');
    expect(reread).toHaveBeenCalledOnce();
    expect(statuses).toEqual([
      'connecting',
      'connected',
      'reconnecting',
      'connected',
    ]);
  });

  it('連不上或重連放棄時稍後重新連線，成功後通知重新讀取', async () => {
    const { hub, fire } = fakeHub();
    hub.start.mockRejectedValueOnce(new Error('offline'));
    const connection = new RealtimeConnection(hub, 1000);
    const reread = vi.fn();
    connection.onReconnected(reread);

    await connection.start();
    expect(connection.status).toBe('disconnected');
    await vi.advanceTimersByTimeAsync(1000);
    expect(connection.status).toBe('connected');
    expect(reread).not.toHaveBeenCalled();

    fire('close');
    expect(connection.status).toBe('disconnected');
    await vi.advanceTimersByTimeAsync(1000);
    expect(hub.start).toHaveBeenCalledTimes(3);
    expect(connection.status).toBe('connected');
    expect(reread).toHaveBeenCalledOnce();
  });

  it('主動停止後不再重新連線', async () => {
    const { hub, fire } = fakeHub();
    const connection = new RealtimeConnection(hub, 1000);
    await connection.start();
    await connection.stop();
    fire('close');
    await vi.advanceTimersByTimeAsync(5000);
    expect(hub.start).toHaveBeenCalledOnce();
    expect(connection.status).toBe('idle');
  });
});

describe('subscribePage', () => {
  it('訂閱頁面、只轉交該頁事件，重連後重新訂閱並要求重讀快照', async () => {
    const { hub, emit, fire } = fakeHub();
    const connection = new RealtimeConnection(hub);
    await connection.start();
    const onChanges = vi.fn();
    const onSnapshotRequired = vi.fn();

    const stop = subscribePage(connection, 'lighting-3f', {
      onChanges,
      onSnapshotRequired,
    });
    await vi.waitFor(() =>
      expect(hub.invoke).toHaveBeenCalledWith('SubscribePage', 'lighting-3f'),
    );
    emit('PagePointSamplesChanged', { page: 'lighting-3f', changes: [] });
    emit('PagePointSamplesChanged', { page: 'lighting-4f', changes: [] });
    expect(onChanges).toHaveBeenCalledOnce();

    emit('PageSnapshotRequired');
    fire('reconnecting');
    fire('reconnected');
    await vi.waitFor(() => expect(hub.invoke).toHaveBeenCalledTimes(2));
    expect(onSnapshotRequired).toHaveBeenCalledTimes(2);

    stop();
    expect(hub.invoke).toHaveBeenLastCalledWith('UnsubscribePage');
    emit('PagePointSamplesChanged', { page: 'lighting-3f', changes: [] });
    expect(onChanges).toHaveBeenCalledOnce();
  });
});

describe('subscribeScreen', () => {
  it('訂閱畫面、只轉交該畫面事件，要求重讀快照與重連後重新訂閱', async () => {
    const { hub, emit, fire } = fakeHub();
    const connection = new RealtimeConnection(hub);
    await connection.start();
    const onChanges = vi.fn();
    const onSnapshotRequired = vi.fn();

    const stop = subscribeScreen(connection, 'page:hvac:p1', {
      onChanges,
      onSnapshotRequired,
    });
    await vi.waitFor(() =>
      expect(hub.invoke).toHaveBeenCalledWith(
        'SubscribeScreen',
        'page:hvac:p1',
      ),
    );
    emit('ScreenPointSamplesChanged', { screen: 'page:hvac:p1', changes: [] });
    emit('ScreenPointSamplesChanged', { screen: 'page:hvac:p2', changes: [] });
    expect(onChanges).toHaveBeenCalledExactlyOnceWith({
      screen: 'page:hvac:p1',
      changes: [],
    });

    emit('ScreenSnapshotRequired', { screen: 'page:hvac:p2' });
    expect(onSnapshotRequired).not.toHaveBeenCalled();
    emit('ScreenSnapshotRequired', { screen: 'page:hvac:p1' });
    expect(onSnapshotRequired).toHaveBeenCalledOnce();
    fire('reconnecting');
    fire('reconnected');
    await vi.waitFor(() => expect(hub.invoke).toHaveBeenCalledTimes(2));
    expect(onSnapshotRequired).toHaveBeenCalledTimes(2);

    stop();
    expect(hub.invoke).toHaveBeenLastCalledWith('UnsubscribeScreen');
    emit('ScreenPointSamplesChanged', { screen: 'page:hvac:p1', changes: [] });
    expect(onChanges).toHaveBeenCalledOnce();
  });

  it('訂閱被拒時要求重讀快照', async () => {
    const { hub } = fakeHub();
    hub.invoke.mockImplementationOnce(() =>
      Promise.reject(new Error('denied')),
    );
    const connection = new RealtimeConnection(hub);
    await connection.start();
    const onSnapshotRequired = vi.fn();

    subscribeScreen(connection, 'page:hvac:p1', {
      onChanges: vi.fn(),
      onSnapshotRequired,
    });

    await vi.waitFor(() => expect(onSnapshotRequired).toHaveBeenCalledOnce());
  });
});

it('連線啟動前訂閱的畫面，第一次連上後補訂閱並重讀快照', async () => {
  const { hub } = fakeHub();
  hub.invoke.mockRejectedValueOnce(new Error('not connected'));
  const connection = new RealtimeConnection(hub);
  const onSnapshotRequired = vi.fn();
  subscribeScreen(connection, 'overview', {
    onChanges: vi.fn(),
    onSnapshotRequired,
  });

  await connection.start();

  expect(hub.invoke).toHaveBeenCalledTimes(2);
  expect(hub.invoke).toHaveBeenLastCalledWith('SubscribeScreen', 'overview');
  expect(onSnapshotRequired).toHaveBeenCalled();
});
