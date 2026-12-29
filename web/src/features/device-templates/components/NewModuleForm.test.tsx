// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ModbusConnection } from '@/features/communication';
import { applySubsystemSettings } from '@/features/subsystems';
import {
  importDevices,
  importModuleAddresses,
} from '../api/device-import-source';
import {
  loadOwnTemplates,
  saveOwnTemplate,
} from '../api/template-library-source';
import { toTemplateFile } from '../model/device-template-file';
import type { OwnTemplate } from '../model/template-library';
import { NewModuleForm } from './NewModuleForm';

vi.mock('../api/device-import-source', () => ({
  importDevices: vi.fn(),
  importModuleAddresses: vi.fn(),
}));
vi.mock('../api/template-library-source', () => ({
  loadOwnTemplates: vi.fn(),
  saveOwnTemplate: vi.fn(),
  ownTemplatesQuery: {
    queryKey: ['device-templates'],
    queryFn: () => loadOwnTemplates(),
  },
}));

const connection: ModbusConnection = {
  id: 'c1',
  transport: 'tcp',
  host: '192.168.10.50',
  port: 502,
  devices: [],
  timeoutMs: 1000,
  retries: 1,
};
const own: OwnTemplate = {
  id: 'own1',
  revision: 1,
  name: '三迴路電表',
  protocol: 'modbus',
  subsystemId: 'energy',
  meterKind: 'electric',
  loops: 3,
  loopStride: 100,
  registerBlock: 32,
  coilBlock: 512,
  points: [
    {
      name: '電量',
      area: 'holdingRegister',
      offset: 0,
      format: 'uint32',
      unit: 'kWh',
    },
  ],
};

beforeEach(() => {
  applySubsystemSettings({ enabled: { energy: true }, order: [] });
  vi.mocked(importModuleAddresses).mockReset().mockResolvedValue({
    connections: 0,
    modules: 1,
    equipment: 0,
    points: 0,
    moduleId: 'm10',
  });
  vi.mocked(loadOwnTemplates).mockReset().mockResolvedValue([]);
  vi.mocked(saveOwnTemplate)
    .mockReset()
    .mockImplementation((item) => Promise.resolve({ ...item, revision: 1 }));
  vi.mocked(importDevices).mockReset().mockResolvedValue({
    connections: 0,
    modules: 1,
    equipment: 2,
    points: 14,
    moduleId: 'm9',
  });
});
afterEach(cleanup);

function show() {
  const calls = {
    onSubmit: vi.fn(),
    onCreated: vi.fn(),
    onImported: vi.fn(),
    onCancel: vi.fn(),
  };
  const client = new QueryClient();
  const form = (next: number) => (
    <QueryClientProvider client={client}>
      <table>
        <tbody>
          <NewModuleForm
            {...calls}
            connection={connection}
            connections={[connection]}
            modules={[
              {
                id: 'm1',
                connectionId: 'c1',
                name: 'IO-1',
                unitId: next,
                online: true,
              },
            ]}
            data={{ modules: [], addresses: [], equipment: [], points: [] }}
          />
        </tbody>
      </table>
    </QueryClientProvider>
  );
  const { rerender } = render(form(1));
  return { ...calls, refresh: (id: number) => rerender(form(id)) };
}
const list = () =>
  screen.getByRole<HTMLSelectElement>('combobox', { name: '設備設定檔' });
