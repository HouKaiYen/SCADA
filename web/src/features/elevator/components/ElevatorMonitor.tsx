import { useState } from 'react';
import { loadEquipmentData, type PointLinks } from '@/features/equipment';
import { elevatorsOf, loadElevatorCameras } from '../api/elevator-store';
import { ElevatorCard } from './ElevatorCard';
import './elevator.css';

/** 監控區電梯：每台電梯的設備卡片與車廂監視器，不使用平面圖。 */
export function ElevatorMonitor({
  controlSummary,
}: {
  controlSummary: PointLinks['controlSummary'];
}) {
  const [data] = useState(loadEquipmentData);
  const [cameras] = useState(() => loadElevatorCameras(data));
  const elevators = elevatorsOf(data);
  return (
    <div className="elevators">
      {elevators.length === 0 && (
        <p className="panel">
          尚未建立電梯，請由工程人員在「設備與點位」新增。
        </p>
      )}
      <div className="elevators__cards">
        {elevators.map((equipment) => (
          <ElevatorCard
            key={equipment.id}
            equipment={equipment}
            data={data}
            controlSummary={controlSummary}
            camera={cameras[equipment.id]}
          />
        ))}
      </div>
    </div>
  );
}
