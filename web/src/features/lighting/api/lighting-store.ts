import { currentPageLayout, savePageLights } from '@/features/graphics';
import {
  planSize,
  scaleLights,
  type Light,
  type PlanSize,
} from '../model/lighting';

const subsystemId = 'lighting';

/** 伺服器對沒有的欄位回傳 null（例如點燈沒有 holes），畫面的燈具資料以「沒有這個欄位」表示。 */
export function withoutNulls(light: unknown): Light {
  return Object.fromEntries(
    Object.entries(light as Record<string, unknown>).filter(
      ([, value]) => value !== null,
    ),
  ) as Light;
}

/** 尚未儲存過時為 undefined；讀取的是畫面載入時從伺服器取得的內容。 */
export function loadLights(
  pageId: string,
  size: PlanSize,
): Light[] | undefined {
  const { version, lights } = currentPageLayout(subsystemId, pageId);
  return version > 0
    ? scaleLights(lights.map(withoutNulls), planSize, size)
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
