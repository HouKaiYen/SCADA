import { useState } from 'react';
import {
  useAcknowledgements,
  type FloorDevice,
  type FloorPoint,
} from '@/shared/floor-plan';
import {
  type Equipment,
  type EquipmentData,
  type Point,
  liveReadings,
  simValue,
  type Simulation,
  type PointLinks,
} from '@/features/equipment';
import { useEquipmentDevices } from '@/features/equipment';

/** 監控頁的設備狀態：開關、警報開關與警報確認。 */
export function useMonitoredDevices(
  data: EquipmentData,
  {
    controlSummary,
    linkedPointId,
    preview,
  }: {
    /** 控制點位旁的控制摘要，由頁面提供（控制紀錄功能） */
    controlSummary: PointLinks['controlSummary'];
    /** 由自動連動控制的點位，停用手動開關 */
    linkedPointId?: string;
    /** 工程區預覽：警報開關只改變畫面，不送出命令 */
    preview?: boolean;
  },
) {
  const [sim, setSim] = useState<Simulation>({});
  const acknowledgements = useAcknowledgements();
  const { deviceOf, ...controls } = useEquipmentDevices({
    data,
    sim,
    linkedPointId,
    controlSummary,
    armingControl: !preview,
    onArm: (id, armed) =>
      setSim((current) => ({ ...current, [id]: { ...current[id], armed } })),
  });
  return {
    ...controls,
    /** 預覽的模擬讀值，點位總表的群組狀態也依此判斷 */
    sim,
    simulate: setSim,
    valueOf: (point: Point) => simValue(point, sim, liveReadings),
    acknowledge: (_: FloorDevice, point: FloorPoint) =>
      acknowledgements.acknowledge(point.id),
    /** 以點位 id 確認，點位總表與平面圖共用確認狀態 */
    acknowledgePoint: (pointId: string) =>
      acknowledgements.acknowledge(pointId),
    /** 頁面已標示子系統與位置，卡片只顯示設備名稱 */
    deviceOf: (equipment: Equipment, onlyPointId?: string): FloorDevice => {
      const device = deviceOf(equipment, onlyPointId);
      return {
        ...device,
        code: '',
        points: acknowledgements.apply(device.points),
      };
    },
  };
}
