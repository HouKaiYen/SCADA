// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { siteQuery } from '@/features/site';
import { applySubsystemSettings, subsystems } from '@/features/subsystems';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { WorkspaceLayout } from './WorkspaceLayout';

const hub: HubLike = {
  start: () => Promise.resolve(),
  stop: () => Promise.resolve(),
  invoke: () => Promise.resolve(),
  on: () => undefined,
  off: () => undefined,
  onreconnecting: () => undefined,
  onreconnected: () => undefined,
  onclose: () => undefined,
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json([])));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(
  path: string,
  props: { overview?: boolean; visitor?: boolean } = {},
) {
  applySubsystemSettings({
    enabled: Object.fromEntries(subsystems.map(({ id }) => [id, true])),
    order: [],
  });
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'op',
    roleId: 'operator',
    roleLabel: '操作員',
    canControl: true,
    canEngineer: false,
    viewOnly: false,
    expiresInSeconds: 0,
    manageRoles: false,
    viewableSubsystems: props.visitor ? ['energy'] : null,
    visitor: props.visitor,
    passwordChangeRecommended: false,
  });
  client.setQueryData(siteQuery.queryKey, {
    revision: 1,
    name: '中山大樓',
    pages: [],
    subsystemPages: {},
    enabled: {},
    order: [],
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <RealtimeProvider connection={new RealtimeConnection(hub)}>
          <WorkspaceLayout
            overview={props.overview ?? false}
            engineering={false}
            canEngineer={false}
            title="能源管理"
            siteName="中山大樓"
            user="op（操作員）"
            onLogout={() => undefined}
          >
            內容
            <input aria-label="編輯中的名稱" />
          </WorkspaceLayout>
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const menu = () => screen.queryByRole('navigation', { name: '監控導覽' });
const toggle = () => screen.getByRole('button', { name: '選單' });

it('立即切換顯示風格，保留正在輸入的資料並記住偏好', () => {
  open('/monitoring/alarms');
  const styleControl = () =>
    screen.getByRole<HTMLSelectElement>('combobox', { name: '介面風格' });
  const style = () => document.documentElement.dataset.uiStyle;
  const draft = screen.getByRole<HTMLInputElement>('textbox', {
    name: '編輯中的名稱',
  });
  expect(styleControl().value).toBe('airy');
  expect(style()).toBe('airy');
  fireEvent.change(draft, { target: { value: '未儲存資料' } });
  fireEvent.change(styleControl(), { target: { value: 'compact' } });
  expect(style()).toBe('compact');
  expect(draft.value).toBe('未儲存資料');

  cleanup();
  expect(style()).toBeUndefined();
  open('/monitoring/records');
  expect(styleControl().value).toBe('compact');
  expect(style()).toBe('compact');
  fireEvent.change(styleControl(), { target: { value: 'airy' } });
  expect(style()).toBe('airy');
});

it('監控選單在頁首以外，列出全部子系統並標示目前頁面', () => {
  open('/monitoring/subsystems/energy');
  expect(screen.getByRole('banner').contains(menu())).toBe(false);
  const links = within(menu()!);
  for (const { name } of subsystems)
    expect(links.getByRole('link', { name })).toBeTruthy();
  expect(
    links.getByRole('link', { name: '能源管理' }).getAttribute('aria-current'),
  ).toBe('page');
  expect(links.getByRole('link', { name: '即時警報' })).toBeTruthy();
});

it('依工作目的分類監控入口，並在警報群組標明目前頁面', () => {
  open('/monitoring/alarms/history');
  const navigation = within(menu()!);
  expect(navigation.getAllByRole('region')).toHaveLength(4);
  const linksOf = (name: string) =>
    within(navigation.getByRole('region', { name }))
      .getAllByRole('link')
      .map((link) => link.textContent);
  expect(linksOf('警報')).toEqual(['即時警報', '警報歷史']);
  expect(linksOf('操作與紀錄')).toEqual(['排程與連動', '紀錄', '報表']);
  expect(linksOf('系統監測')).toEqual(['通訊狀態', '可靠度分析']);
  expect(
    navigation
      .getByRole('link', { name: '警報歷史' })
      .getAttribute('aria-current'),
  ).toBe('page');
});

it('訪客看不到無權限的入口或空的操作群組', () => {
  open('/monitoring/alarms', { visitor: true });
  const navigation = within(menu()!);
  expect(navigation.queryByRole('region', { name: '系統監測' })).toBeNull();
  expect(navigation.queryByRole('link', { name: '報表' })).toBeNull();
  expect(
    within(navigation.getByRole('region', { name: '操作與紀錄' })).getByRole(
      'link',
      { name: /^排程$/ },
    ),
  ).toBeTruthy();
});

it('可收合選單，換頁後維持收合，再按一次展開', () => {
  // 收合時保留元素才能播放滑動效果，但不能被點到或以 Tab 移入
  const usable = () => !menu()!.hasAttribute('inert');
  open('/monitoring/subsystems/energy');
  expect(toggle().getAttribute('aria-expanded')).toBe('true');
  expect(usable()).toBe(true);
  fireEvent.click(toggle());
  expect(usable()).toBe(false);
  expect(toggle().getAttribute('aria-expanded')).toBe('false');

  cleanup();
  open('/monitoring/alarms');
  expect(usable()).toBe(false);
  fireEvent.click(toggle());
  expect(usable()).toBe(true);
});

it('監控總覽已列出子系統，不顯示選單', () => {
  open('/monitoring', { overview: true });
  expect(menu()).toBeNull();
  expect(screen.queryByRole('button', { name: '選單' })).toBeNull();
});
