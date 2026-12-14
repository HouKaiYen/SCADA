import { useState } from 'react';

/** 預覽的示範角色，對應四種內建角色。只有工程人員可進入工程區。 */
export const previewRoles = [
  { value: 'engineer', label: '工程人員' },
  { value: 'manager', label: '管理員' },
  { value: 'operator', label: '操作員' },
  { value: 'viewer', label: '唯讀' },
] as const;

export type PreviewRole = (typeof previewRoles)[number]['value'];

export const isPreviewRole = (value: unknown): value is PreviewRole =>
  previewRoles.some((role) => role.value === value);

export const previewRoleLabel = (value: unknown) =>
  previewRoles.find((role) => role.value === value)?.label ?? '未登入';

export function PreviewLogin({
  onLogin,
}: {
  onLogin: (role: PreviewRole) => void;
}) {
  const [invalid, setInvalid] = useState(false);

  return (
    <main className="login">
      <section className="panel login-panel">
        <span className="brand">SCADA</span>
        <h1>登入監控系統</h1>
        <p>使用示範帳號 demo，密碼 demo。</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            if (
              data.get('account') !== 'demo' ||
              data.get('password') !== 'demo'
            ) {
              setInvalid(true);
              return;
            }
            const role = data.get('role');
            onLogin(isPreviewRole(role) ? role : 'viewer');
          }}
        >
          <label htmlFor="account">帳號</label>
          <input id="account" name="account" required autoComplete="off" />
          <label htmlFor="password">密碼</label>
          <input
            id="password"
            name="password"
            required
            type="password"
            autoComplete="off"
          />
          <label htmlFor="role">示範角色</label>
          <select id="role" name="role" defaultValue="engineer">
            {previewRoles.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {invalid && <p role="alert">帳號或密碼不符，請輸入 demo。</p>}
          <button className="primary">登入</button>
        </form>
      </section>
    </main>
  );
}
