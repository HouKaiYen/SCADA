// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { AccountsPage } from './AccountsPage';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;
const role = (id: string, name: string, extra: object = {}) => ({
  id,
  name,
  isBuiltIn: false,
  fullAccess: false,
  subsystems: [],
  devices: [],
  switches: [],
  ...extra,
});
const serverData = (roles: object[]) => [
  http.get(at('/api/auth/roles'), () => HttpResponse.json(roles)),
  http.get(at('/api/auth/accounts'), () =>
    HttpResponse.json([
      { username: 'admin', roleId: 'engineer', mustChange: false },
      { username: 'duty', roleId: 'night', mustChange: false },
    ]),
  ),
];
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AccountsPage />
    </QueryClientProvider>,
  );

describe('AccountsPage 接伺服器', () => {
  it('顯示伺服器的角色與使用帳號數；勾選授權送到伺服器', async () => {
    let saved: { path: string; body: unknown } | undefined;
    server.use(
      ...serverData([
        role('engineer', '工程人員', { isBuiltIn: true, fullAccess: true }),
        role('night', '夜班', {
          subsystems: [{ id: 'hvac', actions: ['view'] }],
        }),
      ]),
      http.put(at('/api/auth/roles/:id'), async ({ request, params }) => {
        saved = { path: String(params.id), body: await request.json() };
        return HttpResponse.json({ id: params.id });
      }),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^夜班/ }));
    expect(screen.getByRole('button', { name: /^夜班/ }).textContent).toContain(
      '1 帳號',
    );
    fireEvent.click(await screen.findByLabelText('空調 手動啟動'));
    await screen.findByLabelText('空調 手動啟動');
    await waitUntil(() => saved !== undefined);
    expect(saved).toEqual({
      path: 'night',
      body: {
        name: '夜班',
        subsystems: [{ id: 'hvac', actions: ['view', 'controlStart'] }],
        devices: [],
        switches: [],
      },
    });
  });

  it('刪除仍有帳號使用的角色時顯示原因並保持原狀', async () => {
    server.use(
      ...serverData([
        role('engineer', '工程人員', { isBuiltIn: true, fullAccess: true }),
        role('night', '夜班'),
      ]),
      http.delete(
        at('/api/auth/roles/night'),
        () => new HttpResponse(null, { status: 409 }),
      ),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^夜班/ }));
    fireEvent.click(await screen.findByRole('button', { name: '刪除' }));
    expect((await screen.findByRole('alert')).textContent).toBeTruthy();
    expect(await screen.findByRole('button', { name: /^夜班/ })).toBeTruthy();
  });
});

async function waitUntil(condition: () => boolean) {
  for (let attempt = 0; attempt < 50 && !condition(); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
