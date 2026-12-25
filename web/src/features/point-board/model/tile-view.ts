import type { FloorDevice, StatusMarkerProps } from '@/shared/floor-plan';

/** 格子的狀態色調：正常、離線或警報等級。 */
export type TileTone = 'normal' | 'offline' | '重大' | '一般' | '提示';

/** 一格的顯示內容：狀態文字、色調、發生中的警報、標記與設備卡片。 */
export type TileView = {
  readonly status: string;
  readonly tone: TileTone;
  /** 尚未確認的警報事件；工程預覽為發生中的警報列 */
  readonly pending: readonly string[];
  readonly marker: StatusMarkerProps;
  /** 卡片模式的設備卡片；群組沒有 */
  readonly device?: FloorDevice;
};
