// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RealtimeConnection, type HubLike } from './connection';
import { RealtimeStatusNotice } from './RealtimeStatusNotice';

afterEach(cleanup);

describe('RealtimeStatusNotice', () => {
  it('斷線時顯示重新連線中，恢復後消失', async () => {
    const lifecycle: Record<string, (() => void)[]> = {
      reconnecting: [],
      reconnected: [],
    };
    const hub: HubLike = {
      start: vi.fn(() => Promise.resolve()),
      stop: vi.fn(() => Promise.resolve()),
      invoke: vi.fn(() => Promise.resolve()),
      on: vi.fn(),
      off: vi.fn(),
      onreconnecting: (callback) =>
        void lifecycle.reconnecting.push(() => callback()),
      onreconnected: (callback) =>
        void lifecycle.reconnected.push(() => callback()),
      onclose: vi.fn(),
    };
    const connection = new RealtimeConnection(hub);
    await connection.start();
    render(<RealtimeStatusNotice connection={connection} />);
    expect(screen.queryByRole('status')).toBeNull();

    act(() => lifecycle.reconnecting.forEach((callback) => callback()));
    expect(screen.getByRole('status').textContent).toBe('連線中斷，重新連線中');
    act(() => lifecycle.reconnected.forEach((callback) => callback()));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
