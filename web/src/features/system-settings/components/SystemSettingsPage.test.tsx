// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createQueryClient } from '@/shared/api';
import { answerConfirm } from '@/shared/test';
import { SystemSettingsPage } from './SystemSettingsPage';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;

const host = {
  installed: true,
  running: true,
  startedAt: '2026-12-20T00:00:00Z',
  internalAddresses: ['192.168.1.10', '10.0.0.5'],
  externalAddress: null as string | null,
  scheme: 'https',
  port: 443,
  version: '1.2.3',
  startsAtBoot: true,
  license: {
    isTrial: false,
    trialSeconds: null,
    usedPoints: 1,
    pointLimit: 10,
  },
};

function open(patch: Partial<typeof host> = {}) {
  let current = { ...host, ...patch };
  let down = false;
  const restarts = vi.fn();
  const settings = vi.fn();
  server.use(
    http.get(at('/api/host-status'), () =>
      down ? HttpResponse.error() : HttpResponse.json(current),
    ),
    http.post(at('/api/server-restarts'), () => {
      restarts();
      down = true;
      return new HttpResponse(null, { status: 202 });
    }),
    http.put(at('/api/startup-setting'), async ({ request }) => {
      const body = (await request.json()) as { startsAtBoot: boolean };
      settings(body);
      current = { ...current, ...body };
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const client = createQueryClient();
  render(
    <QueryClientProvider client={client}>
      <SystemSettingsPage licensing={null} recent={null} />
    </QueryClientProvider>,
  );
  return {
    restarts,
    settings,
    comeBack: async () => {
      down = false;
      current = { ...current, startedAt: '2026-12-20T01:00:00Z' };
      await client.refetchQueries({ queryKey: ['host-status'] });
    },
  };
}

const restartButton = () =>
  screen.findByRole('button', { name: '重新啟動 SCADA' });
const bootSwitch = () =>
  screen.findByRole('switch', { name: '電腦開機後自動啟動 SCADA' });

it('先顯示伺服器狀態，再把開機啟動與連線資訊放在主機設定區內', async () => {
  open();
  const status = await screen.findByRole('region', { name: '伺服器狀態' });
  const settings = screen.getByRole('region', { name: '主機設定' });

  expect(screen.getAllByRole('region').slice(0, 2)).toEqual([status, settings]);
  expect(within(status).getByRole('status').textContent).toContain('正常運行');
  expect(within(settings).getByRole('switch')).toBe(await bootSwitch());
  expect(
    within(settings).getByRole('heading', { name: '連線資訊' }),
  ).toBeTruthy();
});

it('伺服器狀態顯示軟體版本與就地更新說明', async () => {
  open();
  const status = await screen.findByRole('region', { name: '伺服器狀態' });

  expect(within(status).getByText('軟體版本 1.2.3')).toBeTruthy();
  expect(
    within(status).getByText('執行新版安裝檔即可就地更新，設定與資料會保留。'),
  ).toBeTruthy();
});

describe('伺服器狀態與重新啟動', () => {
  it('確認後重新啟動：顯示啟動中，恢復後回到正常運行', async () => {
    const { restarts, comeBack } = open();
    fireEvent.click(await restartButton());
    expect(await answerConfirm(true)).toBe(
      '約需 10 秒，期間監控、警報、控制與排程會暫停。完成後監控自動恢復，需重新登入。',
    );
    expect(await screen.findByText('啟動中…')).toBeTruthy();
    expect(screen.getByText(/超過 1 分鐘沒有恢復/)).toBeTruthy();
    expect((await restartButton()).hasAttribute('disabled')).toBe(true);
    expect(restarts).toHaveBeenCalledTimes(1);

    await comeBack();
    expect(await screen.findByText('正常運行')).toBeTruthy();
    expect((await restartButton()).hasAttribute('disabled')).toBe(false);
  });

  it('取消時不重新啟動', async () => {
    const { restarts } = open();
    fireEvent.click(await restartButton());
    await answerConfirm(false);
    expect(restarts).not.toHaveBeenCalled();
    expect(screen.getByText('正常運行')).toBeTruthy();
  });

  it('試用結束時顯示監控已停止', async () => {
    open({ running: false });
    expect(await screen.findByText('監控已停止')).toBeTruthy();
  });

  it('非安裝版停用重新啟動與開機自動啟動並說明', async () => {
    open({ installed: false });
    expect((await restartButton()).hasAttribute('disabled')).toBe(true);
    expect((await bootSwitch()).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(/只有安裝版可以使用/)).toBeTruthy();
  });

  it('伺服器拒絕時說明原因', async () => {
    open();
    server.use(
      http.post(at('/api/server-restarts'), () =>
        HttpResponse.json({ detail: '只有安裝版可以使用。' }, { status: 409 }),
      ),
    );
    fireEvent.click(await restartButton());
    await answerConfirm(true);
    expect((await screen.findByRole('alert')).textContent).toContain(
      '只有安裝版可以使用。',
    );
    expect(screen.queryByText('啟動中…')).toBeNull();
  });
});

describe('開機啟動', () => {
  it('關閉前說明後果，取消時維持開啟', async () => {
    const { settings } = open();
    const control = await bootSwitch();
    fireEvent.click(control);
    expect(await answerConfirm(false)).toContain('沒有監控、警報與排程');
    expect(settings).not.toHaveBeenCalled();
    expect(control.getAttribute('aria-checked')).toBe('true');
  });

  it('確認後關閉；再開啟不需確認', async () => {
    const { settings } = open();
    const control = await bootSwitch();
    fireEvent.click(control);
    await answerConfirm(true);
    await vi.waitFor(() =>
      expect(control.getAttribute('aria-checked')).toBe('false'),
    );
    fireEvent.click(control);
    await vi.waitFor(() =>
      expect(control.getAttribute('aria-checked')).toBe('true'),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(settings.mock.calls).toEqual([
      [{ startsAtBoot: false }],
      [{ startsAtBoot: true }],
    ]);
  });
});

describe('連線資訊', () => {
  it('兩張網路卡且未開放對外', async () => {
    const write = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText: write } });
    open();
    expect(await screen.findByText('https://192.168.1.10')).toBeTruthy();
    expect(screen.getByText('https://10.0.0.5')).toBeTruthy();
    expect(screen.getByText('未開放，只有內網的電腦可以連線。')).toBeTruthy();
    expect(screen.getByText('連接埠 443（網頁與後端共用）')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: '複製 https://10.0.0.5' }),
    );
    expect(write).toHaveBeenCalledWith('https://10.0.0.5');
    expect(await screen.findByText('已複製')).toBeTruthy();
  });

  it('實際使用 8443 且已設定對外連線', async () => {
    open({ port: 8443, externalAddress: '203.0.113.10' });
    expect(await screen.findByText('https://192.168.1.10:8443')).toBeTruthy();
    expect(screen.getByText('https://203.0.113.10')).toBeTruthy();
  });

  it('沒有可連的內網位址時顯示未開放', async () => {
    open({ internalAddresses: [], externalAddress: '203.0.113.10' });
    expect(await screen.findByText('未開放')).toBeTruthy();
  });
});
