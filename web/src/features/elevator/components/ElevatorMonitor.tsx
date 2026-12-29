import { useEquipmentData, type PointLinks } from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import {
  camerasOf,
  elevatorsOf,
  useElevatorCameras,
} from '../api/elevator-cameras';
import { useElevatorScreen } from '../hooks/use-elevator-screen';
import { ElevatorCard } from './ElevatorCard';
import './elevator.css';

/** 監控區電梯：每台電梯的設備卡片與車廂監視器，不使用平面圖。 */
export function ElevatorMonitor({
  controlSummary,
}: {
  controlSummary: PointLinks['controlSummary'];
}) {
  const screen = useElevatorScreen();
  const data = useEquipmentData();
  const elevators = elevatorsOf(data);
  const query = useElevatorCameras();
  const cameras = query.data && camerasOf(elevators, query.data);
  if (!screen.data)
    return screen.isError ? (
      <LoadError
        what="電梯"
        error={screen.error}
        onRetry={() => void screen.refetch()}
      />
    ) : (
      <LoadingBlock what="電梯" minHeight={200} />
    );
  return (
    <div className="elevators">
      {elevators.length === 0 && (
        <p className="panel">
          尚未建立電梯，請由工程人員在「設備與點位」新增。
        </p>
      )}
      {query.error && elevators.length > 0 && (
        <LoadError
          what="車廂監視器"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      )}
      <div className="elevators__cards">
        {elevators.map((equipment) => (
          <ElevatorCard
            key={equipment.id}
            equipment={equipment}
            data={data}
            controlSummary={controlSummary}
            camera={cameras?.find(({ id }) => id === equipment.id)}
          />
        ))}
      </div>
    </div>
  );
}
