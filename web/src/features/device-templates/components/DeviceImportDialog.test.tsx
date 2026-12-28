// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { applySubsystemSettings } from '@/features/subsystems';
import { toTemplateFile } from '../model/device-template-file';
import { importDevices } from '../api/device-import-source';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { loadOwnTemplates } from '../api/template-library-source';
import { DeviceImportDialog } from './DeviceImportDialog';

vi.mock('../api/device-import-source', () => ({ importDevices: vi.fn() }));
vi.mock('../api/template-library-source', () => ({
  loadOwnTemplates: vi.fn(() => Promise.resolve([])),
  ownTemplatesQuery: {
    queryKey: ['device-templates'],
    queryFn: () => loadOwnTemplates(),
  },
}));

const App = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>{children}</MemoryRouter>
  </QueryClientProvider>
);

beforeAll(() => {
  // jsdom 沒有實作對話框的開啟
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});
afterEach(cleanup);
beforeAll(() =>
  applySubsystemSettings({ enabled: { energy: true }, order: [] }),
);

const file = toTemplateFile({
  id: 'pm',
  name: 'BACnet 電表',
  protocol: 'bacnet',
  subsystemId: 'energy',
  meterKind: 'electric',
  loops: 2,
  loopStride: 10,
  registerBlock: 32,
  coilBlock: 256,
  points: [{ name: '功率', area: 'analogInput', offset: 1, unit: 'kW' }],
});

it('BACnet 型號填入 IP 後可匯入，訊息列出新增的 BACnet 設備', async () => {
  vi.mocked(importDevices).mockResolvedValue({
    connections: 0,
    modules: 1,
    equipment: 2,
    points: 2,
    moduleId: 'b1',
  });
  const onImported = vi.fn();
  render(
    <App>
      <DeviceImportDialog
        connections={[]}
        data={{ modules: [], addresses: [], equipment: [], points: [] }}
        onImported={onImported}
        onCancel={vi.fn()}
      />
    </App>,
  );
  const picked = new File([file], 'pm.json');
  picked.text = () => Promise.resolve(file);
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [picked] },
  });
  fireEvent.change(await screen.findByLabelText('IP'), {
    target: { value: '192.168.10.60' },
  });

  const button = screen.getByRole<HTMLButtonElement>('button', {
    name: '匯入 2 台設備',
  });
  expect(button.disabled).toBe(false);
  fireEvent.click(button);

  await vi.waitFor(() => expect(onImported).toHaveBeenCalled());
  expect(onImported.mock.calls[0]![0]).toBe(
    '已匯入「BACnet 電表」：2 台設備、2 個點位，新增 BACnet 設備 192.168.10.60。物件已建立，設備可在 ③ 調整。',
  );
});

it('每輪讀取次數計入 32 位元點位佔用的兩個位址，只算選到的迴路', async () => {
  const meter = toTemplateFile({
    id: 'pm8',
    name: '電表',
    protocol: 'modbus',
    subsystemId: 'energy',
    meterKind: 'electric',
    loops: 8,
    loopStride: 100,
    registerBlock: 64,
    coilBlock: 512,
    points: [0, 2, 4].map((offset) => ({
      name: `P${offset}`,
      area: 'holdingRegister',
      offset,
      format: 'float32',
      unit: 'V',
    })),
  });
  render(
    <App>
      <DeviceImportDialog
        connections={[]}
        data={{ modules: [], addresses: [], equipment: [], points: [] }}
        onImported={vi.fn()}
        onCancel={vi.fn()}
      />
    </App>,
  );
  const picked = new File([meter], 'pm8.json');
  picked.text = () => Promise.resolve(meter);
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [picked] },
  });
  fireEvent.change(await screen.findByLabelText('IP'), {
    target: { value: '192.168.10.61' },
  });
  fireEvent.change(screen.getByLabelText('迴路'), { target: { value: '1-3' } });
  expect(screen.getByText(/每輪讀取 3 次（逐點 18）/)).toBeTruthy();
});

it('伺服器拒絕時列出原因，改動欄位後清除', async () => {
  vi.mocked(importDevices).mockRejectedValue(new Error('位址已存在'));
  render(
    <App>
      <DeviceImportDialog
        connections={[]}
        data={{ modules: [], addresses: [], equipment: [], points: [] }}
        onImported={vi.fn()}
        onCancel={vi.fn()}
      />
    </App>,
  );
  const picked = new File([file], 'pm.json');
  picked.text = () => Promise.resolve(file);
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [picked] },
  });
  fireEvent.change(await screen.findByLabelText('IP'), {
    target: { value: '192.168.10.60' },
  });
  fireEvent.click(screen.getByRole('button', { name: '匯入 2 台設備' }));
  expect(await screen.findByText('位址已存在')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('IP'), {
    target: { value: '192.168.10.61' },
  });
  expect(screen.queryByText('位址已存在')).toBeNull();
});

it('可直接選內建設定檔，也可改用電腦中的檔案', async () => {
  render(
    <App>
      <DeviceImportDialog
        connections={[]}
        data={{ modules: [], addresses: [], equipment: [], points: [] }}
        onImported={vi.fn()}
        onCancel={vi.fn()}
      />
    </App>,
  );
  const list = screen.getByRole<HTMLSelectElement>('combobox', {
    name: '設備設定檔',
  });
  const option = within(list).getByRole<HTMLOptionElement>('option', {
    name: '八迴路電表 PM-8',
  });
  fireEvent.change(list, { target: { value: option.value } });

  expect(screen.getByLabelText<HTMLInputElement>('設備名稱').value).toBe(
    '八迴路電表 PM-8-L{n}',
  );
  expect(screen.getByText(/核對/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('IP'), {
    target: { value: '192.168.10.50' },
  });
  expect(list.value).toBe(option.value);
  expect(screen.getByRole('button', { name: '匯入 8 台設備' })).toBeTruthy();

  const picked = new File([file], 'pm.json');
  picked.text = () => Promise.resolve(file);
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [picked] },
  });
  expect(await screen.findByText('pm.json')).toBeTruthy();
  expect(list.value).toBe('');
  expect(screen.queryByText(/核對/)).toBeNull();
});

it('清單列出自己匯入的設定檔，選用時不提醒核對內建位址', async () => {
  vi.mocked(loadOwnTemplates).mockResolvedValue([
    {
      id: 'own1',
      revision: 1,
      name: '三迴路電表',
      protocol: 'modbus',
      subsystemId: 'energy',
      loops: 3,
      loopStride: 100,
      registerBlock: 32,
      coilBlock: 512,
      points: [{ name: '電量', area: 'holdingRegister', offset: 0, unit: '' }],
    },
  ]);
  render(
    <App>
      <DeviceImportDialog
        connections={[]}
        data={{ modules: [], addresses: [], equipment: [], points: [] }}
        onImported={vi.fn()}
        onCancel={vi.fn()}
      />
    </App>,
  );
  await screen.findByRole('group', { name: '自己匯入的' });
  fireEvent.change(screen.getByRole('combobox', { name: '設備設定檔' }), {
    target: { value: 'own1' },
  });
  expect(screen.getByLabelText<HTMLInputElement>('設備名稱').value).toBe(
    '三迴路電表-L{n}',
  );
  expect(screen.queryByText(/核對/)).toBeNull();
});
