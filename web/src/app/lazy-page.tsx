import { lazy, type ComponentType } from 'react';
import { LoadError } from '@/shared/ui';
import { reloadIfUpdated } from './app-update';

/** 等待重新載入的時間；使用者在瀏覽器的離開確認選擇留下時，之後改顯示說明 */
const reloadWaitMs = 5000;

const loadFailure = new Error('系統可能已更新，或目前連不上伺服器。');

function PageLoadFailed() {
  return (
    <LoadError
      what="這個頁面"
      error={loadFailure}
      onRetry={() => window.location.reload()}
    />
  );
}

/**
 * 開啟時才下載的頁面。更版後舊分頁找不到舊檔案時自動重新載入一次；
 * 其他失敗（例如斷線）顯示原因，由使用者決定何時重新讀取。
 * 只用在換頁時：離開前的未儲存確認已由原頁面處理，頁面內的區塊不可使用。
 */
export function lazyPage<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
) {
  return lazy(async (): Promise<{ default: ComponentType<Props> }> => {
    try {
      return { default: await load() };
    } catch {
      if (await reloadIfUpdated())
        await new Promise((resolve) => setTimeout(resolve, reloadWaitMs));
      return { default: PageLoadFailed };
    }
  });
}
