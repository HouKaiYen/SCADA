// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerConfirm } from '@/shared/test';
import { CommunicationPage } from './CommunicationPage';

const { syncModbus, added } = vi.hoisted(() => ({
  /** 同步成功後伺服器多出的連線 */
  added: [] as { id: string }[],
  syncModbus: vi.fn<(before: unknown, after: unknown) => Promise<void>>(),
}));
vi.mock('@/features/communication', async (importActual) => ({
  ...(await importActual<typeof import('@/features/communication')>()),
  loadConnections: () => [
    {
      id: 'c1',
      transport: 'tcp',
      host: '192.168.1.10',
      port: 502,
      timeoutMs: 1000,
      retries: 1,
      devices: [],
    },
    {
      id: 'c2',
      transport: 'rtu',
      serialPort: 'COM3',
      baudRate: 9600,
      parity: 'none',
      stopBits: 1,
      timeoutMs: 1000,
      retries: 1,
      devices: [],
    },
    ...added,
  ],
  syncModbus,
  syncBacnet: () => Promise.resolve(),
  DiagnosticReadingsProvider: ({ children }: { children: ReactNode }) =>
    children,
  BacnetDevices: ({ startNew }: { startNew: boolean }) => (
    <p>BACnet {startNew ? '新增中' : '清單'}</p>
  ),
  ModuleSection: ({
    connectionId,
    startNew,
  }: {
    connectionId: string;
    startNew: boolean;
  }) => (
    <p>
      模組清單 {connectionId}
      {startNew && '，新增中'}
    </p>
  ),
}));
vi.mock('@/features/equipment', async (importActual) => ({
  ...(await importActual<typeof import('@/features/equipment')>()),
  loadEquipmentData: () => ({
    modules: [
      {
        id: 'm1',
        connectionId: 'c2',
        name: 'M1',
        unitId: 1,
        online: true,
        status: 'partial',
      },
    ],
    addresses: [],
    equipment: [],
    points: [],
  }),
  saveEquipmentData: () => undefined,
}));

beforeEach(() => {
  syncModbus.mockReset().mockResolvedValue();
  added.length = 0;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const show = () => {
  const client = new QueryClient();
  vi.spyOn(client, 'refetchQueries').mockResolvedValue();
  return render(
    <QueryClientProvider client={client}>
      <CommunicationPage />
    </QueryClientProvider>,
  );
};
const click = (name: string | RegExp, index = 0) =>
  fireEvent.click(screen.getAllByRole('button', { name })[index]!);

describe('CommunicationPage', () => {
  it('選擇類型後開啟對應的新增表單，BACnet 交給 BACnet 區塊', () => {
    const { container } = show();
    click('＋ 新增連線');
    click(/Modbus RTU/);
    expect(container.querySelectorAll('form')).toHaveLength(1);
    expect(
      screen
        .getByRole('region', { name: 'Modbus RTU 匯流排' })
        .querySelector('form'),
    ).not.toBeNull();
    click('＋ 新增連線');
    click(/BACnet\/IP/);
    expect(container.querySelectorAll('form')).toHaveLength(0);
    expect(screen.getByText('BACnet 新增中')).toBeTruthy();
  });

  it('編輯連線送出後同步並顯示訊息', async () => {
    show();
    const row = screen
      .getAllByRole('button', { name: '編輯' })[0]!
      .closest('tr');
    click(/^0 個/);
    const expanded = row?.nextElementSibling;
    click('編輯');
    const dialog = screen.getByRole('dialog', { name: /編輯/ });
    expect(expanded?.textContent).toContain('模組清單 c1');
    expect(row?.nextElementSibling).toBe(expanded);
    fireEvent.submit(within(dialog).getByRole('form'));
    expect(await screen.findByText(/^已更新「/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row?.nextElementSibling).toBe(expanded);
    expect(syncModbus).toHaveBeenCalledOnce();
  });

  it('儲存被拒時留在彈窗並保留草稿，取消不再送出', async () => {
    syncModbus.mockRejectedValueOnce(new Error('伺服器拒絕'));
    show();
    click('編輯');
    const dialog = within(screen.getByRole('dialog', { name: /編輯/ }));
    const ip = dialog.getByLabelText<HTMLInputElement>('IP');
    fireEvent.change(ip, { target: { value: '192.168.1.11' } });
    fireEvent.submit(dialog.getByRole('form'));
    expect((await dialog.findByRole('alert')).textContent).toContain(
      '伺服器拒絕',
    );
    expect(ip.value).toBe('192.168.1.11');
    fireEvent.click(dialog.getByRole('button', { name: '取消' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('192.168.1.10')).toBeTruthy();
    expect(syncModbus).toHaveBeenCalledOnce();
  });

  it('同步失敗時顯示原因', async () => {
    syncModbus.mockImplementation(() =>
      Promise.reject(new Error('伺服器拒絕')),
    );
    show();
    click('刪除');
    await answerConfirm(true);
    expect(await screen.findByText(/伺服器拒絕|儲存失敗/)).toBeTruthy();
  });

  /** 填好新的 TCP 連線並儲存。 */
  function addConnection(container: HTMLElement) {
    click('＋ 新增連線');
    click(/Modbus TCP/);
    fireEvent.change(screen.getByLabelText(/^IP/), {
      target: { value: '192.168.10.51' },
    });
    fireEvent.submit(container.querySelector('form')!);
  }

  it('新增連線儲存後展開它並打開新增模組的表單；收合再展開不會重開', async () => {
    syncModbus.mockImplementation((_, after) => {
      added.push(
        (after as { connections: { id: string }[] }).connections.at(-1)!,
      );
      return Promise.resolve();
    });
    const { container } = show();
    addConnection(container);
    expect(await screen.findByText(/^模組清單 .+，新增中$/)).toBeTruthy();
    expect(screen.getByText(/請接著新增通訊模組/)).toBeTruthy();
    click(/^0 個 ▲/);
    click(/^0 個 ▼/, 1);
    expect(screen.getByText(/^模組清單/).textContent).not.toContain('新增中');
  });

  it('新增連線被拒絕時保留表單，不打開新增模組', async () => {
    syncModbus.mockRejectedValue(new Error('伺服器拒絕'));
    const { container } = show();
    addConnection(container);
    expect(await screen.findByText(/伺服器拒絕/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/^IP/).value).toBe(
      '192.168.10.51',
    );
    expect(screen.queryByText(/^模組清單/)).toBeNull();
  });

  it('模組部分中斷時，連線也顯示部分中斷', () => {
    show();
    const row = screen.getByText(/COM3/).closest('tr')!;
    expect(within(row).getByText('部分中斷')).toBeTruthy();
  });

  it('底下仍有模組的連線不可刪除；可展開模組清單', async () => {
    show();
    click('刪除', 1);
    await waitFor(() =>
      expect(screen.getByText(/底下仍有 1 個通訊模組/)).toBeTruthy(),
    );
    expect(syncModbus).not.toHaveBeenCalled();
    click(/^1 個/);
    expect(screen.getByText('模組清單 c2')).toBeTruthy();
  });
});
