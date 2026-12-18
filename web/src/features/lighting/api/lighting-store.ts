import { currentPageLayout, savePageLights } from '@/features/graphics';
import {
  planSize,
  scaleLights,
  type Light,
  type PlanSize,
} from '../model/lighting';

const subsystemId = 'lighting';

/** 尚未儲存過時為 undefined；讀取的是畫面載入時從伺服器取得的內容。 */
export function loadLights(
  pageId: string,
  size: PlanSize,
): Light[] | undefined {
  const { version, lights } = currentPageLayout(subsystemId, pageId);
  return version > 0
    ? scaleLights(lights as Light[], planSize, size)
    : undefined;
}

/** 儲存到伺服器；被他人更新或沒有權限時丟出錯誤。 */
export function saveLights(
  pageId: string,
  lights: readonly Light[],
  size: PlanSize,
) {
  return savePageLights(
    subsystemId,
    pageId,
    scaleLights(lights, size, planSize),
  );
}
