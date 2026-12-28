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

async function show() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <DeviceFileEditor /> },
      { path: '/other', element: <p>其他頁面</p> },
    ],
    { initialEntries: ['/'] },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole('row', { name: /三迴路電表/ });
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
