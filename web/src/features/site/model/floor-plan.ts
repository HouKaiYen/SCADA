/** 頁面的平面圖；圖檔另存，多個頁面可共用同一張。 */
export type FloorPlan = {
  readonly id: string;
  readonly name: string;
  /** 原圖像素 */
  readonly width: number;
  readonly height: number;
};

/** 內建示範圖，尚未換圖的預設樓層使用 */
export const demoPlan: FloorPlan = {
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
}: Pick<FloorPlan, 'width' | 'height'>) => ({
  width: planWidth,
  height: Math.round((planWidth * height) / width),
});

export function isFloorPlan(value: unknown): value is FloorPlan {
  if (typeof value !== 'object' || value === null) return false;
  const { id, name, width, height } = value as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    typeof name === 'string' &&
    Number(width) > 0 &&
    Number(height) > 0
  );
}
