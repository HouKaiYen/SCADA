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

function open(canControl: boolean) {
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
  client.setQueryData(sessionQuery.queryKey, { canControl } as never);
  render(
    <QueryClientProvider client={client}>
      <VirtualButtonBar subsystemId="lighting" pageId="p" />
    </QueryClientProvider>,
  );
  return request;
}

it('可控制的帳號看得到虛擬按鍵', () => {
  open(true);
  expect(screen.getByRole('button', { name: /全棟全關/ })).toBeTruthy();
});

it('沒有控制權限（含訪客）時不顯示，也不讀取連動開關', () => {
  const request = open(false);
  expect(screen.queryByRole('button')).toBeNull();
  expect(request).not.toHaveBeenCalled();
});
