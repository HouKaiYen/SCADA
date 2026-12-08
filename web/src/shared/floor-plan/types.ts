import type { ComponentProps, ReactNode } from 'react';
import type { EquipmentIcon } from '../ui/EquipmentIcon';

type Icon = ComponentProps<typeof EquipmentIcon>;
export type IconKind = Icon['kind'];
export type IconState = NonNullable<Icon['state']>;

export type PointLevel = 'normal' | 'alarm' | 'offline';
export type AlarmAcknowledgement = 'unacknowledged' | 'acknowledged';
export type SignalType = 'DI' | 'DO' | 'AI' | 'AO' | 'MultiState';

export type FloorPoint = {
  id: string;
  code: string;
  label: string;
  value: string;
  level: PointLevel;
  kind: IconKind;
  state?: IconState;
  signal?: SignalType;
  ack?: AlarmAcknowledgement;
};

export type FloorDevice = {
  id: string;
  label: string;
  kind: IconKind;
  /** 圖面上的水平位置（%） */
  x: number;
  /** 圖面上的垂直位置（%） */
  y: number;
  points: FloorPoint[];
  /** 運轉回授點位；設備圖示依此點位顯示運轉或停止 */
  primaryPointId?: string;
  /** 標記圖示來源；未指定時，單一點位且沒有運轉回授的標記顯示點位圖示 */
  iconSource?: 'device' | 'point';
  room?: string;
  /** 警報期間卡片只列警報點位，並自動展開 */
  alarmOnly?: boolean;
  /** 警報開關關閉時的淡色虛線樣式 */
  disarmed?: boolean;
  controls?: ReactNode;
};
