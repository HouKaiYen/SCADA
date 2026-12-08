import type { ReactNode } from 'react';
import { isEquipmentAlarmState } from '../../../shared/ui/EquipmentIcon';
import type {
  FloorDevice,
  IconKind,
  IconState,
  PointLevel,
  SignalType,
} from '../../../shared/floor-plan/types';

export type SensorInput = {
  id: string;
  label: string;
  kind: IconKind;
  state: IconState;
  /** 狀態文字，例如「關閉」「漏水警報」 */
  status: string;
  /** 量測值，有值時取代狀態文字顯示在圖示磚 */
  reading?: string;
  x: number;
  y: number;
  room?: string;
  signal?: SignalType;
  /** 強制視為警報，例如 ATS 切到發電機供電 */
  alarm?: boolean;
  disarmed?: boolean;
  controls?: ReactNode;
};

export function sensorLevel(state: IconState, alarm?: boolean): PointLevel {
  if (state === 'offline') return 'offline';
  return (alarm ?? isEquipmentAlarmState(state)) ? 'alarm' : 'normal';
}

/** 單一點位的標記，標記圖示顯示該點位本身的狀態。 */
export function sensorDevice(input: SensorInput): FloorDevice {
  return {
    id: input.id,
    label: input.label,
    kind: input.kind,
    x: input.x,
    y: input.y,
    room: input.room,
    disarmed: input.disarmed,
    controls: input.controls,
    points: [
      {
        id: 'value',
        code: input.id,
        label: input.label,
        value: input.reading ?? input.status,
        level: sensorLevel(input.state, input.alarm),
        kind: input.kind,
        state: input.state,
        signal: input.signal,
      },
    ],
  };
}
