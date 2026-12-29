// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import type { VideoSource } from '../model/cameras';
import { useSourceDraft } from './use-source-draft';

const camera = (name: string, revision: number) =>
  ({ id: 'c1', name, revision, url: '' }) as unknown as VideoSource;

it('儲存途中又修改時保留後來的內容並標示未儲存', async () => {
  let finish: () => void = () => undefined;
  const onDirtyChange = vi.fn();
  const { result } = renderHook(
    () =>
      useSourceDraft({
        saved: [camera('原本', 1)],
        queryKey: ['test'],
        read: () => Promise.resolve([]),
        save: (_, items) =>
          new Promise((resolve) => {
            finish = () => {
              const stored = [{ ...items[0], revision: 2 }];
              resolve({ base: stored, items: stored });
            };
          }),
        onDirtyChange,
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={new QueryClient()}>
          {children}
        </QueryClientProvider>
      ),
    },
  );
  const rename = (name: string) =>
    act(() =>
      result.current.update((items) => items.map((x) => ({ ...x, name }))),
    );
  rename('送出的');
  let done: Promise<unknown> = Promise.resolve();
  act(() => void (done = result.current.submit()));
  rename('後來的');
  await act(async () => {
    finish();
    await done;
  });
  expect(result.current.items).toEqual([camera('後來的', 2)]);
  expect(onDirtyChange).toHaveBeenLastCalledWith(true);
});
