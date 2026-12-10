import { FloorPlan } from '../../../shared/floor-plan/FloorPlan';
import { useAcknowledgements } from '../../../shared/floor-plan/hooks';
import type { FloorDevice } from '../../../shared/floor-plan/types';
import { GraphicBoard, type LegendItem } from '../GraphicBoard';
import { previewFloorImage } from '../devices/preview-floor';
import { sensorDevice } from '../devices/sensor-device';
import {
  placeDevices,
  useFloorState,
  type GraphicViewProps,
} from './graphic-view';

const legend: LegendItem[] = [
  { kind: 'oilLevel', state: 'normal', label: '油位正常' },
  { kind: 'oilLevel', state: 'fault', label: '低油位警報' },
  { kind: 'voltage', state: 'normal', label: '電壓正常' },
  { kind: 'voltage', state: 'fault', label: '電壓偏低' },
  { kind: 'ats', state: 'ats-normal', label: 'ATS 台電供電' },
  { kind: 'ats', state: 'ats-backup', label: 'ATS 發電機供電', alarm: true },
  { kind: 'generator', state: 'stopped', label: '發電機停止' },
  { kind: 'generator', state: 'running', label: '發電機運轉中' },
  { kind: 'normal', state: 'normal', label: '充電器無故障' },
  { kind: 'fault', state: 'fault', label: '充電器故障警報' },
];

function powerDevices(floor: number, backup: boolean): FloorDevice[] {
  const room = `${floor} 樓`;
  return [
    sensorDevice({
      id: `${floor}F-OIL`,
      label: '發電機油位',
      kind: 'oilLevel',
      room,
      signal: 'AI',
      x: 50,
      y: 31,
      ...(backup
        ? { state: 'fault', status: '低油位警報', reading: '24%' }
        : { state: 'normal', status: '正常', reading: '72%' }),
    }),
    sensorDevice({
      id: `${floor}F-V`,
      label: '電壓',
      kind: 'voltage',
      room,
      signal: 'AI',
      x: 27,
      y: 49,
      ...(backup
        ? { state: 'fault', status: '電壓偏低', reading: '195 V' }
        : { state: 'normal', status: '正常', reading: '220 V' }),
    }),
    sensorDevice({
      id: `${floor}F-ATS`,
      label: 'ATS',
      kind: 'ats',
      room,
      x: 50,
      y: 49,
      ...(backup
        ? { state: 'ats-backup', status: '發電機供電', alarm: true }
        : { state: 'ats-normal', status: '台電供電' }),
    }),
    {
      id: `${floor}F-GEN`,
      label: '發電機',
      kind: 'generator',
      room,
      x: 73,
      y: 49,
      primaryPointId: 'run',
      points: [
        {
          id: 'run',
          code: `${floor}F-GEN-RUN`,
          signal: 'DI',
          label: '運轉',
          value: backup ? '運轉中' : '停止',
          level: 'normal',
          kind: 'generator',
          state: backup ? 'running' : 'stopped',
        },
        {
          id: 'charger',
          code: `${floor}F-GEN-CHG`,
          signal: 'DI',
          label: '充電器',
          value: backup ? '故障' : '無故障',
          level: backup ? 'alarm' : 'normal',
          kind: backup ? 'fault' : 'normal',
          state: backup ? 'fault' : 'normal',
        },
      ],
    },
  ];
}

/** 電力：油位、電壓、ATS 與發電機，切換模擬台電與發電機供電。 */
export function PowerGraphic({
  floor,
  editing,
  positions,
  onMove,
  markerBaseSize,
  editor,
}: GraphicViewProps) {
  const [backup, setBackup] = useFloorState(floor, false);
  const acknowledgements = useAcknowledgements(`${floor}-${backup}`);
  const devices = powerDevices(floor, backup).map((device) => ({
    ...device,
    points: acknowledgements.apply(device.points, `${device.id}:`),
  }));

  return (
    <GraphicBoard
      legend={legend}
      side={editor}
      toolbar={
        !editing && (
          <button
            type="button"
            aria-pressed={backup}
            onClick={() => setBackup((current) => !current)}
          >
            切換模擬狀態
          </button>
        )
      }
    >
      <FloorPlan
        image={previewFloorImage(floor)}
        devices={placeDevices(devices, positions)}
        onMove={onMove}
        markerBaseSize={markerBaseSize}
        scope={String(floor)}
        onAcknowledge={(device, point) =>
          acknowledgements.acknowledge(`${device.id}:${point.id}`)
        }
      />
    </GraphicBoard>
  );
}
