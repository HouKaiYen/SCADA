// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { SavedVirtualMeter } from '../model/virtual-meter';
import { VirtualMeterSettings } from './VirtualMeterSettings';

vi.mock('@/features/equipment', async (original) => ({
  ...(await original<object>()),
  loadEquipmentData: () => ({
    modules: [],
    addresses: [],
    points: [],
    equipment: [
      { id: 'm1', name: '空調電表', subsystemId: 'energy', pageId: '' },
    ],
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const saved: SavedVirtualMeter = {
  id: 'v1',
  revision: 2,
  name: '空調',
  memberIds: ['m1'],
  items: ['power', 'energy'],
};

/** 改名後儲存，伺服器以 409 拒絕，重新讀取得到 latest。 */
async function rejectedWith(code: string, latest: SavedVirtualMeter) {
  vi.stubGlobal('fetch', () =>
    Promise.resolve(
      Response.json({ code, detail: '名稱已被使用' }, { status: 409 }),
    ),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <VirtualMeterSettings
      saved={[saved]}
      onReload={() => {
        view.rerender(
          <VirtualMeterSettings saved={[latest]} onReload={vi.fn()} />,
        );
        return Promise.resolve();
      }}
    />,
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  fireEvent.change(screen.getByLabelText('虛擬電表名稱'), {
    target: { value: '動力' },
  });
  fireEvent.click(screen.getByRole('button', { name: '儲存' }));
  return screen.findByRole('alert');
}
const nameField = () => screen.getByLabelText<HTMLInputElement>('虛擬電表名稱');

it('他人已修改時改顯示最新內容並說明', async () => {
  const alert = await rejectedWith('conflict', {
    ...saved,
    revision: 3,
    name: '空調（甲改的）',
  });
  expect(alert.textContent).toContain('其他人已修改或刪除');
  await vi.waitFor(() => expect(nameField().value).toBe('空調（甲改的）'));
});

it('名稱已被使用時保留輸入，可以修正後再存', async () => {
  const alert = await rejectedWith('nameTaken', saved);
  expect(alert.textContent).toContain('名稱已被使用');
  expect(nameField().value).toBe('動力');
  await vi.waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: '儲存' }).disabled,
    ).toBe(false),
  );
});

it('可選擇顯示虛功率與功率因數，勾選後依固定順序儲存', async () => {
  const bodies: unknown[] = [];
  vi.stubGlobal('fetch', async (request: Request) => {
    if (request.method === 'PUT') bodies.push(await request.json());
    return Response.json(null);
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <VirtualMeterSettings
        saved={[saved]}
        onReload={() => Promise.resolve()}
      />
    </QueryClientProvider>,
  );
  const box = (name: string) =>
    screen.getByRole<HTMLInputElement>('checkbox', { name });
  expect(box('功率').checked).toBe(true);
  expect(box('虛功率').checked).toBe(false);
  fireEvent.click(box('功率因數'));
  fireEvent.click(screen.getByRole('button', { name: '儲存' }));
  await vi.waitFor(() =>
    expect(bodies).toEqual([
      expect.objectContaining({ items: ['power', 'powerFactor', 'energy'] }),
    ]),
  );
});
