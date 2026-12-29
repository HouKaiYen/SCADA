import { planSrc } from '../api/site-source';
import type { FloorPlan } from '../model/floor-plan';

/** 平面圖的圖檔網址；沒有平面圖為 null。 */
export function usePlanSrc(plan: FloorPlan | null | undefined) {
  return plan ? planSrc(plan.id) : null;
}
