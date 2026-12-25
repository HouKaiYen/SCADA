// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { ServerAccountSection } from './ServerAccountSection';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;
const roles = [
  { id: 'engineer', name: '工程人員', isBuiltIn: true, grants: [] },
  { id: 'viewer', name: '唯讀', isBuiltIn: true, grants: [] },
];
const accounts = (list: object[]) =>
  http.get(at('/api/accounts'), () => HttpResponse.json(list));
const rolesHandler = http.get(at('/api/roles'), () => HttpResponse.json(roles));
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ServerAccountSection />
    </QueryClientProvider>,
  );

describe('ServerAccountSection', () => {
  it('列出伺服器的帳號與角色，初始密碼帳號有提示', async () => {
    server.use(
      rolesHandler,
      accounts([
        { username: 'admin', roleId: 'engineer', mustChange: true },
        { username: 'reader', roleId: 'viewer', mustChange: false },
      ]),
    );
    show();
    expect(await screen.findByText('admin')).toBeTruthy();
    expect(screen.getByText('下次登入提醒換密碼')).toBeTruthy();
    const select = (await screen.findByLabelText(
      'reader 的角色',
    )) as HTMLSelectElement;
    expect(select.value).toBe('viewer');
  });

  it('新增帳號後重新讀取清單；帳號已存在顯示原因', async () => {
    let created = false;
    server.use(
      rolesHandler,
      http.get(at('/api/accounts'), () =>
        HttpResponse.json(
          created
            ? [{ username: 'night', roleId: 'viewer', mustChange: false }]
            : [],
        ),
      ),
      http.post(at('/api/accounts'), () => {
        if (created) return new HttpResponse(null, { status: 409 });
        created = true;
        return new HttpResponse(null, { status: 201 });
      }),
    );
    show();
    await screen.findByLabelText('新帳號名稱');
    await screen.findAllByRole('option', { name: '唯讀' });
    const add = () => {
      fireEvent.change(screen.getByLabelText('新帳號名稱'), {
        target: { value: 'night' },
      });
      fireEvent.change(screen.getByLabelText('新帳號密碼'), {
        target: { value: 'a-long-password' },
      });
      fireEvent.change(screen.getByLabelText('新帳號的角色'), {
        target: { value: 'viewer' },
      });
      fireEvent.click(screen.getByRole('button', { name: '新增帳號' }));
    };
    add();
    expect(await screen.findByText('night')).toBeTruthy();
    add();
    expect((await screen.findByRole('alert')).textContent).toContain('已存在');
  });

  it('改角色送出指派；不能移除最後一位工程人員時顯示原因並回復選項', async () => {
    server.use(
      rolesHandler,
      accounts([{ username: 'admin', roleId: 'engineer', mustChange: false }]),
      http.put(
        at('/api/accounts/admin/role'),
        () => new HttpResponse(null, { status: 409 }),
      ),
    );
    show();
    const select = (await screen.findByLabelText(
      'admin 的角色',
    )) as HTMLSelectElement;
    await screen.findAllByRole('option', { name: '唯讀' });
    fireEvent.change(select, { target: { value: 'viewer' } });
    expect((await screen.findByRole('alert')).textContent).toContain(
      '至少要保留一位工程人員',
    );
    expect(
      (screen.getByLabelText('admin 的角色') as HTMLSelectElement).value,
    ).toBe('engineer');
  });

  it('重設密碼需輸入兩次並確認，成功後標記提醒換密碼', async () => {
    let sent: unknown;
    server.use(
      rolesHandler,
      http.get(at('/api/accounts'), () =>
        HttpResponse.json([
          { username: 'reader', roleId: 'viewer', mustChange: !!sent },
        ]),
      ),
      http.put(at('/api/accounts/reader/password'), async ({ request }) => {
        sent = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    show();
    fireEvent.click(
      await screen.findByRole('button', { name: '重設 reader 的密碼' }),
    );
    const submit = (password: string, confirm: string) => {
      fireEvent.change(screen.getByLabelText('臨時密碼'), {
        target: { value: password },
      });
      fireEvent.change(screen.getByLabelText('再次輸入臨時密碼'), {
        target: { value: confirm },
      });
      fireEvent.click(screen.getByRole('button', { name: '確認重設' }));
    };

    submit('short', 'short');
    expect((await screen.findByRole('alert')).textContent).toContain('12');
    submit('temporary-pass-1', 'temporary-pass-2');
    expect(screen.getByRole('alert').textContent).toContain('不一致');
    expect(sent).toBeUndefined();

    submit('temporary-pass-1', 'temporary-pass-1');
    expect(await screen.findByText('下次登入提醒換密碼')).toBeTruthy();
    expect(sent).toEqual({ password: 'temporary-pass-1' });
    expect(screen.queryByLabelText('臨時密碼')).toBeNull();
  });
});
