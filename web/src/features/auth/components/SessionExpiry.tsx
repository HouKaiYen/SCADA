import { useEffect, useRef } from 'react';
import { onSessionExpired } from '@/shared/api';
import type { Session } from '../model/session';
import { SignInFields } from './SignInFields';
import './session-expiry.css';

/** 使用者在這段時間內按過畫面或按鍵，被拒絕的操作才彈出登入框；背景的定期寫入不打擾值班畫面。 */
const recentInputMs = 30_000;

type Props = {
  readonly session: Session;
  /** 重新登入對話框是否開啟 */
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** 向伺服器重新確認目前身分 */
  readonly onRefresh: () => void;
  /** 重新登入成功；剛才被拒絕的操作不重送 */
  readonly onSignedIn: (username: string) => void;
};

/** 登入到期的提示與重新登入：時間到時不需操作即標示僅供查看，操作被拒絕時在原頁要求重新登入。 */
export function SessionExpiry(props: Props) {
  const { session, open, onOpenChange, onSignedIn } = props;
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    if (session.viewOnly || session.expiresInSeconds <= 0) return;
    const timer = setTimeout(
      () => latest.current.onRefresh(),
      session.expiresInSeconds * 1000 + 500,
    );
    return () => clearTimeout(timer);
  }, [session]);

  useEffect(() => {
    let lastInput = -Infinity;
    const input = () => {
      lastInput = Date.now();
    };
    window.addEventListener('pointerdown', input, true);
    window.addEventListener('keydown', input, true);
    const unsubscribe = onSessionExpired((operation) => {
      latest.current.onRefresh();
      if (operation && Date.now() - lastInput < recentInputMs)
        latest.current.onOpenChange(true);
    });
    return () => {
      window.removeEventListener('pointerdown', input, true);
      window.removeEventListener('keydown', input, true);
      unsubscribe();
    };
  }, []);

  return (
    <>
      {session.viewOnly && (
        <div className="session-expiry" role="status">
          <strong>登入已到期，僅供查看</strong>
          <button type="button" onClick={() => onOpenChange(true)}>
            重新登入
          </button>
        </div>
      )}
      {open && (
        <ReloginDialog
          username={session.username}
          onCancel={() => onOpenChange(false)}
          onSignedIn={(username) => {
            onOpenChange(false);
            onSignedIn(username);
          }}
        />
      )}
    </>
  );
}

function ReloginDialog({
  username,
  onCancel,
  onSignedIn,
}: {
  username: string;
  onCancel: () => void;
  onSignedIn: (username: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="relogin-dialog"
      aria-labelledby="relogin-title"
      onClose={onCancel}
    >
      <div className="login-panel">
        <h2 id="relogin-title">重新登入</h2>
        <p>登入後留在這一頁；剛才的操作沒有送出，需要時請再按一次。</p>
        <SignInFields defaultUsername={username} onSignedIn={onSignedIn} />
        <button type="button" onClick={onCancel}>
          繼續查看
        </button>
      </div>
    </dialog>
  );
}
