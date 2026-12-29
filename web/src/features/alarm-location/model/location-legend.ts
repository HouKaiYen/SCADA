import type { IconKind, IconState, LegendItem } from '@/shared/floor-plan';
import { isEquipmentAlarmState } from '@/shared/ui';

/** 警報位置平面圖的圖例；圖示與圖面上的設備相同。 */
export function locationLegend({
  kind,
  state,
}: {
  kind: IconKind;
  state: IconState;
}): LegendItem[] {
  // 警報外觀的圖示不能拿來說明正常
  const icon = {
    kind,
    state: isEquipmentAlarmState(state) ? ('stopped' as const) : state,
  };
  return [
    { ...icon, label: '設備正常（含已復歸未確認）' },
    { ...icon, alarm: 'unacknowledged', label: '警報未確認' },
    { ...icon, alarm: 'acknowledged', label: '警報已確認' },
    { kind: 'camera', state: 'normal', label: '攝影機，藍色扇形為朝向與視角' },
  ];
}
