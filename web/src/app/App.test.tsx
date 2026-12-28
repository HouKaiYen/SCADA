// @vitest-environment jsdom
import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

// 不連線到即時推送伺服器
vi.mock('@/shared/realtime', async (original) => {
  const actual = await original<typeof import('@/shared/realtime')>();
  const hub = {
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
    invoke: () => Promise.resolve(),
    on: () => undefined,
    off: () => undefined,
    onreconnecting: () => undefined,
    onreconnected: () => undefined,
    onclose: () => undefined,
  };
  return {
    ...actual,
    createRealtimeConnection: () => new actual.RealtimeConnection(hub),
  };
});

// jsdom 沒有版面量測
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);

let signedIn = true;
let canEngineer = false;
const server = setupServer(
  http.get('*/api/sessions/current', () =>
    signedIn
      ? HttpResponse.json({
          username: 'op',
          control: false,
          import: canEngineer,
          expiresInSeconds: 3600,
        })
      : new HttpResponse(null, { status: 401 }),
  ),
  http.get('*/api/capabilities', () =>
    signedIn
      ? HttpResponse.json({ roleId: 'operator', subsystems: [] })
      : new HttpResponse(null, { status: 401 }),
  ),
  http.all('*', () => new HttpResponse(null, { status: 404 })),
);
// 第一次載入整個應用程式的轉譯較久
vi.setConfig({ testTimeout: 30_000 });
// 頁面開啟時才下載，第一次開啟較久
configure({ asyncUtilTimeout: 15_000 });
beforeAll(() => server.listen());
afterEach(() => {
  cleanup();
  server.resetHandlers();
  canEngineer = false;
});
afterAll(() => server.close());

async function open(path: string) {
  window.history.replaceState(null, '', path);
  vi.resetModules();
  const { App } = await import('./App');
  render(<App />);
}

it('沒有工程區權限時說明並提供返回監控總覽', async () => {
  signedIn = true;
  await open('/engineering');

  expect(
    await screen.findByRole('link', { name: '返回監控總覽' }),
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: '無工程區權限' })).toBeTruthy();
  expect(screen.getByText(/op（/)).toBeTruthy();
});

it('未登入時導向登入頁', async () => {
  signedIn = false;
  await open('/monitoring');

  await waitFor(() => expect(window.location.pathname).toBe('/login'));
  expect(window.location.search).toContain('redirect=');
});

it('仍使用初始密碼的頁面可稍後再說回到預設頁', async () => {
  signedIn = true;
  await open('/change-password');

  fireEvent.click(await screen.findByRole('button', { name: /稍後再換|取消/ }));
  await waitFor(() => expect(window.location.pathname).toBe('/monitoring'));
});

it('原費率網址轉到工程區能源管理，頁首不另列費率', async () => {
  signedIn = true;
  canEngineer = true;
  serveEngineeringData();
  await open('/engineering/tariffs');

  const header = await screen.findByRole('navigation', { name: '工作區導覽' });
  expect(within(header).getByRole('link', { name: '系統設定' })).toBeTruthy();
  expect(within(header).queryByRole('link', { name: '費率' })).toBeNull();
  await waitFor(() =>
    expect(window.location.pathname).toBe(
      '/engineering/graphics/energy/tariffs',
    ),
  );
});

it('舊授權網址轉到系統設定，頁首改由系統設定進入', async () => {
  signedIn = true;
  canEngineer = true;
  serveEngineeringData();
  await open('/engineering/license');

  const header = await screen.findByRole('navigation', { name: '工作區導覽' });
  const link = (name: string) => within(header).queryByRole('link', { name });
  // 網址先改變，畫面在系統設定頁下載完才切換
  await waitFor(() =>
    expect(link('系統設定')?.getAttribute('aria-current')).toBe('page'),
  );
  expect(window.location.pathname).toBe('/engineering/system');
  expect(link('工程工作區')?.getAttribute('aria-current')).toBeNull();
  expect(link('軟體授權')).toBeNull();
  expect(
    await screen.findByRole('region', { name: '授權與試用' }),
  ).toBeTruthy();
});

it('專案存檔與還原及完整備份位於系統設定的分頁，舊存檔網址轉址', async () => {
  signedIn = true;
  canEngineer = true;
  serveEngineeringData();
  server.use(
    http.get('*/api/config/versions', () => HttpResponse.json([])),
    http.get(
      '*/api/host-status',
      () => new HttpResponse(null, { status: 503 }),
    ),
  );
  await open('/engineering/versions');

  expect(await screen.findByRole('region', { name: '存檔清單' })).toBeTruthy();
  expect(window.location.pathname).toBe('/engineering/system/versions');
  const header = screen.getByRole('navigation', { name: '工作區導覽' });
  const link = (name: string) => within(header).queryByRole('link', { name });
  expect(link('系統設定')?.getAttribute('aria-current')).toBe('page');
  expect(link('工程工作區')?.getAttribute('aria-current')).toBeNull();
  expect(link('設定存檔與還原')).toBeNull();
  expect(link('專案存檔與還原')).toBeNull();
  const tab = (name: string) => screen.getByRole('tab', { name });
  expect(tab('專案存檔與還原').getAttribute('aria-selected')).toBe('true');

  fireEvent.click(tab('完整備份'));
  expect(await screen.findByText(/建置中/)).toBeTruthy();
  expect(window.location.pathname).toBe('/engineering/system/backup');
  expect(tab('完整備份').getAttribute('aria-selected')).toBe('true');

  fireEvent.click(tab('主機與授權'));
  expect(
    await screen.findByRole('region', { name: '授權與試用' }),
  ).toBeTruthy();
  expect(window.location.pathname).toBe('/engineering/system');
});

/** 進入工程區前先載入案場配置、通訊設定與設備 */
function serveEngineeringData() {
  server.use(
    http.get('*/api/site/configuration', () =>
      HttpResponse.json({
        revision: 1,
        plans: [],
        pages: [],
        subsystems: [{ id: 'energy', enabled: true, pageIds: [] }],
      }),
    ),
    ...[
      'acquisition/connections',
      'acquisition/bacnet-devices',
      'acquisition/addresses',
      'equipment',
      'equipment/points',
      'meters',
    ].map((path) => http.get(`*/api/${path}`, () => HttpResponse.json([]))),
  );
}

/** 試用已結束時的頁首提示 */
const trialEnded = () =>
  server.use(
    http.get('*/api/run-status', () =>
      HttpResponse.json({
        running: false,
        trialSeconds: 0,
        graceSeconds: null,
        expiresOn: null,
      }),
    ),
  );
const renew = { name: '再次啟用試用' };

it('試用結束時沒有工程權限的帳號在頁首可再次啟用', async () => {
  signedIn = true;
  trialEnded();
  await open('/monitoring');

  expect(await screen.findByRole('button', renew)).toBeTruthy();
});

it('訪客沒有再次啟用試用', async () => {
  signedIn = false;
  trialEnded();
  server.use(
    http.get('*/api/visitor-access', () =>
      HttpResponse.json({ subsystems: ['lighting'] }),
    ),
    http.post(
      '*/api/visitor-sessions',
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
  await open('/monitoring');

  expect(await screen.findByRole('link', { name: '登入' })).toBeTruthy();
  expect(screen.queryByRole('button', renew)).toBeNull();
});

it('沒有工程權限的帳號開啟系統設定網址時被拒絕', async () => {
  signedIn = true;
  await open('/engineering/system');

  expect(
    await screen.findByRole('heading', { name: '無工程區權限' }),
  ).toBeTruthy();
});
