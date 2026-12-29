import { useState } from 'react';
import type { FloorDevice, FloorPoint } from '@/shared/floor-plan';
import {
  type Equipment,
  type EquipmentData,
  type Point,
  liveReadings,
  simValue,
  type Simulation,
  type PointLinks,
} from '@/features/equipment';
import {
  previewPermission,
  useControlPermission,
  useEquipmentDevices,
} from '@/features/equipment';
import { usePointAlarms, type PointAlarm } from '@/features/alarms';

/**
 * 監控頁的設備狀態：開關、警報開關與警報確認。
 * 點位是否警報與是否確認以伺服器的警報事件為準；工程預覽依讀值在瀏覽器判斷。
 */
export function useMonitoredDevices(
  data: EquipmentData,
  {
    shown,
    controlSummary,
    preview,
  }: {
    /** 畫面上會顯示的點位；只讀取這些點位的警報 */
    shown: readonly Point[];
    /** 控制點位旁的控制摘要，由頁面提供（控制紀錄功能） */
    controlSummary: PointLinks['controlSummary'];
    /** 工程區預覽：警報開關只改變畫面、警報依讀值判斷，不送出命令 */
    preview?: boolean;
  },
) {
  const [sim, setSim] = useState<Simulation>({});
  const pointIds = [...new Set(shown.map(({ id }) => id))].sort();
  const alarms = usePointAlarms(pointIds, { enabled: !preview });
  const permission = useControlPermission();
  const { deviceOf, ...controls } = useEquipmentDevices({
    data,
    permission: preview ? previewPermission : permission,
    sim,
    controlSummary,
    armingControl: !preview,
    onArm: (id, armed) =>
      setSim((current) => ({ ...current, [id]: { ...current[id], armed } })),
  });
  /** 停用、離線與警報開關關閉的點位照原樣呈現，不標示警報。 */
  function withAlarm(point: FloorPoint): FloorPoint {
    if (point.level === 'offline' || point.level === 'disabled') return point;
    const alarm = point.disarmed ? undefined : alarms.byPoint.get(point.id);
    if (!alarm) return { ...point, level: 'normal' };
    const pending = alarm.unacknowledged;
    return {
      ...point,
      level: 'alarm',
      ack: pending.length ? 'unacknowledged' : 'acknowledged',
      acknowledging: alarms.isSending(pending),
      ackFailed: alarms.hasFailed(pending),
    };
  }
  const send = preview ? undefined : alarms.acknowledge;
  return {
    ...controls,
    /** 監控中的點位警報；停用、離線與警報開關關閉的點位沒有 */
    alarmOf: (point: Point): PointAlarm | undefined =>
      controls.isOffline(point) || !controls.isArmed(point)
        ? undefined
        : alarms.byPoint.get(point.id),
    alarmState: alarms,
    valueOf: (point: Point) => simValue(point, sim, liveReadings),
    /** 確認該點位所有未確認的警報事件；沒有權限時為 undefined */
    acknowledge:
      send &&
      ((_: FloorDevice, point: FloorPoint) =>
        send(alarms.byPoint.get(point.id)?.unacknowledged ?? [])),
    /** 頁面已標示子系統與位置，卡片只顯示設備名稱 */
    deviceOf: (equipment: Equipment, onlyPointId?: string): FloorDevice => {
      const device = deviceOf(equipment, onlyPointId);
      return {
        ...device,
        code: '',
        points: preview ? device.points : device.points.map(withAlarm),
      };
    },
  };
}
