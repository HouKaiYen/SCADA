import { isFirePanel } from '../io/fire-panel';
import { loadIo } from '../io/io-store';

/** 案場有受信總機時，消防分為受信總機與設備平面圖兩頁；沒有時只有平面圖。 */
export const hasFirePanel = () => loadIo().equipment.some(isFirePanel);

export const isFirePanelPage = (path: string) =>
  path.endsWith('/fire') && hasFirePanel();
