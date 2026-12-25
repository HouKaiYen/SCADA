import { currentSiteConfig, isBoardPage, type SitePage } from '@/features/site';
import type { Equipment } from './equipment';

/** 所在頁面是點位總表的設備不放平面圖。 */
export const isBoardHome = ({ pageId }: Pick<Equipment, 'pageId'>) =>
  currentSiteConfig().pages.some(
    (page) => page.id === pageId && isBoardPage(page),
  );

/** 所在頁面選項的名稱，點位總表另外標示。 */
export const homePageLabel = (page: SitePage) =>
  isBoardPage(page) ? `${page.name}（點位總表）` : page.name;
