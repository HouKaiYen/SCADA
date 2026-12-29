/** 頁面的平面圖；圖檔另存，多個頁面可共用同一張。 */
export type FloorPlan = {
  readonly id: string;
  readonly name: string;
  /** 原圖像素 */
  readonly width: number;
  readonly height: number;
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
