import { FloorPlan } from '../../../shared/floor-plan/FloorPlan';
import { ControlSwitch } from '../../../shared/floor-plan/controls';
import { useAcknowledgements } from '../../../shared/floor-plan/hooks';
import { StatusMarker } from '../../../shared/ui/StatusMarker';
import { GraphicBoard, type LegendItem } from '../GraphicBoard';
import { previewFloorImage } from '../devices/preview-floor';
import { sensorDevice, type SensorInput } from '../devices/sensor-device';
import {
  placeDevices,
  useFloorState,
  type GraphicViewProps,
} from './graphic-view';

type ArmingKey = 'infrared' | 'glassBreak';
type SecurityArming = Record<ArmingKey, boolean>;

const defaultArming: SecurityArming = { infrared: true, glassBreak: true };

const detectors = [
  {
    key: 'infrared',
    code: 'PIR-01',
    label: '紅外線',
    kind: 'infrared',
    x: 35,
    idle: '未偵測',
    detected: '偵測到人員',
  },
  {
    key: 'glassBreak',
    code: 'GB-01',
    label: '玻璃破碎（音頻偵測）',
    kind: 'glassBreak',
    x: 65,
    idle: '未偵測',
    detected: '偵測到玻璃破碎音頻',
  },
] as const;

const legend: LegendItem[] = [
  { kind: 'doorClosed', state: 'normal', label: '門位關閉' },
  { kind: 'door', state: 'fault', label: '門位開啟警報' },
  { kind: 'sos', state: 'normal', label: '緊急求救押扣待命' },
  { kind: 'sos', state: 'fault', label: '緊急求救警報' },
  { kind: 'infrared', state: 'normal', label: '紅外線未偵測' },
  { kind: 'infrared', state: 'fault', label: '紅外線偵測警報' },
  { kind: 'glassBreak', state: 'normal', label: '玻璃破碎未偵測' },
  { kind: 'glassBreak', state: 'fault', label: '玻璃破碎偵測警報' },
  {
    kind: 'infrared',
    state: 'stopped',
    disarmed: true,
    label: '虛線淡色：警報開關關閉，偵測不發警報',
  },
  { kind: 'carbonMonoxide', state: 'normal', label: '一氧化碳正常' },
  { kind: 'carbonMonoxide', state: 'fault', label: '一氧化碳濃度警報' },
  { kind: 'offline', state: 'offline', label: '通訊離線或資料無效' },
];

function fixedSensors(floor: number, triggered: boolean): SensorInput[] {
  const room = `${floor} 樓`;
  return [
    {
      id: `${floor}F-door`,
      label: '門位（常關）',
      room,
      signal: 'DI',
      x: 27,
      y: 31,
      ...(triggered
        ? {
            kind: 'door',
            state: 'fault',
            status: '開啟警報',
            reading: 'DI 1',
          }
        : {
            kind: 'doorClosed',
            state: 'normal',
            status: '關閉',
            reading: 'DI 0',
          }),
    },
    {
      id: `${floor}F-sos`,
      label: '緊急求救押扣',
      room,
      signal: 'DI',
      kind: 'sos',
      x: 50,
      y: 31,
      ...(triggered
        ? { state: 'fault', status: '緊急求救警報' }
        : { state: 'normal', status: '待命' }),
    },
    {
      id: `${floor}F-co`,
      label: '一氧化碳感知器',
      room,
      signal: 'AI',
      kind: 'carbonMonoxide',
      x: 73,
      y: 31,
      ...(triggered
        ? { state: 'fault', status: '一氧化碳濃度警報', reading: '62 ppm' }
        : { state: 'normal', status: '正常', reading: '8 ppm' }),
    },
  ];
}

function detectorSensor(
  floor: number,
  detector: (typeof detectors)[number],
  triggered: boolean,
  armed: boolean,
): SensorInput {
  const base = {
    id: `${floor}F-${detector.code}`,
    label: detector.label,
    kind: detector.kind,
    room: `${floor} 樓`,
    signal: 'DI',
    x: detector.x,
    y: 55,
    disarmed: !armed,
  } as const;
  if (!armed)
    return {
      ...base,
      state: 'stopped',
      status: `${triggered ? detector.detected : detector.idle}・不發警報`,
    };
  return triggered
    ? { ...base, state: 'fault', status: `${detector.detected}警報` }
    : { ...base, state: 'normal', status: detector.idle };
}

/** 安全：保全點位，紅外線與玻璃破碎各有警報開關。 */
export function SecurityGraphic({
  floor,
  editing,
  positions,
  onMove,
  markerBaseSize,
  editor,
}: GraphicViewProps) {
  const [triggered, setTriggered] = useFloorState(floor, false);
  const [arming, setArming] = useFloorState(floor, defaultArming);
  const acknowledgements = useAcknowledgements(`${floor}-${triggered}`);

  function toggleArming(key: ArmingKey) {
    setArming((current) => ({ ...current, [key]: !current[key] }));
  }

  function armingSwitch(detector: (typeof detectors)[number]) {
    return (
      <ControlSwitch
        label={`${detector.label} ${detector.code} 警報開關`}
        on={arming[detector.key]}
        onToggle={() => toggleArming(detector.key)}
      />
    );
  }

  const detectorInputs = detectors.map((detector) =>
    detectorSensor(floor, detector, triggered, arming[detector.key]),
  );
  const devices = [
    ...fixedSensors(floor, triggered).map(sensorDevice),
    ...detectorInputs.map((input, index) =>
      sensorDevice({
        ...input,
        controls: editing ? undefined : armingSwitch(detectors[index]),
      }),
    ),
  ].map((device) => ({
    ...device,
    points: acknowledgements.apply(device.points, `${device.id}:`),
  }));

  return (
    <GraphicBoard
      legend={legend}
      toolbar={
        !editing && (
          <button
            type="button"
            aria-pressed={triggered}
            onClick={() => setTriggered((current) => !current)}
          >
            切換模擬狀態
          </button>
        )
      }
      side={
        editing ? (
          editor
        ) : (
          <section className="panel security-arming">
            <h2>警報開關</h2>
            <p>開關關閉時，偵測器仍回報狀態，但不發警報。</p>
            <ul>
              {detectors.map((detector, index) => {
                const input = detectorInputs[index];
                return (
                  <li key={detector.key}>
                    <StatusMarker
                      kind={detector.kind}
                      state={input.state}
                      disarmed={input.disarmed}
                    />
                    <span>
                      <strong>{detector.label}</strong>
                      <small>
                        {input.id} · {input.status}
                      </small>
                    </span>
                    {armingSwitch(detector)}
                  </li>
                );
              })}
            </ul>
          </section>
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
