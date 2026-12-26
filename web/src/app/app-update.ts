const reloadedKey = 'scada.reloaded-from';

/** 目前畫面使用的主程式；檔名含內容雜湊，等同版本 */
const currentEntry = () =>
  document.querySelector('script[type="module"][src]')?.getAttribute('src') ??
  null;

/** 伺服器目前首頁是否已改用別的主程式；連不上或回錯誤頁時當作沒有更新。 */
async function hasNewVersion(entry: string) {
  try {
    const response = await fetch('/index.html', { cache: 'no-store' });
    if (!response.ok) return false;
    const page = await response.text();
    return page.includes('type="module"') && !page.includes(`"${entry}"`);
  } catch {
    return false;
  }
}

/** 記下已為這個版本重新載入；記過或無法記錄時回傳 false，避免無限重整。 */
function markReloaded(entry: string) {
  try {
    if (sessionStorage.getItem(reloadedKey) === entry) return false;
    sessionStorage.setItem(reloadedKey, entry);
    return true;
  } catch {
    return false;
  }
}

/**
 * 頁面程式下載失敗時呼叫：確認伺服器已換新版才重新載入，同一個舊版只做一次。
 * 只是斷線時不重新載入，長開的監控畫面才不會變成瀏覽器的錯誤頁。
 */
export async function reloadIfUpdated(
  reload = () => window.location.reload(),
): Promise<boolean> {
  const entry = currentEntry();
  if (!entry || !(await hasNewVersion(entry)) || !markReloaded(entry))
    return false;
  reload();
  return true;
}
