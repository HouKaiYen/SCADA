// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { sessionQuery, type Session } from '@/features/auth';
import { RealtimeConnection, type HubLike } from '@/shared/realtime';
import { serveAlarms } from '@/shared/test';
import { PublicEntry } from './PublicEntry';

const handlers = new Map<string, Set<(event: unknown) => void>>();
const hub: HubLike = {
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  invoke: async () => undefined,
  on: (event, handler) =>
    handlers.set(event, (handlers.get(event) ?? new Set()).add(handler)),
  off: (event, handler) => handlers.get(event)?.delete(handler),
  onreconnecting: () => {},
  onreconnected: () => {},
  onclose: () => {},
};

afterEach(() => {
  cleanup();
  handlers.clear();
  vi.unstubAllGlobals();
});

const visitor: Session = {
  username: '訪客',
  roleId: null,
  roleLabel: '免登入查看',
  canControl: false,
  canEngineer: false,
  manageRoles: false,
  viewableSubsystems: ['ventilation'],
  viewOnly: false,
  expiresInSeconds: 0,
  passwordChangeRecommended: false,
  visitor: true,
};

function Path() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function show(session: Session | null, typed = '') {
  // 身分重新查詢時伺服器的回應與一開始相同
  vi.stubGlobal('fetch', async (request: Request) => {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/visitor-access')
      return Response.json({
        subsystems: session?.viewableSubsystems ?? [],
      });
    if (pathname === '/api/visitor-sessions')
      return new Response(null, { status: 204 });
    if (/sessions\/current|capabilities/.test(pathname))
      return new Response(null, { status: 401 });
    return serveAlarms([]).fetch(request);
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(sessionQuery.queryKey, session);
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/login']}>
        <input id="username" defaultValue={typed} />
        <PublicEntry connection={new RealtimeConnection(hub)} />
        <Path />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const raise = () => {
  const alarm = {
    id: 'a1',
    change: 'raised',
    level: '重大',
    text: '風機異常',
    raisedAt: '2026-12-25T00:00:00Z',
    pageName: 'B1',
    equipmentName: '排風機',
    href: '/monitoring/subsystems/ventilation',
  };
  handlers.get('AlarmEvent')?.forEach((handler) => handler(alarm));
};
const path = () => screen.getByTestId('path').textContent;

it('不符合免登入條件時不顯示入口，也不建立即時連線', () => {
  show(null);
  expect(screen.queryByRole('button', { name: /免登入查看/ })).toBeNull();
  expect(handlers.size).toBe(0);
});

it('一個按鈕進入監控總覽', () => {
  show(visitor);
  fireEvent.click(screen.getByRole('button', { name: /免登入查看/ }));
  expect(path()).toBe('/monitoring');
});

it('新警報跳出通知並自動切到圖控，不能確認', async () => {
  show(visitor);
  await waitFor(() => expect(handlers.has('AlarmEvent')).toBe(true));
  raise();
  await waitFor(() =>
    expect(path()).toBe('/monitoring/subsystems/ventilation'),
  );
  expect(screen.queryByRole('button', { name: '確認警報' })).toBeNull();
});

it('正在輸入帳號密碼時只通知，不自動切換', async () => {
  show(visitor, 'oper');
  await waitFor(() => expect(handlers.has('AlarmEvent')).toBe(true));
  raise();
  expect(await screen.findByText('風機異常')).toBeTruthy();
  expect(screen.getByText(/確認警報需要登入/)).toBeTruthy();
  expect(path()).toBe('/login');
});
