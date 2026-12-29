import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from '@/shared/api';
import { changeInitialPassword } from '../api/session-source';
import { passwordProblem } from '../model/password';

const failure = (error: unknown) =>
  error instanceof ForbiddenError
    ? '初始密碼只能在主機本機更換，可先略過，稍後在主機上處理'
    : error instanceof UnauthorizedError
      ? '目前密碼錯誤'
      : error instanceof ValidationError
        ? '新密碼需 12–128 字，且不可與目前密碼相同'
        : error instanceof Error
          ? error.message
          : '更換失敗';

/** 仍使用初始密碼或密碼被重設時，登入後先進入此畫面；初始密碼只接受主機本機更換。 */
export function InitialPasswordForm({
  onDone,
  onLater,
  voluntary = false,
}: {
  onDone: () => void;
  onLater: () => void;
  /** 帳號自己要換，不是系統提醒 */
  voluntary?: boolean;
}) {
  const [problem, setProblem] = useState<string>();
  const change = useMutation({
    mutationFn: (input: { current: string; next: string }) =>
      changeInitialPassword(input.current, input.next),
    onSuccess: onDone,
    onError: (error) => setProblem(failure(error)),
  });

  return (
    <main className="login">
      <section className="panel login-panel">
        <span className="brand">SCADA</span>
        <h1>更換密碼</h1>
        <p>
          {voluntary
            ? '更換後，這個帳號在其他地方的登入會失效。'
            : '此帳號使用初始或臨時密碼，請先更換。'}
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const next = String(data.get('next') ?? '');
            if (passwordProblem(next)) {
              setProblem('新密碼需 12–128 字');
              return;
            }
            if (next !== data.get('confirm')) {
              setProblem('兩次輸入的新密碼不一致');
              return;
            }
            if (next === data.get('current')) {
              setProblem('新密碼不可與目前密碼相同');
              return;
            }
            setProblem(undefined);
            change.mutate({ current: String(data.get('current') ?? ''), next });
          }}
        >
          <label htmlFor="current">目前密碼</label>
          <input
            id="current"
            name="current"
            required
            type="password"
            autoComplete="current-password"
          />
          <label htmlFor="next">新密碼</label>
          <input
            id="next"
            name="next"
            required
            type="password"
            autoComplete="new-password"
          />
          <label htmlFor="confirm">再次輸入新密碼</label>
          <input
            id="confirm"
            name="confirm"
            required
            type="password"
            autoComplete="new-password"
          />
          {problem && <p role="alert">{problem}</p>}
          <button className="primary" disabled={change.isPending}>
            更換密碼
          </button>
          <button type="button" onClick={onLater}>
            {voluntary ? '取消' : '稍後再換'}
          </button>
        </form>
      </section>
    </main>
  );
}
