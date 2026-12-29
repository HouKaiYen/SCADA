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
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConflictError } from '@/shared/api';
import { answerConfirm, captureDownloads } from '@/shared/test';
import {
  deleteOwnTemplate,
  loadOwnTemplates,
  saveOwnTemplate,
} from '../api/template-library-source';
import {
  defaultNumber,
  emptyAlarm,
  loadEquipmentData,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import type { OwnTemplate } from '../model/template-library';
import { DeviceFileEditor } from './DeviceFileEditor';

vi.mock('../api/template-library-source', () => ({
  loadOwnTemplates: vi.fn(),
  saveOwnTemplate: vi.fn(),
  deleteOwnTemplate: vi.fn(),
  ownTemplatesQuery: {
    queryKey: ['device-templates'],
    queryFn: () => loadOwnTemplates(),
  },
}));

vi.mock('@/features/equipment', async (original) => ({
  ...(await original<typeof import('@/features/equipment')>()),
  loadEquipmentData: vi.fn(),
}));

const own: OwnTemplate = {
  id: 'own1',
  revision: 4,
  name: '三迴路電表',
  protocol: 'modbus',
  subsystemId: 'energy',
  meterKind: 'electric',
  loops: 3,
  loopStride: 100,
  registerBlock: 32,
  coilBlock: 512,
  points: [{ name: '電量', area: 'holdingRegister', offset: 0, unit: 'kWh' }],
};

beforeEach(() => {
  vi.mocked(loadOwnTemplates).mockReset().mockResolvedValue([own]);
  vi.mocked(deleteOwnTemplate).mockReset().mockResolvedValue(undefined);
  vi.mocked(saveOwnTemplate)
    .mockReset()
    .mockImplementation((item) =>
      Promise.resolve({ ...item, revision: item.revision + 1 }),
    );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function show(path = '/') {
  const router = createMemoryRouter(
    [
      { path: '/', element: <DeviceFileEditor /> },
      { path: '/other', element: <p>其他頁面</p> },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  if (path === '/') await screen.findByRole('row', { name: /三迴路電表/ });
  return router;
}
const row = (name: RegExp) => screen.getByRole('row', { name });
const press = (name: string, area?: HTMLElement) =>
  fireEvent.click((area ? within(area) : screen).getByRole('button', { name }));
const rename = (value: string) =>
  fireEvent.change(screen.getByLabelText(/型號名稱/), { target: { value } });

it('清單列出內建與自己匯入的型號；內建不能修改或刪除', async () => {
  await show();
  const mine = row(/三迴路電表/);
  expect(
    within(mine)
      .getAllByRole('cell')
      .slice(0, 4)
      .map((cell) => cell.textContent),
  ).toEqual(['自己匯入的', 'Modbus', '能源管理', '3']);
  const buttons = (item: HTMLElement) =>
    within(item)
      .getAllByRole('button')
      .map((button) => button.textContent);
  expect(buttons(mine)).toEqual(['編輯', '下載檔案', '刪除']);
  expect(buttons(row(/PM-8/))).toEqual(['複製一份修改', '下載檔案']);
});

it('編輯後儲存回到清單，帶修訂號', async () => {
  const downloads = captureDownloads();
  await show();
  press('編輯', row(/三迴路電表/));
  rename('三迴路電表 新版');
  press('儲存');
  expect(await screen.findByText('已儲存「三迴路電表 新版」。')).toBeTruthy();
  expect(vi.mocked(saveOwnTemplate).mock.calls[0]![0]).toMatchObject({
    id: 'own1',
    revision: 4,
    name: '三迴路電表 新版',
  });
  expect(row(/三迴路電表 新版/)).toBeTruthy();
  expect(downloads).toHaveLength(0);
});

it('儲存並匯出只在儲存成功後下載設備設定檔', async () => {
  const downloads = captureDownloads();
  vi.mocked(saveOwnTemplate).mockRejectedValueOnce(new Error('伺服器拒絕'));
  await show();
  press('編輯', row(/三迴路電表/));
  rename('匯出的設備');
  press('儲存並匯出');
  expect(await screen.findByText(/伺服器拒絕/)).toBeTruthy();
  expect(downloads).toHaveLength(0);
  press('儲存並匯出');
  await waitFor(() => expect(downloads).toHaveLength(1));
  expect(JSON.parse(await downloads[0]!.blob.text())).toMatchObject({
    format: 'scada-device-template',
    name: '匯出的設備',
  });
});

it('通訊模組分頁可匯入、儲存及匯出，檔案不帶案場識別碼', async () => {
  const downloads = captureDownloads();
  const request = vi.fn(async (request: Request) => {
    expect(new URL(request.url).pathname).toMatch(
      /^\/api\/communication-module-templates/,
    );
    if (request.method === 'GET') return Response.json([]);
    const body = await request.json();
    return Response.json({
      ...body,
      id: new URL(request.url).pathname.split('/').at(-1),
      revision: 1,
    });
  });
  vi.stubGlobal('fetch', request);
  try {
    await show();
    fireEvent.click(screen.getByRole('tab', { name: '通訊模組' }));
    await screen.findByText('尚無通訊模組設定檔。');
    const contents = {
      format: 'scada-communication-module-template',
      version: 1,
      protocol: 'bacnet',
      name: '空調模組',
      roundPauseMs: 400,
      addresses: [{ area: 'analogInput', offset: 2, note: '出水' }],
    };
    fireEvent.change(screen.getByLabelText('匯入設定檔…'), {
      target: {
        files: [new File([JSON.stringify(contents)], '空調.module.json')],
      },
    });
    expect(
      await screen.findByRole('region', { name: '編輯通訊模組設定檔' }),
    ).toBeTruthy();
    press('儲存');
    expect(await screen.findByText('已儲存「空調模組」。')).toBeTruthy();
    expect(downloads).toHaveLength(0);
    press('編輯', row(/空調模組/));
    press('儲存並匯出');
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(JSON.parse(await downloads[0]!.blob.text())).toEqual(contents);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('複製內建的一份修改，存成新的設定檔', async () => {
  await show();
  press('複製一份修改', row(/PM-8/));
  press('儲存');
  await screen.findByText(/^已儲存/);
  const [saved] = vi.mocked(saveOwnTemplate).mock.calls[0]!;
  expect([saved.name, saved.revision]).toEqual(['八迴路電表 PM-8 自訂', 0]);
  expect(saved.id).not.toBe('tpl-pm8');
  expect(row(/^八迴路電表 PM-8 內建/)).toBeTruthy();
});

it('有問題時列出且不可儲存', async () => {
  await show();
  press('開新檔');
  rename('空白');
  expect(screen.getByText('至少需要一個點位')).toBeTruthy();
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: '儲存' }).disabled,
  ).toBe(true);
});

it('他人已更新時保留填寫的內容並說明', async () => {
  vi.mocked(saveOwnTemplate).mockRejectedValue(
    new ConflictError('revisionConflict', '資料已被其他人更新'),
  );
  await show();
  press('編輯', row(/三迴路電表/));
  rename('我的修改');
  press('儲存');
  expect(await screen.findByText(/內容已被他人更新/)).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>(/型號名稱/).value).toBe(
    '我的修改',
  );
});

it('未儲存時返回清單或換頁前先確認', async () => {
  const router = await show();
  press('編輯', row(/三迴路電表/));
  rename('改到一半');
  press('返回清單');
  await answerConfirm(false);
  expect(screen.getByLabelText(/型號名稱/)).toBeTruthy();
  void router.navigate('/other');
  press('放棄並離開', await screen.findByRole('alertdialog'));
  expect(await screen.findByText('其他頁面')).toBeTruthy();
});

it('刪除前確認並說明不影響已建好的設備', async () => {
  await show();
  press('刪除', row(/三迴路電表/));
  expect(await screen.findByText(/已經建好的設備不受影響/)).toBeTruthy();
  await answerConfirm(true);
  await waitFor(() =>
    expect(deleteOwnTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'own1', revision: 4 }),
    ),
  );
  await waitFor(() =>
    expect(screen.queryByRole('row', { name: /三迴路電表/ })).toBeNull(),
  );
});

it('下載的檔案不含識別碼與修訂號', async () => {
  const downloads = captureDownloads();
  await show();
  press('下載檔案', row(/三迴路電表/));
  expect(downloads[0]!.name).toBe('三迴路電表.json');
  const content = JSON.parse(await downloads[0]!.blob.text()) as object;
  expect(Object.keys(content)).not.toContain('revision');
  expect(Object.keys(content)).not.toContain('id');
});

it('匯入檔案有問題時顯示原因', async () => {
  await show();
  const file = new File(['{}'], 'x.json');
  file.text = () => Promise.resolve('{}');
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  });
  expect(await screen.findByText('x.json：不是型號範本檔')).toBeTruthy();
});

