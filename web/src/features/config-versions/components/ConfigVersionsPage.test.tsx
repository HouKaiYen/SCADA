// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest';
import { createQueryClient, toApiError } from '@/shared/api';
import { downloadProjectFile, importProjectFile } from '../api/config-versions';
import { ConfigVersionsPage } from './ConfigVersionsPage';

// jsdom 的檔案不能由測試的 fetch 送出；上傳與檢查由 config-versions.mjs 端到端驗證
vi.mock('../api/config-versions', async (original) => ({
  ...(await original<object>()),
  importProjectFile: vi.fn(),
  downloadProjectFile: vi.fn(),
}));

const server = setupServer();
const requests: { method: string; path: string; body: unknown }[] = [];
let versions: object[];
let restoreStatus = 200;
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  requests.length = 0;
  restoreStatus = 200;
  versions = [
    version('a', '還原「初版」之前', { kind: 'auto' }),
    version('b', '通訊與設備完成', { note: '第一階段' }),
    version('c', '舊軟體的存檔', { compatible: false }),
  ];
  server.use(
    http.get('*/api/config/versions', () => HttpResponse.json(versions)),
    http.all('*/api/config/*', async ({ request }) => {
      const body: unknown =
        request.method === 'DELETE' ? null : await request.json();
      const path = new URL(request.url).pathname;
      requests.push({ method: request.method, path, body });
      if (path.endsWith('restorations') && restoreStatus !== 200)
        return HttpResponse.json(
          { code: 'restoreFailed', detail: '存檔內容無法套用' },
          { status: restoreStatus },
        );
      return HttpResponse.json({});
    }),
    http.delete('*/api/config/versions/:id', ({ request }) => {
      requests.push({
        method: 'DELETE',
        path: new URL(request.url).pathname,
        body: null,
      });
      return new HttpResponse(null, { status: 204 });
    }),
  );
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
  cleanup();
});
afterAll(() => server.close());

function version(id: string, name: string, extra: object = {}) {
  return {
    id,
    name,
    note: null,
    kind: 'manual',
    savedBy: 'engineer',
    savedAt: '2026-12-25T07:00:00Z',
    compatible: true,
    ...extra,
  };
}

const open = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <ConfigVersionsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const row = async (name: string) =>
  within((await screen.findByText(name)).closest('tr')!);

it('清單標示類型與說明，不相容的存檔不能還原，自動存檔不能刪除', async () => {
  open();
  const automatic = await row('還原「初版」之前');
  expect(automatic.getByText('自動')).toBeTruthy();
  expect(automatic.queryByRole('button', { name: '刪除' })).toBeNull();
  expect((await row('通訊與設備完成')).getByText('第一階段')).toBeTruthy();
  const old = (await row('舊軟體的存檔')).getByRole('button', {
    name: '還原成這份設定',
  });
  expect((old as HTMLButtonElement).disabled).toBe(true);
});

it('存檔：名稱必填，送出後清空輸入', async () => {
  open();
  const save = await screen.findByRole('button', { name: '存檔' });
  fireEvent.click(save);
  expect(screen.getByRole('alert').textContent).toBe('名稱不可空白');
  const name = screen.getByLabelText<HTMLInputElement>('名稱');
  fireEvent.change(name, { target: { value: ' 圖控完成 ' } });
  fireEvent.click(save);
  expect((await screen.findByRole('status')).textContent).toContain('圖控完成');
  expect(requests).toEqual([
    {
      method: 'POST',
      path: '/api/config/versions',
      body: { name: '圖控完成', note: '' },
    },
  ]);
  expect(name.value).toBe('');
});

it('還原前先確認；取消時不送出，完成後顯示結果', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  open();
  const button = (await row('通訊與設備完成')).getByRole('button', {
    name: '還原成這份設定',
  });
  fireEvent.click(button);
  expect(confirm.mock.calls[0][0]).toContain('歷史讀值也會一併刪除');
  expect(requests).toEqual([]);
  confirm.mockReturnValue(true);
  fireEvent.click(button);
  expect(await screen.findByText('已還原成「通訊與設備完成」。')).toBeTruthy();
  expect(requests).toEqual([
    {
      method: 'POST',
      path: '/api/config/restorations',
      body: { versionId: 'b' },
    },
  ]);
});

it('還原失敗時顯示伺服器說明的原因', async () => {
  restoreStatus = 409;
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  open();
  fireEvent.click(
    (await row('通訊與設備完成')).getByRole('button', {
      name: '還原成這份設定',
    }),
  );
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toContain('存檔內容無法套用'),
  );
});

