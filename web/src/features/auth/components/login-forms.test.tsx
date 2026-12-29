// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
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
import { InitialPasswordForm } from './InitialPasswordForm';
import { LoginForm } from './LoginForm';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

// jsdom 的相對網址以 location 為基準
const at = (path: string) => new URL(path, window.location.href).href;
const wrap = (node: ReactNode) => (
  <QueryClientProvider client={createQueryClient()}>{node}</QueryClientProvider>
);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('LoginForm', () => {
  it('帳密錯誤顯示訊息，正確時完成登入', async () => {
    server.use(
      http.post(at('/api/sessions'), async ({ request }) => {
        const body = (await request.json()) as { password: string };
        return new HttpResponse(null, {
          status: body.password === 'right-password' ? 204 : 401,
        });
      }),
    );
    const signedIn = vi.fn();
    render(wrap(<LoginForm onSignedIn={signedIn} />));
    type('帳號', 'op');
    type('密碼', 'wrong');
    fireEvent.click(screen.getByRole('button', { name: '登入' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      '帳號或密碼錯誤',
    );

    type('密碼', 'right-password');
    fireEvent.click(screen.getByRole('button', { name: '登入' }));
    await vi.waitFor(() => expect(signedIn).toHaveBeenCalledOnce());
  });

  it('嘗試太多次時請稍後再試', async () => {
    server.use(
      http.post(
        at('/api/sessions'),
        () => new HttpResponse(null, { status: 429 }),
      ),
    );
    render(wrap(<LoginForm onSignedIn={() => {}} />));
    type('帳號', 'op');
    type('密碼', 'x');
    fireEvent.click(screen.getByRole('button', { name: '登入' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      '嘗試次數過多，請稍後再試',
    );
  });
});

describe('InitialPasswordForm', () => {
  it('自己要換密碼時說明影響並可取消', () => {
    const cancel = vi.fn();
    render(
      wrap(
        <InitialPasswordForm voluntary onDone={() => {}} onLater={cancel} />,
      ),
    );
    expect(screen.getByText(/其他地方的登入會失效/)).toBeTruthy();
    expect(screen.queryByText(/初始或臨時密碼/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('新密碼太短或不一致時不送出', () => {
    render(wrap(<InitialPasswordForm onDone={() => {}} onLater={() => {}} />));
    type('目前密碼', 'admin');
    type('新密碼', 'short');
    type('再次輸入新密碼', 'short');
    fireEvent.click(screen.getByRole('button', { name: '更換密碼' }));
    expect(screen.getByRole('alert').textContent).toBe('新密碼需 12–128 字');
    type('新密碼', 'long-enough-password');
    type('再次輸入新密碼', 'long-enough-passw0rd');
    fireEvent.click(screen.getByRole('button', { name: '更換密碼' }));
    expect(screen.getByRole('alert').textContent).toBe(
      '兩次輸入的新密碼不一致',
    );
  });

  it('不在主機本機時說明並可先略過', async () => {
    server.use(
      http.put(
        at('/api/sessions/current/password'),
        () => new HttpResponse(null, { status: 403 }),
      ),
    );
    const later = vi.fn();
    render(wrap(<InitialPasswordForm onDone={() => {}} onLater={later} />));
    type('目前密碼', 'admin');
    type('新密碼', 'long-enough-password');
    type('再次輸入新密碼', 'long-enough-password');
    fireEvent.click(screen.getByRole('button', { name: '更換密碼' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      '初始密碼只能在主機本機更換，可先略過，稍後在主機上處理',
    );
    fireEvent.click(screen.getByRole('button', { name: '稍後再換' }));
    expect(later).toHaveBeenCalledOnce();
  });

  it('更換成功後完成', async () => {
    server.use(
      http.put(
        at('/api/sessions/current/password'),
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    const done = vi.fn();
    render(wrap(<InitialPasswordForm onDone={done} onLater={() => {}} />));
    type('目前密碼', 'admin');
    type('新密碼', 'long-enough-password');
    type('再次輸入新密碼', 'long-enough-password');
    fireEvent.click(screen.getByRole('button', { name: '更換密碼' }));
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  });
});
