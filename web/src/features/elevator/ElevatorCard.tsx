import { ControlSummary } from '@/features/control-history/ControlSummary';
import { useState } from 'react';
import { DeviceCard } from '@/shared/floor-plan';
import {
  type Equipment,
  type EquipmentData,
  type Simulation,
} from '@/features/equipment';
import { useEquipmentDevice } from '@/features/equipment';
import {
  CameraFeed,
  CameraFeedDialog,
} from '@/features/surveillance/CameraFeed';
import {
  cameraStatus,
  type VideoSource,
} from '@/features/surveillance/cameras';
import './elevator.css';

/** 一台電梯：左側為「設備與點位」的設備卡片，右側為車廂監視器。 */
export function ElevatorCard({
  equipment,
  data,
  camera,
}: {
  equipment: Equipment;
  data: EquipmentData;
  camera: VideoSource;
}) {
  const [sim, setSim] = useState<Simulation>({});
  const [enlarged, setEnlarged] = useState(false);
  const device = useEquipmentDevice({
    equipment,
    data,
    sim,
    controlSummary: (pointId, arming) => (
      <ControlSummary pointId={pointId} arming={arming} />
    ),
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
      <div className="elevator-card__camera">
        <CameraFeed camera={camera} />
        <button
          type="button"
          disabled={cameraStatus(camera) !== 'online'}
          onClick={() => setEnlarged(true)}
        >
          開啟大視窗
        </button>
      </div>
      {enlarged && (
        <CameraFeedDialog camera={camera} onClose={() => setEnlarged(false)} />
      )}
    </article>
  );
}
