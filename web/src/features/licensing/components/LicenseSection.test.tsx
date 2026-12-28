// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
import { answerConfirm } from '@/shared/test';
import { createQueryClient } from '@/shared/api';
import { LicenseSection } from './LicenseSection';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;
const drive = { id: 'c'.repeat(64), name: 'SanDisk Ultra' };
const none = {
  usedPoints: 12,
  pointLimit: null,
  issuedAt: null,
  expiresOn: null,
  expired: false,
  driveId: null,
  drivePresent: false,
  graceSeconds: 0,
  foreignLicense: false,
  drives: [drive],
  trial: true,
  trialSeconds: 4800,
};
const licensed = {
  ...none,
  pointLimit: 200,
  issuedAt: '2026-12-25T00:00:00Z',
  driveId: drive.id,
  drivePresent: true,
  graceSeconds: 259200,
  trial: false,
  trialSeconds: null,
};

function open(status: object) {
  server.use(
    http.get(at('/api/licensing/status'), () => HttpResponse.json(status)),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <LicenseSection />
    </QueryClientProvider>,
  );
}

const upload = async (content: object) =>
  fireEvent.change(await screen.findByLabelText('選擇授權檔'), {
    target: {
      files: [
        new File(
          [
            JSON.stringify({
              payload: btoa(JSON.stringify(content)),
              signature: 'c2ln',
            }),
          ],
          'license.json',
        ),
      ],
    },
  });

const answer = (body: object, status = 200) =>
  server.use(
    http.put(at('/api/licensing/license'), () =>
      HttpResponse.json(body, { status }),
    ),
  );

describe('LicenseSection', () => {
  it('尚未授權：顯示已用數量、隨身碟與申請檔', async () => {
    open(none);
    expect(await screen.findByText('12 ／ —')).toBeTruthy();
    expect(screen.getByText('試用中')).toBeTruthy();
    expect(screen.getByText('1 小時 20 分')).toBeTruthy();
    expect(screen.getByText(drive.id)).toBeTruthy();
    expect(
      screen.getByRole('link', { name: '下載申請檔' }).getAttribute('href'),
    ).toBe('/api/licensing/request?driveId=' + drive.id);
  });

  it('試用結束時說明原因與做法', async () => {
    open({ ...none, trialSeconds: 0 });
    expect(await screen.findByText('試用已結束')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('工程設定仍可編輯');
  });

  it('放在「授權與試用」區塊，試用結束時提供再次啟用', async () => {
    open({ ...none, trialSeconds: 0 });
    expect(
      await screen.findByRole('button', { name: '再次啟用試用（2 小時）' }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: '授權與試用' })).toBeTruthy();
  });

  it('試用進行中沒有再次啟用，並說明次數不限', async () => {
    open(none);
    expect(await screen.findByText(/次數不限/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /再次啟用試用/ })).toBeNull();
  });

  it('隨身碟沒有序號時請使用者換一支', async () => {
    open({ ...none, drives: [{ id: null, name: '無序號' }] });
    expect(await screen.findByText(/沒有自身序號.*請換一支/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: '下載申請檔' })).toBeNull();
  });

  it('接近上限', async () => {
    open({ ...licensed, usedPoints: 92, pointLimit: 100 });
    expect(await screen.findByText('92 ／ 100')).toBeTruthy();
    expect(screen.getByText('接近上限')).toBeTruthy();
    expect(screen.getByText('永久有效')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('隨身碟移除、到期與超過額度時說明原因', async () => {
    open({
      ...licensed,
      usedPoints: 210,
      drivePresent: false,
      graceSeconds: 62 * 3600,
      expiresOn: '2026-01-31',
      expired: true,
    });
    const alerts = await screen.findAllByRole('alert');
    const text = alerts.map((item) => item.textContent).join();
    expect(text).toContain('還可正常使用 62 小時 0 分');
    expect(text).toContain('授權已到期');
    expect(text).toContain('請減少 10 點');
  });

  it('增加額度：先顯示新舊額度與期限，確認後取代', async () => {
    open(licensed);
    answer({ ...licensed, pointLimit: 500 });
    await upload({ pointLimit: 500 });
    const message = await answerConfirm(false);
    expect(message).toContain('目前授權：200 點、永久有效');
    expect(message).toContain('新的授權：500 點、永久有效');
    expect(screen.getByText('12 ／ 200')).toBeTruthy();
    await upload({ pointLimit: 500 });
    await answerConfirm(true);
    expect((await screen.findByRole('status')).textContent).toBe(
      '已更新授權，由 200 點、永久有效 改為 500 點、永久有效。',
    );
    expect(screen.getByText('12 ／ 500')).toBeTruthy();
  });

  it('匯入別支隨身碟的授權檔時顯示原因，狀態不變', async () => {
    open(none);
    answer(
      { errors: { '': ['授權檔不屬於目前插著的隨身碟，請插上再匯入。'] } },
      400,
    );
    await upload({ pointLimit: 300 });
    expect((await screen.findByRole('alert')).textContent).toContain(
      '不屬於目前插著的隨身碟',
    );
    expect(screen.getByText('12 ／ —')).toBeTruthy();
  });

  it('讀取失敗時顯示重新讀取', async () => {
    server.use(
      http.get(at('/api/licensing/status'), () => HttpResponse.error()),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <LicenseSection />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText('無法讀取授權狀態', {}, { timeout: 15000 }),
    ).toBeTruthy();
  }, 20000);
});
