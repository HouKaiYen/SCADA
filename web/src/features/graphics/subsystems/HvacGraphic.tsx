import { FloorPlan } from '../../../shared/floor-plan/FloorPlan';
import { ControlSwitch } from '../../../shared/floor-plan/controls';
import type { FloorDevice } from '../../../shared/floor-plan/types';
import { GraphicBoard, type LegendItem } from '../GraphicBoard';
import { previewFloorImage } from '../devices/preview-floor';
import {
  assetParts,
  placeDevices,
  useFloorState,
  type GraphicViewProps,
} from './graphic-view';
import {
  getHvacLinkageFeedback,
  HvacEnvironment,
  type HvacLinkage,
} from './HvacEnvironment';

const legend: LegendItem[] = [
  { kind: 'acSwitch', state: 'stopped', label: '停止' },
  { kind: 'acSwitch', state: 'running', label: '運轉中' },
];

/** 空調：啟停與溫濕度自動連動，連動啟用時停用手動開關。 */
export function HvacGraphic({
  subsystem,
  floor,
  editing,
  positions,
  onMove,
  markerBaseSize,
  editor,
}: GraphicViewProps) {
  const [running, setRunning] = useFloorState(floor, false);
  const [linkage, setLinkage] = useFloorState<HvacLinkage | undefined>(
    floor,
    undefined,
  );
  const { label, id } = assetParts(subsystem.asset);

  const device: FloorDevice = {
    id,
    label,
    kind: 'acSwitch',
    room: `${floor} 樓`,
    x: 50,
    y: 49,
    primaryPointId: 'run',
    points: [
      {
        id: 'run',
        code: `${floor}F-${id}-RUN`,
        signal: 'DI',
        label: '運轉',
        value: running ? '運轉中' : '停止',
        level: 'normal',
        kind: 'acSwitch',
        state: running ? 'running' : 'stopped',
      },
    ],
    controls: editing ? undefined : (
      <ControlSwitch
        label="空調啟停"
        on={running}
        disabled={linkage?.enabled}
        text={linkage?.enabled ? '自動連動中' : undefined}
        onToggle={() => setRunning((current) => !current)}
      />
    ),
  };

  return (
    <GraphicBoard
      legend={legend}
      side={
        editing ? (
          editor
        ) : (
          <HvacEnvironment
            floor={floor}
            linkage={linkage}
            onApply={(settings) => {
              setLinkage(settings);
              setRunning((current) =>
                getHvacLinkageFeedback(floor, settings, current),
              );
            }}
          />
        )
      }
    >
      <FloorPlan
        image={previewFloorImage(floor)}
        devices={placeDevices([device], positions)}
        onMove={onMove}
        markerBaseSize={markerBaseSize}
        scope={String(floor)}
      />
    </GraphicBoard>
  );
}
