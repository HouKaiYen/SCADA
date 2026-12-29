import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { sessionQuery } from '@/features/auth';
import { allMessages, requireSignIn, SessionExpiredError } from '@/shared/api';
import { confirmAction, Toast, ToastArea } from '@/shared/ui';
import { useRenewTrial } from '../api/license-queries';

/** 試用結束後的「再次啟用試用」；頁首與系統設定頁共用同一個確認與送出流程。 */
export function RenewTrialButton({ label }: { label: string }) {
  const queryClient = useQueryClient();
  const renew = useRenewTrial();
  // 確認視窗開啟到送出之間也不能重複操作
  const busy = useRef(false);

  async function press() {
    if (busy.current) return;
    if (queryClient.getQueryData(sessionQuery.queryKey)?.viewOnly) {
      requireSignIn();
      return;
    }
    busy.current = true;
    const accepted = await confirmAction({
      action: '再次啟用',
      message: '採集、警報與控制會立即恢復，排程與連動可能馬上控制現場設備。',
    });
    if (accepted) await renew.mutateAsync().catch(() => undefined);
    busy.current = false;
  }

  // 登入到期由重新登入流程處理，不另外顯示失敗
  const failed = renew.isError && !(renew.error instanceof SessionExpiredError);
  return (
    <>
      <button
        type="button"
        className="primary run-status__renew"
        disabled={renew.isPending}
        onClick={() => void press()}
      >
        {label}
      </button>
      {failed && (
        <ToastArea>
          <Toast
            title="無法再次啟用試用"
            tone="error"
            sticky
            onClose={renew.reset}
          >
            {allMessages(renew.error)
              .map((item) => item.message)
              .join('')}
          </Toast>
        </ToastArea>
      )}
    </>
  );
}
