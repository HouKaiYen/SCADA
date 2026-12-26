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

function open(path: string, props: { overview?: boolean } = {}) {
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
    viewableSubsystems: null,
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
          </WorkspaceLayout>
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const menu = () => screen.queryByRole('navigation', { name: '監控導覽' });
const toggle = () => screen.getByRole('button', { name: '選單' });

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
