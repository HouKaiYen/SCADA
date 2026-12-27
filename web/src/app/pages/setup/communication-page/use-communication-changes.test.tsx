// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { EquipmentData } from '@/features/equipment';
import { useCommunicationChanges } from './use-communication-changes';

type Sent = { data: EquipmentData };
const server = vi.hoisted(() => ({
  data: undefined as unknown,
  sync: vi.fn<(before: unknown, after: unknown) => Promise<void>>(),
}));
vi.mock('@/features/communication', async (importActual) => ({
  ...(await importActual<typeof import('@/features/communication')>()),
  loadConnections: () => [],
  syncModbus: server.sync,
  syncBacnet: () => Promise.resolve(),
}));
vi.mock('@/features/equipment', async (importActual) => ({
  ...(await importActual<typeof import('@/features/equipment')>()),
  loadEquipmentData: () => server.data,
  saveEquipmentData: () => undefined,
}));

const address = (id: string, note = '') => ({
  id,
  moduleId: 'm1',
  area: 'coil' as const,
  offset: 0,
  note,
});
const notes = (data: EquipmentData) => data.addresses.map(({ note }) => note);

let release: (() => void)[];
beforeEach(() => {
  release = [];
  server.data = {
    modules: [],
    addresses: [address('a1'), address('a2')],
    equipment: [],
    points: [],
  };
  // 儲存由測試決定何時完成；完成後伺服器才有新內容
  server.sync.mockReset().mockImplementation(
    (_, after) =>
      new Promise((resolve) =>
        release.push(() => {
          server.data = (after as Sent).data;
          resolve();
        }),
      ),
  );
});

function show() {
  const client = new QueryClient();
  vi.spyOn(client, 'refetchQueries').mockResolvedValue();
  return renderHook(() => useCommunicationChanges(() => undefined), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}
type Hook = ReturnType<typeof show>['result'];
const setNote = (result: Hook, id: string, note: string) =>
  act(() => {
    const { modules, addresses } = result.current.io;
    void result.current.changeCommunication(
      {
        modules,
        addresses: addresses.map((item) =>
          item.id === id ? { ...item, note } : item,
        ),
      },
      '',
    );
  });
const finish = async (index: number) => {
  await waitFor(() => expect(release.length).toBeGreaterThan(index));
  await act(async () => {
    release[index]();
    await Promise.resolve();
  });
};

it('前一格備註儲存中又改下一格，兩格都會存到', async () => {
  const { result } = show();
  setNote(result, 'a1', '泵浦');
  setNote(result, 'a2', '風機');
  expect(notes(result.current.io)).toEqual(['泵浦', '風機']);
  await finish(0);
  expect(notes(result.current.io)).toEqual(['泵浦', '風機']);
  await finish(1);
  expect(notes(server.data as EquipmentData)).toEqual(['泵浦', '風機']);
});

it('備註儲存中刪除另一個位址，備註與刪除都生效', async () => {
  const { result } = show();
  setNote(result, 'a1', '泵浦');
  act(() => {
    const { modules, addresses } = result.current.io;
    void result.current.changeCommunication(
      { modules, addresses: addresses.filter(({ id }) => id !== 'a2') },
      '已刪除',
    );
  });
  await finish(0);
  await finish(1);
  expect(notes(server.data as EquipmentData)).toEqual(['泵浦']);
  await waitFor(() => expect(notes(result.current.io)).toEqual(['泵浦']));
});

it('其他變更儲存中改備註，不會還原該變更', async () => {
  const { result } = show();
  act(() => {
    const { modules, addresses } = result.current.io;
    void result.current.changeCommunication(
      { modules, addresses: [...addresses, address('a3', '新增')] },
      '已新增',
    );
  });
  setNote(result, 'a1', '泵浦');
  await finish(0);
  await finish(1);
  expect(notes(server.data as EquipmentData)).toEqual(['泵浦', '', '新增']);
});
