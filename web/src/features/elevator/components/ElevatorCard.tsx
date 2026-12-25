import { useState } from 'react';
import { DeviceCard } from '@/shared/floor-plan';
import {
  type Equipment,
  type EquipmentData,
  type Simulation,
  type PointLinks,
} from '@/features/equipment';
import {
  previewPermission,
  useControlPermission,
  useEquipmentDevice,
} from '@/features/equipment';
import { CameraFeed, CameraFeedDialog } from '@/features/cameras';
import type { VideoSource } from '@/features/cameras';
import './elevator.css';

/** 一台電梯：左側為「設備與點位」的設備卡片，右側為車廂監視器。 */
export function ElevatorCard({
  equipment,
  data,
  camera,
  controlSummary,
  preview,
}: {
  equipment: Equipment;
  data: EquipmentData;
  /** 還沒讀到或沒有權限時不顯示影像區 */
  camera?: VideoSource;
  /** 控制點位旁的控制摘要，由頁面提供（控制紀錄功能） */
  controlSummary: PointLinks['controlSummary'];
  /** 工程區預覽：警報開關只改變畫面，不送出命令 */
  preview?: boolean;
}) {
  const [sim, setSim] = useState<Simulation>({});
  const [enlarged, setEnlarged] = useState(false);
  const permission = useControlPermission();
  const device = useEquipmentDevice({
    equipment,
    data,
    permission: preview ? previewPermission : permission,
    sim,
    controlSummary,
    armingControl: !preview,
    onArm: (id, armed) =>
      setSim((current) => ({ ...current, [id]: { ...current[id], armed } })),
  });
  return (
    <article className="panel elevator-card">
      <div className="elevator-card__device">
        <DeviceCard device={device} />
        {!device.points.length && !device.controls && (
          <p>尚未綁定點位，請由工程人員在「設備與點位」設定。</p>
        )}
      </div>
      {camera && (
        <div className="elevator-card__camera">
          <CameraFeed camera={camera} />
          <button
            type="button"
            disabled={!camera.configured}
            onClick={() => setEnlarged(true)}
          >
            開啟大視窗
          </button>
        </div>
      )}
      {camera && enlarged && (
        <CameraFeedDialog camera={camera} onClose={() => setEnlarged(false)} />
      )}
    </article>
  );
}