/** 模組 m 上有兩台風機與一台水泵；風機的故障用暫存器位元 */
function siteData(): EquipmentData {
  const names = ['風機 1', '風機 2', '水泵'];
  const point = (
    equipmentId: string,
    pointName: string,
    offset: number,
    extra: Partial<Point>,
  ): Point => ({
    id: equipmentId + pointName,
    addressId: `a${offset}`,
    equipmentId,
    pointName,
    writable: false,
    decode: defaultNumber,
    offText: '',
    onText: '',
    unit: '',
    alarm: emptyAlarm,
    ...extra,
  });
  const fault: Partial<Point> = {
    decode: { kind: 'registerBit', bit: 3, invert: true },
    offText: '正常',
    onText: '故障',
    alarm: {
      enabled: true,
      condition: 'on',
      threshold: '',
      text: '',
      level: '重大',
    },
  };
  return {
    modules: [
      {
        id: 'm',
        connectionId: 'c',
        name: '三迴路電表',
        unitId: 1,
        online: true,
      },
    ],
    addresses: [0, 1, 10, 11, 20].map((offset) => ({
      id: `a${offset}`,
      moduleId: 'm',
      area: 'holdingRegister',
      offset,
      note: '',
    })),
    equipment: names.map((name) => ({
      id: name,
      name,
      subsystemId: 'ventilation',
      pageId: 'p',
    })),
    points: [
      point('風機 1', '轉速', 0, { unit: 'rpm' }),
      point('風機 1', '故障', 1, fault),
      point('風機 2', '轉速', 10, { unit: 'rpm' }),
      point('風機 2', '故障', 11, fault),
      point('水泵', '壓力', 20, { unit: 'bar' }),
    ],
  };
}

