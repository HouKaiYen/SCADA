// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { LicensePage } from './LicensePage';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;
const host = 'c'.repeat(64);

function open(status: object) {
  server.use(
    http.get(at('/api/licensing/request'), () =>
      HttpResponse.json({ version: 1, hostId: host }),
    ),
    http.get(at('/api/licensing/status'), () => HttpResponse.json(status)),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <LicensePage />
    </QueryClientProvider>,
  );
}

const upload = (text: string) => {
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
  fireEvent.change(input, {
    target: { files: [new File([text], 'license.json')] },
  });
};

describe('LicensePage', () => {
  it('顯示伺服器的主機識別碼與未授權狀態', async () => {
    open({ active: false });
    expect(await screen.findByText(host)).toBeTruthy();
    expect(screen.getAllByText('未授權').length).toBeGreaterThan(0);
  });

  it('有效授權檔匯入後顯示新額度', async () => {
    open({ active: false });
    server.use(
      http.post(at('/api/licensing/import'), () =>
        HttpResponse.json({ version: 1, hostId: host, pointLimit: 300 }),
      ),
    );
    await screen.findByText(host);
    upload(JSON.stringify({ payload: 'eA==', signature: 'c2ln' }));
    expect((await screen.findByRole('status')).textContent).toBe(
      '已啟用授權，點位額度 300。',
    );
    expect(screen.getByText('已授權')).toBeTruthy();
  });

  it('伺服器拒絕的授權檔顯示一致的錯誤，授權不變', async () => {
    open({ active: false });
    server.use(
      http.post(at('/api/licensing/import'), () =>
        HttpResponse.json({ error: 'bad' }, { status: 400 }),
      ),
    );
    await screen.findByText(host);
    upload(JSON.stringify({ payload: 'eA==', signature: 'c2ln' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      '簽章、內容或主機不符',
    );
    expect(screen.queryByText('已授權')).toBeNull();
  });

  it('讀取失敗時顯示重新讀取', async () => {
    server.use(
      http.get(at('/api/licensing/request'), () => HttpResponse.error()),
      http.get(at('/api/licensing/status'), () => HttpResponse.error()),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <LicensePage />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText('無法讀取授權狀態', {}, { timeout: 15000 }),
    ).toBeTruthy();
  }, 20000);
});
