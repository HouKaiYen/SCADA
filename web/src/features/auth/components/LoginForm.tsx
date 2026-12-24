import type { ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ApiError, UnauthorizedError } from '@/shared/api';
import { signIn } from '../api/session-source';

const failure = (error: unknown) =>
  error instanceof UnauthorizedError
    ? '帳號或密碼錯誤'
    : error instanceof ApiError && error.status === 429
      ? '嘗試次數過多，請稍後再試'
      : error instanceof Error
        ? error.message
        : '登入失敗';

/** 帳號密碼登入；成功後由呼叫端重新讀取身分並導向。 */
export function LoginForm({
  onSignedIn,
  notice,
  children,
}: {
  onSignedIn: () => void;
  notice?: string;
  /** 登入表單下方的內容，例如免登入查看入口 */
  children?: ReactNode;
}) {
  const login = useMutation({
    mutationFn: (input: { username: string; password: string }) =>
      signIn(input.username, input.password),
    onSuccess: onSignedIn,
  });

  return (
    <main className="login">
      <section className="panel login-panel">
        <span className="brand">SCADA</span>
        <h1>登入</h1>
        {notice && <p>{notice}</p>}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            login.mutate({
              username: String(data.get('username') ?? '').trim(),
              password: String(data.get('password') ?? ''),
            });
          }}
        >
          <label htmlFor="username">帳號</label>
          <input
            id="username"
            name="username"
            required
            autoComplete="username"
          />
          <label htmlFor="password">密碼</label>
          <input
            id="password"
            name="password"
            required
            type="password"
            autoComplete="current-password"
          />
          {login.isError && <p role="alert">{failure(login.error)}</p>}
          <button className="primary" disabled={login.isPending}>
            {login.isPending ? '登入中…' : '登入'}
          </button>
        </form>
        {children}
      </section>
    </main>
  );
}
