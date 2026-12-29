import type { ReactNode } from 'react';
import type { Equipment, EquipmentData, Point } from './equipment';

/** 點位被排程、連動使用的用途：control 控制對象、arming 警報開關、any 任何引用（刪除時用）。 */
export type PointUsageKind = 'control' | 'arming' | 'any';

export type AlarmTargetFieldProps = {
  readonly equipment: Equipment;
  /** 有值時設定點位，否則設定設備 */
  readonly point?: Point;
  readonly data: EquipmentData;
  readonly onChange: (next: EquipmentData) => void;
};

/**
 * 點位編輯畫面顯示、但屬於上層功能的資訊，由頁面提供：
 * 排程與連動的使用情形、控制摘要、警報跳到的欄位。
 */
export type PointLinks = {
  /** 點位被使用時，執行 action 前的提醒文字；未被使用時為空字串 */
  readonly usageWarning: (
    pointId: string,
    kind: PointUsageKind,
    action: string,
  ) => string;
  /** 點位的控制摘要；arming 為警報開關 */
  readonly controlSummary: (pointId: string, arming: boolean) => ReactNode;
  readonly alarmTargetField: (props: AlarmTargetFieldProps) => ReactNode;
};