it('可下載專案檔；匯入後說明尚未套用，壞檔顯示原因', async () => {
  open();
  fireEvent.click(
    (await row('通訊與設備完成')).getByRole('button', { name: '匯出專案檔…' }),
  );
  const link = screen.getByRole('link', { name: '下載（不含攝影機密碼）' });
  expect(link.getAttribute('href')).toBe('/api/config/versions/b/file');
  expect(screen.getByText(/還原後須重新輸入攝影機密碼/)).toBeTruthy();
  const pick = () =>
    fireEvent.change(screen.getByLabelText('匯入專案檔…'), {
      target: { files: [new File(['x'], '案場.zip')] },
    });
  vi.mocked(importProjectFile).mockRejectedValueOnce(
    toApiError(400, { errors: { file: ['檔案已損壞'] } }),
  );
  pick();
  expect((await screen.findByRole('alert')).textContent).toContain('已損壞');
  await waitFor(() =>
    expect(
      screen.getByLabelText<HTMLInputElement>('匯入專案檔…').disabled,
    ).toBe(false),
  );
  vi.mocked(importProjectFile).mockResolvedValueOnce('另一台主機');
  pick();
  expect((await screen.findByRole('status')).textContent).toBe(
    '已匯入「另一台主機」。目前的設定沒有改變，要套用請按「還原成這份設定」。',
  );
});

it('下載含攝影機密碼的專案檔前，檢查專案檔密碼', async () => {
  open();
  fireEvent.click(
    (await row('通訊與設備完成')).getByRole('button', { name: '匯出專案檔…' }),
  );
  const type = (password: string, again: string) => {
    fireEvent.change(screen.getByLabelText('專案檔密碼'), {
      target: { value: password },
    });
    fireEvent.change(screen.getByLabelText('再輸入一次'), {
      target: { value: again },
    });
    fireEvent.click(
      screen.getByRole('button', { name: '下載（含攝影機密碼）' }),
    );
  };
  type('short', 'short');
  expect(screen.getByRole('alert').textContent).toContain('至少 8 個字元');
  type('project-2026', 'project-2027');
  expect(screen.getByRole('alert').textContent).toContain('兩次輸入的密碼不同');
  expect(downloadProjectFile).not.toHaveBeenCalled();
  type('project-2026', 'project-2026');
  expect(
    await screen.findByText('已下載「通訊與設備完成」的專案檔。'),
  ).toBeTruthy();
  expect(vi.mocked(downloadProjectFile).mock.calls[0]).toMatchObject([
    { id: 'b' },
    'project-2026',
  ]);
  expect(screen.queryByLabelText('專案檔密碼')).toBeNull();
});

it('匯入含攝影機密碼的專案檔：可重新輸入密碼，或不帶密碼匯入', async () => {
  const locked = (message: string) =>
    toApiError(400, { errors: { password: [message] } });
  const importing = vi.mocked(importProjectFile);
  importing
    .mockReset()
    .mockRejectedValueOnce(locked('請輸入匯出時設定的專案檔密碼'))
    .mockRejectedValueOnce(locked('專案檔密碼不正確'))
    .mockResolvedValueOnce('另一台主機');
  open();
  const file = new File(['x'], '案場.zip');
  fireEvent.change(await screen.findByLabelText('匯入專案檔…'), {
    target: { files: [file] },
  });
  expect((await screen.findByRole('alert')).textContent).toContain('請輸入');
  fireEvent.change(screen.getByLabelText('專案檔密碼'), {
    target: { value: 'wrong' },
  });
  fireEvent.click(screen.getByRole('button', { name: '匯入' }));
  expect(await screen.findByText('專案檔密碼不正確')).toBeTruthy();
  const skip = screen.getByRole<HTMLButtonElement>('button', {
    name: '忘記密碼，不帶攝影機密碼匯入',
  });
  await waitFor(() => expect(skip.disabled).toBe(false));
  fireEvent.click(skip);
  expect(await screen.findByText(/已匯入「另一台主機」/)).toBeTruthy();
  expect(importing.mock.calls).toEqual([
    [file, undefined],
    [file, { password: 'wrong' }],
    [file, { withoutPasswords: true }],
  ]);
  expect(screen.queryByLabelText('專案檔密碼')).toBeNull();
});

it('刪除手動存檔', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  open();
  fireEvent.click(
    (await row('通訊與設備完成')).getByRole('button', { name: '刪除' }),
  );
  expect(await screen.findByText('已刪除「通訊與設備完成」。')).toBeTruthy();
  expect(requests.map(({ method, path }) => [method, path])).toEqual([
    ['DELETE', '/api/config/versions/b'],
  ]);
});

it('新電腦還沒有存檔時，也看得到搬移步驟', async () => {
  server.use(http.get('*/api/config/versions', () => HttpResponse.json([])));
  open();
  await screen.findByText('還沒有存檔。');
  expect(screen.getByText(/搬到另一台電腦：/)).toBeTruthy();
});
