import type { AlarmRow } from '@/features/alarms';
import type { FloorDevice, StatusMarkerProps } from '@/shared/floor-plan';

/** 格子的狀態色調：正常、離線或警報等級。 */
export type TileTone = 'normal' | 'offline' | '重大' | '一般' | '提示';

/** 一格的顯示內容：狀態文字、色調、發生中的警報、標記與設備卡片。 */
export type TileView = {
  readonly status: string;
  readonly tone: TileTone;
  /** 正在發生的警報 */
  readonly active: readonly AlarmRow[];
  readonly marker: StatusMarkerProps;
  /** 卡片模式的設備卡片；群組沒有 */
  readonly device?: FloorDevice;
};
