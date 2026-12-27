import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { passwordProblem } from '@/features/auth';
import { ValidationError } from '@/shared/api';
import { resetAccountPassword } from '../api/account-source';

const RULE = '臨時密碼需 12–128 字，且不得全為空白';

/** 工程人員為其他帳號設定臨時密碼；該帳號下次登入須自行更換。 */
export function ResetPasswordForm({
  username,
  onDone,
  onCancel,
}: {
  username: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [problem, setProblem] = useState<string>();
  const reset = useMutation({
    mutationFn: () => resetAccountPassword(username, password),
    onSuccess: onDone,
    onError: (error) =>
      setProblem(error instanceof ValidationError ? RULE : error.message),
  });

  return (
    <form
      className="accounts__inline"
      aria-label={`重設 ${username} 的密碼`}
      onSubmit={(event) => {
        event.preventDefault();
        if (passwordProblem(password)) {
          setProblem(RULE);
          return;
        }
        if (password !== confirm) {
          setProblem('兩次輸入的密碼不一致');
          return;
        }
        setProblem(undefined);
        reset.mutate();
      }}
    >
      <input
        type="password"
        aria-label="臨時密碼"
        placeholder="臨時密碼（12 字元以上）"
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <input
        type="password"
        aria-label="再次輸入臨時密碼"
        placeholder="再次輸入"
        autoComplete="new-password"
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
      />
      <button className="primary" disabled={reset.isPending}>
        確認重設
      </button>
      <button type="button" onClick={onCancel}>
        取消
      </button>
      <p className="accounts__note">
        重設後該帳號目前的登入會立即失效，下次登入須更換密碼。
      </p>
      {problem && (
        <p className="accounts__alert" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}
