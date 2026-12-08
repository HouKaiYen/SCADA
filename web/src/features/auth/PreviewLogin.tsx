import { useState } from 'react';

export type PreviewRole = 'operator' | 'engineer';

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
            onLogin(data.get('role') === 'engineer' ? 'engineer' : 'operator');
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
          <select id="role" name="role">
            <option value="operator">操作員</option>
            <option value="engineer">工程人員</option>
          </select>
          {invalid && <p role="alert">帳號或密碼不符，請輸入 demo。</p>}
          <button className="primary">登入</button>
        </form>
      </section>
    </main>
  );
}