const field = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label);
const fill = (label: RegExp, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const choose = (name: string) =>
  fireEvent.change(list(), {
    target: {
      value: within(list()).getByRole<HTMLOptionElement>('option', { name })
        .value,
    },
  });
const save = () => fireEvent.submit(list().form!);

it('選內建設定檔後帶入名稱與讀取數量，儲存一次建立設備並展開模組', async () => {
  const calls = show();
  choose('八迴路電表 PM-8');
  fireEvent.click(screen.getByRole('button', { name: '同時建立設備與點位' }));
  expect(field(/^模組名稱/).value).toBe('八迴路電表 PM-8');
  expect(field(/^一次讀取暫存器數/).value).not.toBe('');
  expect(screen.getByText(/核對設備手冊/)).toBeTruthy();
  fill(/^迴路/, '1-2');
  expect(screen.getByText(/2 台設備、14 個點位/)).toBeTruthy();
  save();
  await vi.waitFor(() => expect(calls.onCreated).toHaveBeenCalled());
  const [plan] = vi.mocked(importDevices).mock.calls[0]!;
  expect([
    plan.row.moduleName,
    plan.row.unitId,
    plan.row.loops,
    plan.connection,
  ]).toEqual(['八迴路電表 PM-8', 2, [1, 2], { kind: 'existing', id: 'c1' }]);
  expect(calls.onImported).toHaveBeenCalledWith(
    '已新增「八迴路電表 PM-8」，並建立 2 台設備、14 個點位。',
  );
  expect(calls.onCreated).toHaveBeenCalledWith(
    'm9',
    '已一起建立 2 台設備：八迴路電表 PM-8-L1、八迴路電表 PM-8-L2。可到「③ 設備與點位」調整名稱與警報。',
  );
  expect(calls.onSubmit).not.toHaveBeenCalled();
});

it('自己填過的名稱與讀取數量照用，不被設定檔覆蓋', async () => {
  const calls = show();
  fill(/^模組名稱/, 'B1 總盤');
  choose('八迴路電表 PM-8');
  fireEvent.click(screen.getByRole('button', { name: '同時建立設備與點位' }));
  expect(field(/^模組名稱/).value).toBe('B1 總盤');
  fill(/^一次讀取暫存器數/, '20');
  save();
  await vi.waitFor(() => expect(calls.onCreated).toHaveBeenCalled());
  const [plan] = vi.mocked(importDevices).mock.calls[0]!;
  expect([plan.row.moduleName, plan.row.template.registerBlock]).toEqual([
    'B1 總盤',
    20,
  ]);
});

it('不選設定檔時只建立模組', () => {
  const calls = show();
  fill(/^模組名稱/, 'IO-2');
  save();
  expect(calls.onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'IO-2', unitId: 2 }),
    false,
  );
  expect(importDevices).not.toHaveBeenCalled();
});

it('站號重複、迴路超出範圍與子系統未啟用一次列出，不送出', () => {
  applySubsystemSettings({ enabled: { energy: false }, order: [] });
  show();
  choose('八迴路電表 PM-8');
  fireEvent.click(screen.getByRole('button', { name: '同時建立設備與點位' }));
  fill(/^Unit ID/, '1');
  fill(/^迴路/, '9');
  save();
  const items = within(screen.getByRole('alert')).getAllByRole('listitem');
  expect(items.map((item) => item.textContent)).toEqual([
    'Unit ID 1 已被「IO-1」使用',
    '迴路須為 1–8 的編號，例如 1-8 或 1,3',
    '「能源管理」子系統尚未啟用，請先在「子系統及頁面」啟用',
  ]);
  expect(importDevices).not.toHaveBeenCalled();
});

it('伺服器拒絕時列出原因並可再次儲存', async () => {
  vi.mocked(importDevices).mockRejectedValue(new Error('點位額度不足'));
  const calls = show();
  choose('八迴路電表 PM-8');
  fireEvent.click(screen.getByRole('button', { name: '同時建立設備與點位' }));
  save();
  expect(await screen.findByText('點位額度不足')).toBeTruthy();
  expect(calls.onCreated).not.toHaveBeenCalled();
  save();
  await vi.waitFor(() => expect(importDevices).toHaveBeenCalledTimes(2));
});

it('只列出 Modbus 型號，內建與自己匯入的分組', async () => {
  vi.mocked(loadOwnTemplates).mockResolvedValue([own]);
  show();
  const mine = await screen.findByRole('group', { name: '自己匯入的' });
  expect(within(mine).getByRole('option').textContent).toBe('三迴路電表');
  expect(
    within(list()).queryByRole('option', { name: 'VRV 空調閘道' }),
  ).toBeNull();
});

it('在表單中匯入的設定檔存進系統並立即選用，重名時加上編號', async () => {
  vi.mocked(loadOwnTemplates).mockResolvedValue([own]);
  show();
  await screen.findByRole('group', { name: '自己匯入的' });
  const text = toTemplateFile(own);
  const file = new File([text], 'pm3.json');
  file.text = () => Promise.resolve(text);
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  });
  await vi.waitFor(() =>
    expect(field(/^模組名稱/).value).toBe('三迴路電表 (2)'),
  );
  expect(vi.mocked(saveOwnTemplate).mock.calls[0]![0]).toMatchObject({
    name: '三迴路電表 (2)',
    revision: 0,
  });
  expect(list().selectedOptions[0]!.textContent).toBe('三迴路電表 (2)');
});

