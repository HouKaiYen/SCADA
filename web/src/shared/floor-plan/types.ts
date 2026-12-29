import type { ComponentProps, ReactNode } from 'react';
import type { EquipmentIcon } from '@/shared/ui';

type Icon = ComponentProps<typeof EquipmentIcon>;
export type IconKind = Icon['kind'];
export type IconState = NonNullable<Icon['state']>;

/** disabled 為通訊已停用：中性呈現，不算異常。 */
export type PointLevel = 'normal' | 'alarm' | 'offline' | 'disabled';
export type AlarmAcknowledgement = 'unacknowledged' | 'acknowledged';
export type SignalType = 'DI' | 'DO' | 'AI' | 'AO' | 'MultiState';

/** 卡片由上到下的列，每列為點位 id；數值各自一列，圖示磚可並排。 */
export type CardRows = readonly (readonly string[])[];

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
  /** 確認請求送出中 */
  acknowledging?: boolean;
  /** 確認失敗 */
  ackFailed?: boolean;
  /** 卡片顯示方式：圖示磚（預設）或只列名稱、數值與單位 */
  display?: 'tile' | 'value';
  /** 所屬警報開關關閉：照常顯示偵測狀態但不發警報，以虛線淡色呈現 */
  disarmed?: boolean;
};

export type FloorDevice = {
  /** 單台設備的名稱顯示設定，未指定時沿用圖面設定。 */
  showMarkerName?: boolean;
  id: string;
  /** 顯示用的編號或位置；未指定時為 id，空字串為不顯示 */
  code?: string;
  label: string;
  kind: IconKind;
  /** 設備圖示的外觀；未指定時依運轉回授點位 */
  iconState?: IconState;
  /** 圖面上的水平位置（%） */
  x: number;
  /** 圖面上的垂直位置（%） */
  y: number;
  points: FloorPoint[];
  /** 卡片上點位區塊的排列；未指定時圖示磚一列、數值各一列 */
  cardRows?: CardRows;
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
  /** 控制區中離線的點位數；這些點位不在 points 內 */
  offlineControls?: number;
};
