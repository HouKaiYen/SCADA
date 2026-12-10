import { FloorPlan } from '../../../shared/floor-plan/FloorPlan';
import { CommandSwitch } from '../../../shared/floor-plan/controls';
import { useAcknowledgements } from '../../../shared/floor-plan/hooks';
import type { FloorDevice } from '../../../shared/floor-plan/types';
import { GraphicBoard, type LegendItem } from '../GraphicBoard';
import { previewFloorImage } from '../devices/preview-floor';
import {
  assetParts,
  placeDevices,
  useFloorState,
  type GraphicViewProps,
} from './graphic-view';

const legend: LegendItem[] = [
  { kind: 'fan', state: 'running', label: '運轉中' },
  { kind: 'fan', state: 'stopped', label: '停止' },
  { kind: 'normal', state: 'normal', label: '無故障' },
  { kind: 'fault', state: 'fault', label: '通用設備故障' },
];

/** 送排風：一台風機一個標記，運轉 DI 與故障 DI 各自更新。 */
export function VentilationGraphic({
  subsystem,
  floor,
  editing,
  positions,
  onMove,
  markerBaseSize,
  editor,
}: GraphicViewProps) {
  const [running, setRunning] = useFloorState(floor, true);
  const [fault, setFault] = useFloorState(floor, false);
  const [command, setCommand] = useFloorState(floor, true);
  const acknowledgements = useAcknowledgements(`${floor}-${fault}`);
  const { label, id } = assetParts(subsystem.asset);

  const device: FloorDevice = {
    id,
    label,
    kind: 'fan',
    room: `${floor} 樓`,
    x: 50,
    y: 49,
    primaryPointId: 'run',
    points: acknowledgements.apply([
      {
        id: 'run',
        code: `${floor}F-${id}-RUN`,
        signal: 'DI',
        label: '運轉',
        value: running ? '運轉中' : '停止',
        level: 'normal',
        kind: 'fan',
        state: running ? 'running' : 'stopped',
      },
      {
        id: 'fault',
        code: `${floor}F-${id}-FLT`,
        signal: 'DI',
        label: '故障',
        value: fault ? '故障' : '無故障',
        level: fault ? 'alarm' : 'normal',
        kind: fault ? 'fault' : 'normal',
        state: fault ? 'fault' : 'normal',
      },
    ]),
    controls: editing ? undefined : (
      <CommandSwitch
        label={`${label}啟停`}
        command={command}
        feedback={running}
        status={command === running ? 'match' : 'waiting'}
        waitingText="等待運轉回饋"
        onToggle={() => setCommand((current) => !current)}
      />
    ),
  };

  return (
    <GraphicBoard
      legend={legend}
      side={editor}
      toolbar={
        !editing && (
          <div
            className="graphic-feedback-controls"
            role="group"
            aria-label="風機模擬回饋"
          >
            <button
              type="button"
              role="switch"
              aria-label="模擬運轉 DI"
              aria-checked={running}
              onClick={() => setRunning((current) => !current)}
            >
              運轉 DI {running ? '1 · 運轉中' : '0 · 停止'}
            </button>
            <button
              type="button"
              role="switch"
              aria-label="模擬故障 DI"
              aria-checked={fault}
              onClick={() => setFault((current) => !current)}
            >
              故障 DI {fault ? '1 · 故障' : '0 · 無故障'}
            </button>
          </div>
        )
      }
    >
      <FloorPlan
        image={previewFloorImage(floor)}
        devices={placeDevices([device], positions)}
        onMove={onMove}
        markerBaseSize={markerBaseSize}
        scope={String(floor)}
        onAcknowledge={(_, point) => acknowledgements.acknowledge(point.id)}
      />
    </GraphicBoard>
  );
}
