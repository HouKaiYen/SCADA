import type { ReactNode } from 'react';
import { SignInFields } from './SignInFields';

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
  return (
    <main className="login">
      <section className="panel login-panel">
        <span className="brand">SCADA</span>
        <h1>登入</h1>
        {notice && <p>{notice}</p>}
        <SignInFields onSignedIn={onSignedIn} />
        {children}
      </section>
    </main>
  );
}
