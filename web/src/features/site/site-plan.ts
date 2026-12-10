import type { SiteFloor } from './site-floors';

/** 頁面的平面圖；圖檔另存，多個頁面可共用同一張。 */
export type SitePlan = {
  readonly id: string;
  readonly name: string;
  /** 原圖像素 */
  readonly width: number;
  readonly height: number;
};

/** 內建示範圖，尚未換圖的預設樓層使用 */
export const demoPlan: SitePlan = {
  id: 'demo',
  name: '示範平面圖',
  width: 1515,
  height: 1080,
};

/** 圖控一律以此寬度為座標，標記與線條大小不受原圖解析度影響。 */
export const planWidth = 1515;

export const planSizeOf = ({
  width,
  height,
}: Pick<SitePlan, 'width' | 'height'>) => ({
  width: planWidth,
  height: Math.round((planWidth * height) / width),
});

export function isSitePlan(value: unknown): value is SitePlan {
  if (typeof value !== 'object' || value === null) return false;
  const { id, name, width, height } = value as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    typeof name === 'string' &&
    Number(width) > 0 &&
    Number(height) > 0
  );
}

/** 將圖面套用到選取的頁面；plan 為 null 時移除圖面。 */
export const assignPlan = (
  floors: readonly SiteFloor[],
  floorIds: readonly string[],
  plan: SitePlan | null,
): SiteFloor[] =>
  floors.map((floor) =>
    floorIds.includes(floor.id) ? { ...floor, plan } : floor,
  );

/** 換圖後長寬比例不同的頁面，標記可能不在原本的位置上。 */
export const reshapedFloors = (
  floors: readonly SiteFloor[],
  floorIds: readonly string[],
  plan: SitePlan,
): SiteFloor[] =>
  floors.filter((floor) => {
    if (!floorIds.includes(floor.id) || !floor.plan) return false;
    const ratio = floor.plan.width / floor.plan.height;
    return Math.abs(plan.width / plan.height / ratio - 1) > 0.01;
  });