it('預設只建模組和位址，不必啟用子系統或指定設備', async () => {
  applySubsystemSettings({ enabled: { energy: false }, order: [] });
  const calls = show();
  choose('八迴路電表 PM-8');
  expect(screen.queryByLabelText(/^設備名稱/)).toBeNull();
  expect(screen.queryByLabelText(/^頁面/)).toBeNull();
  fill(/^迴路/, '9');
  save();
  expect(screen.getByRole('alert').textContent).toContain('迴路');
  expect(importModuleAddresses).not.toHaveBeenCalled();
  fill(/^迴路/, '1-2');
  expect(screen.getByText(/28 個通訊位址/)).toBeTruthy();
  save();
  await vi.waitFor(() => expect(calls.onCreated).toHaveBeenCalled());
  const [body] = vi.mocked(importModuleAddresses).mock.calls[0]!;
  expect(body).toMatchObject({
    connection: { id: 'c1' },
    module: { unitId: 2, templateName: '八迴路電表 PM-8' },
  });
  expect(body.addresses).toHaveLength(28);
  expect(body.addresses).toContainEqual({
    area: 'holdingRegister',
    offset: 113,
  });
  expect(importDevices).not.toHaveBeenCalled();
});

const enter = (extra = {}) =>
  fireEvent.keyDown(field(/^Unit ID/), { key: 'Enter', ...extra });
it('Enter 連續新增，儲存失敗保留輸入，成功才換下一站與聚焦', async () => {
  const calls = show();
  calls.onSubmit.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  fill(/^模組名稱/, 'TU5');
  fill(/^Unit ID/, '5');
  enter({ isComposing: true });
  enter({ repeat: true });
  expect(calls.onSubmit).not.toHaveBeenCalled();
  enter();
  enter();
  await vi.waitFor(() => expect(calls.onSubmit).toHaveBeenCalledTimes(1));
  expect(field(/^模組名稱/).value).toBe('TU5');
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: '儲存' })).toBeTruthy(),
  );
  enter();
  await vi.waitFor(() => expect(field(/^Unit ID/).value).toBe('6'));
  expect(field(/^模組名稱/).value).toBe('');
  expect(document.activeElement).toBe(field(/^模組名稱/));
});
it.each([false, true])(
  'Enter 保留設定檔、迴路與建立方式，建立設備 %s',
  async (all) => {
    const calls = show();
    choose('八迴路電表 PM-8');
    if (all)
      fireEvent.click(
        screen.getByRole('button', { name: '同時建立設備與點位' }),
      );
    fill(/^迴路/, '1-2');
    enter();
    await vi.waitFor(() => expect(field(/^Unit ID/).value).toBe('3'));
    expect(list().selectedOptions[0]!.textContent).toBe('八迴路電表 PM-8');
    expect(field(/^迴路/).value).toBe('1-2');
    expect(field(/^模組名稱/).value).toBe('');
    if (all) expect(field(/^設備名稱/).value).toBe('');
    else expect(screen.queryByLabelText(/^設備名稱/)).toBeNull();
    expect(calls.onCreated).not.toHaveBeenCalled();
    expect(calls.onImported).toHaveBeenCalledTimes(1);
  },
);

it('等待儲存期間鎖住表單，成功後跳過重新讀取時已被占用的下一站', async () => {
  const calls = show();
  let finish!: (value: boolean) => void;
  calls.onSubmit.mockReturnValue(
    new Promise<boolean>((resolve) => {
      finish = resolve;
    }),
  );
  fill(/^模組名稱/, 'TU5');
  fill(/^Unit ID/, '5');
  enter();
  expect(
    field(/^模組名稱/)
      .closest('form')!
      .hasAttribute('inert'),
  ).toBe(true);
  calls.refresh(6);
  finish(true);
  await vi.waitFor(() => expect(field(/^Unit ID/).value).toBe('7'));
  expect(document.activeElement).toBe(field(/^模組名稱/));
});