it('由模組帶入設備的設定，檢查後儲存成新的設定檔', async () => {
  vi.mocked(loadEquipmentData).mockReturnValue(siteData());
  const router = await show('/?module=m');
  const name = await screen.findByLabelText<HTMLInputElement>(/型號名稱/);
  expect(name.value).toBe('三迴路電表 (2)');
  expect(screen.getByText(/由「風機 1」等 2 台設備建立/)).toBeTruthy();
  expect(screen.getByLabelText('請確認').textContent).toContain(
    '沒有帶入「水泵」',
  );
  const faultRow = screen.getByDisplayValue('故障').closest('tr')!;
  expect(within(faultRow).getByText('位元 3')).toBeTruthy();
  expect(faultRow.querySelector('select')).toBeTruthy();
  expect(
    screen.getByText(
      '位元 3｜反向；狀態 正常／故障；警報 重大｜故障｜文字依新設備產生',
    ),
  ).toBeTruthy();
  expect(saveOwnTemplate).not.toHaveBeenCalled();

  press('儲存');
  expect(await screen.findByText('已儲存「三迴路電表 (2)」。')).toBeTruthy();
  expect(vi.mocked(saveOwnTemplate).mock.calls[0]![0]).toMatchObject({
    revision: 0,
    loops: 2,
    loopStride: 10,
    points: [
      { name: '轉速', unit: 'rpm' },
      {
        name: '故障',
        settings: { decode: { kind: 'registerBit', bit: 3, invert: true } },
      },
    ],
  });
  // 重新整理不再帶入
  await waitFor(() => expect(router.state.location.search).toBe(''));
});

it('可改選其他設備；修改過時先確認', async () => {
  vi.mocked(loadEquipmentData).mockReturnValue(siteData());
  await show('/?module=m');
  await screen.findByDisplayValue('三迴路電表 (2)');
  rename('改過');
  const choose = () =>
    fireEvent.change(screen.getByLabelText('以哪些設備建立'), {
      target: { value: '1' },
    });
  choose();
  await answerConfirm(false);
  expect(screen.getByDisplayValue('改過')).toBeTruthy();
  choose();
  await answerConfirm(true);
  expect(await screen.findByDisplayValue('壓力')).toBeTruthy();
  expect(screen.queryByDisplayValue('改過')).toBeNull();
});

it('模組還沒有設備點位時說明並顯示清單', async () => {
  vi.mocked(loadEquipmentData).mockReturnValue({ ...siteData(), points: [] });
  await show('/?module=m');
  expect(
    await screen.findByText('這個模組還沒有設備點位，請先在 ③ 建立。'),
  ).toBeTruthy();
  expect(row(/三迴路電表/)).toBeTruthy();
});
