import { FloorPlan } from '../../../shared/floor-plan/FloorPlan';
import { useAcknowledgements } from '../../../shared/floor-plan/hooks';
import { GraphicBoard } from '../GraphicBoard';
import { previewFloorImage } from '../devices/preview-floor';
import { sensorDevice } from '../devices/sensor-device';
import {
  assetParts,
  placeDevices,
  useFloorState,
  type GraphicViewProps,
} from './graphic-view';

/** 其餘子系統：單一主要點位，可切換兩種模擬狀態。 */
export function GenericGraphic({
  subsystem,
  floor,
  editing,
  positions,
  onMove,
  markerBaseSize,
  editor,
}: GraphicViewProps) {
  const [alternate, setAlternate] = useFloorState(floor, false);
  const acknowledgements = useAcknowledgements(`${floor}-${alternate}`);
  const reading = alternate ? subsystem.alternate : subsystem;
  const { label, id } = assetParts(subsystem.asset);
  const device = sensorDevice({
    id: `${floor}F-${id}`,
    label,
    kind: reading.icon.kind,
    state: reading.icon.state,
    status: reading.state,
    reading: reading.unit,
    room: `${floor} 樓`,
    x: 50,
    y: 49,
  });

  return (
    <GraphicBoard
      legend={[
        { ...subsystem.icon, label: subsystem.unit },
        { ...subsystem.alternate.icon, label: subsystem.alternate.unit },
      ]}
      side={editor}
      toolbar={
        !editing && (
          <button
            type="button"
            aria-pressed={alternate}
            onClick={() => setAlternate((current) => !current)}
          >
            切換模擬狀態
          </button>
        )
      }
    >
      <FloorPlan
        image={previewFloorImage(floor)}
        devices={placeDevices(
          [{ ...device, points: acknowledgements.apply(device.points) }],
          positions,
        )}
        onMove={onMove}
        markerBaseSize={markerBaseSize}
        scope={String(floor)}
        onAcknowledge={(_, point) => acknowledgements.acknowledge(point.id)}
      />
    </GraphicBoard>
  );
}
