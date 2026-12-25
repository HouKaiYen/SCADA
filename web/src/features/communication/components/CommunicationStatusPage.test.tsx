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
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { CommunicationStatusPage } from './CommunicationStatusPage';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;
const asRole = (role: 'engineer' | 'operator' | 'viewer') =>
  server.use(
    http.get(at('/api/sessions/current'), () =>
      HttpResponse.json({
        username: role,
        import: role === 'engineer',
        control: role !== 'viewer',
      }),
    ),
    http.get(at('/api/capabilities'), () =>
      HttpResponse.json({
        roleId: role,
        fullAccess: role === 'engineer',
        subsystems: [],
      }),
    ),
  );

type Mutable = Record<string, unknown>;
const moduleOf = (id: string, name: string, extra: Mutable = {}) => ({
  id,
  name,
  unitId: 1,
  enabled: true,
  state: 'normal',
  reason: null,
  since: null,
  lastSuccessAt: '2026-12-24T01:00:00Z',
  ...extra,
});
const connectionOf = (
  id: string,
  host: string,
  modules: object[],
  extra: Mutable = {},
) => ({
  id,
  transport: 'tcp',
  host,
  port: 502,
  serialPort: null,
  enabled: true,
  state: 'normal',
  reason: null,
  since: null,
  lastSuccessAt: '2026-12-24T01:00:00Z',
  abnormalModules: 0,
  modules,
  ...extra,
});

/** 伺服器內容：PATCH 會改變之後 GET 的回應，像真實伺服器一樣。 */
function serve(connections: Mutable[], bacnetDevices: Mutable[] = []) {
  const patches: { path: string; body: unknown }[] = [];
  server.use(
    http.get(at('/api/communication-status'), () =>
      HttpResponse.json({ connections, bacnetDevices }),
    ),
    http.patch(
      at('/api/communication-status/:kind/:id'),
      async ({ params, request }) => {
        const body = (await request.json()) as { enabled: boolean };
        patches.push({
          path: `/${String(params.kind)}/${String(params.id)}`,
          body,
        });
        const state = body.enabled ? 'normal' : 'disabled';
        for (const device of bacnetDevices)
          if (params.kind === 'bacnet-devices' && device.id === params.id) {
            device.enabled = body.enabled;
            device.state = state;
          }
        for (const connection of connections) {
          if (params.kind === 'connections' && connection.id === params.id) {
            connection.enabled = body.enabled;
            connection.state = state;
            for (const child of connection.modules as Mutable[])
              child.state = state;
          }
          for (const child of connection.modules as Mutable[])
            if (params.kind === 'modules' && child.id === params.id) {
              child.enabled = body.enabled;
              child.state = state;
            }
        }
        return HttpResponse.json({});
      },
    ),
  );
  return patches;
}

const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <CommunicationStatusPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const sample = () =>
  serve([
    connectionOf(
      'c1',
      '10.0.0.1',
      [
        moduleOf('m1', '一樓電表'),
        moduleOf('m2', '冰水主機', {
          state: 'abnormal',
          reason: { kind: 'modbusException', exceptionCode: 2 },
          since: '2026-12-24T01:30:00Z',
        }),
      ],
      { state: 'abnormal', abnormalModules: 1 },
    ),
  ]);
const summaryOf = () => within(screen.getByLabelText('通訊狀態摘要'));

