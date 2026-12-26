import { useLayoutEffect, useSyncExternalStore } from 'react';
import {
  forgetShownScreens,
  samePages,
  showScreens,
  shownScreens,
  subscribeShownScreens,
  type PageScreens,
} from '../api/shown-snapshots';

/**
 * 把目前頁的快照放進共用的設備與讀值；放好後回傳 true，畫面才能讀取。
 * 快照還沒讀到時 screens 為 undefined。在繪製前完成，換到預抓過的頁面不會閃出上一頁的內容。
 */
export function usePageSnapshots(screens: PageScreens | undefined) {
  const shown = useSyncExternalStore(subscribeShownScreens, shownScreens);
  useLayoutEffect(() => {
    if (screens) showScreens(screens);
  });
  useLayoutEffect(() => forgetShownScreens, []);
  return screens !== undefined && samePages(shown, screens);
}
