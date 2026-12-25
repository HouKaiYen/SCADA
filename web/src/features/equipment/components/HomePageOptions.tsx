import { isBoardPage, type SitePage } from '@/features/site';
import { homePageLabel } from '../model/home-page';

/** 所在頁面的選項：平面圖頁（清單由下到上，選單由上到下），其後是點位總表。 */
export function HomePageOptions({ pages }: { pages: readonly SitePage[] }) {
  return [
    ...pages.filter((page) => !isBoardPage(page)).reverse(),
    ...pages.filter(isBoardPage),
  ].map((page) => (
    <option key={page.id} value={page.id}>
      {homePageLabel(page)}
    </option>
  ));
}