describe('通訊狀態頁', () => {
  it('列出連線與模組，摘要統計正確，異常模組排在前面並顯示原因與時間', async () => {
    asRole('viewer');
    sample();
    show();
    await screen.findByLabelText('通訊狀態摘要');
    expect(summaryOf().getByText('正常 1')).toBeTruthy();
    expect(summaryOf().getByText('異常 2')).toBeTruthy();
    expect(summaryOf().getByText('停用 0')).toBeTruthy();
    const names = screen
      .getAllByRole('listitem')
      .map((item) => item.textContent ?? '')
      .filter((text) => /電表|冰水/.test(text));
    expect(names[0]).toContain('冰水主機');
    expect(
      screen.getByText('Modbus 通信異常：例外碼 02 位址不存在'),
    ).toBeTruthy();
    expect(screen.getAllByText(/異常開始：/)).toHaveLength(1);
    expect(screen.getAllByText(/最近成功：/)).toHaveLength(3);
  });

  it('連線沒有單一原因時顯示異常模組個數', async () => {
    asRole('viewer');
    sample();
    show();
    expect(await screen.findByText('1 個模組通訊異常')).toBeTruthy();
  });

  it('唯讀身分看不到停用與恢復', async () => {
    asRole('viewer');
    sample();
    show();
    await screen.findByLabelText('通訊狀態摘要');
    expect(screen.queryByRole('button', { name: /停用|恢復/ })).toBeNull();
  });

  it('可控制的操作員按一下就停用模組，不需確認，停用後可恢復', async () => {
    asRole('operator');
    const patches = sample();
    show();
    fireEvent.click(
      await screen.findByRole('button', { name: '停用 冰水主機' }),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: '確定停用' })).toBeNull();
    await waitFor(() => expect(summaryOf().getByText('停用 1')).toBeTruthy());
    expect(patches).toEqual([
      { path: '/modules/m2', body: { enabled: false } },
    ]);
    fireEvent.click(screen.getByRole('button', { name: '恢復 冰水主機' }));
    await waitFor(() => expect(summaryOf().getByText('停用 0')).toBeTruthy());
    expect(patches[1]).toEqual({
      path: '/modules/m2',
      body: { enabled: true },
    });
  });

  it('停用連線後，模組一併停用且不可單獨恢復', async () => {
    asRole('engineer');
    const patches = sample();
    show();
    fireEvent.click(
      await screen.findByRole('button', { name: '停用 10.0.0.1:502' }),
    );
    await waitFor(() => expect(summaryOf().getByText('停用 3')).toBeTruthy());
    expect(patches[0].path).toBe('/connections/c1');
    const restore = screen.getByRole('button', {
      name: '恢復 一樓電表',
    }) as HTMLButtonElement;
    expect(restore.disabled).toBe(true);
  });

  it('操作員看得到 BACnet 設備並可停用與恢復', async () => {
    asRole('operator');
    const patches = serve(
      [],
      [
        {
          id: 'b1',
          name: '冰水主機控制器',
          host: '10.0.0.9',
          port: 47808,
          enabled: true,
          state: 'abnormal',
          reason: { kind: 'timeout' },
          since: '2026-12-25T01:00:00Z',
          lastSuccessAt: null,
        },
      ],
    );
    show();
    expect(await screen.findByText('連線逾時（設備沒有回應）')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: '停用 冰水主機控制器' }),
    );
    await waitFor(() => expect(summaryOf().getByText('停用 1')).toBeTruthy());
    expect(patches).toEqual([
      { path: '/bacnet-devices/b1', body: { enabled: false } },
    ]);
  });

  it('停用失敗時提示並保留原狀態', async () => {
    asRole('operator');
    sample();
    server.use(
      http.patch(at('/api/communication-status/:kind/:id'), () =>
        HttpResponse.json({}, { status: 500 }),
      ),
    );
    show();
    fireEvent.click(
      await screen.findByRole('button', { name: '停用 冰水主機' }),
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(summaryOf().getByText('停用 0')).toBeTruthy();
  });

  it('沒有任何連線時引導工程人員到通訊連線', async () => {
    asRole('engineer');
    serve([]);
    show();
    const link = await screen.findByRole('link', { name: '工程工作區' });
    expect(link.getAttribute('href')).toBe('/engineering?step=communication');
  });

  it('讀取失敗時提供重試', async () => {
    asRole('viewer');
    server.use(
      http.get(at('/api/communication-status'), () =>
        HttpResponse.json({}, { status: 500 }),
      ),
    );
    show();
    expect(
      await screen.findByRole('button', { name: /重新讀取/ }),
    ).toBeTruthy();
  });
});
