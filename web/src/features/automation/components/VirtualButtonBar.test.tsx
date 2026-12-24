// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { saveButtons } from '@/features/virtual-buttons';
import { VirtualButtonBar } from './VirtualButtonBar';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(session: { canControl: boolean; visitor?: boolean }) {
  saveButtons([
    {
      id: 'b1',
      name: '全棟全關',
      kind: 'press',
      subsystemId: 'lighting',
      placement: { scope: 'subsystem' },
    } as never,
  ]);
  const request = vi.fn(() =>
    Promise.resolve(Response.json({ paused: false })),
  );
  vi.stubGlobal('fetch', request);
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, session as never);
  render(
    <QueryClientProvider client={client}>
      <VirtualButtonBar subsystemId="lighting" pageId="p" />
    </QueryClientProvider>,
  );
  return request;
}

const button = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: /全棟全關/ });

it('有控制權的帳號可以按虛擬按鍵', () => {
  open({ canControl: true });
  expect(button().disabled).toBe(false);
});

it('沒有控制權的帳號看得到按鍵但不能按', () => {
  open({ canControl: false });
  expect(button().disabled).toBe(true);
});

it('訪客不顯示按鍵，也不讀取連動開關', () => {
  const request = open({ canControl: false, visitor: true });
  expect(screen.queryByRole('button')).toBeNull();
  expect(request).not.toHaveBeenCalled();
});
