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

/** 帳號密碼欄位與登入按鈕：登入頁與重新登入對話框共用。 */
export function SignInFields({
  defaultUsername,
  onSignedIn,
}: {
  defaultUsername?: string;
  onSignedIn: (username: string) => void;
}) {
  const login = useMutation({
    mutationFn: (input: { username: string; password: string }) =>
      signIn(input.username, input.password),
    onSuccess: (_, input) => onSignedIn(input.username),
  });

  return (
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
        defaultValue={defaultUsername}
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
  );
}
