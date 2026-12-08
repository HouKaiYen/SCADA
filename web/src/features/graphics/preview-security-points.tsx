import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import type { FloorPlanPoint } from './gallery/FloorPlanIconPreview';

export type SecurityArming = {
  infrared: boolean;
  glassBreak: boolean;
};

export const defaultSecurityArming: SecurityArming = {
  infrared: true,
  glassBreak: true,
};

type SecurityReading = Pick<FloorPlanPoint, 'kind' | 'state' | 'status'> &
  Partial<Pick<FloorPlanPoint, 'reading'>>;

export const securityDetectors = [
  {
    key: 'infrared',
    id: 'pir',
    code: 'PIR-01',
    label: '紅外線',
    kind: 'infrared',
    position: 35,
    idle: '未偵測',
    detected: '偵測到人員',
  },
  {
    key: 'glassBreak',
    id: 'glass-break',
    code: 'GB-01',
    label: '玻璃破碎（音頻偵測）',
    kind: 'glassBreak',
    position: 65,
    idle: '未偵測',
    detected: '偵測到玻璃破碎音頻',
  },
] as const;

function detectorReading(
  detector: (typeof securityDetectors)[number],
  triggered: boolean,
  armed: boolean,
): SecurityReading {
  if (!armed)
    return {
      kind: detector.kind,
      state: 'stopped',
      status: triggered
        ? `${detector.detected}・不發警報`
        : `${detector.idle}・不發警報`,
    };
  return triggered
    ? {
        kind: detector.kind,
        state: 'fault',
        status: `${detector.detected}警報`,
      }
    : { kind: detector.kind, state: 'normal', status: detector.idle };
}

export function SecurityArmingSwitch({
  detector,
  armed,
  onToggle,
}: {
  detector: (typeof securityDetectors)[number];
  armed: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="graphic-equipment-switch"
      role="switch"
      aria-label={`${detector.label} ${detector.code} 警報開關`}
      aria-checked={armed}
      onClick={onToggle}
    >
      <EquipmentIcon kind="switch" state={armed ? 'on' : 'off'} />
      {armed ? '開啟' : '關閉'}
    </button>
  );
}

export function getPreviewSecurityPoints(
  floor: number,
  triggered: boolean,
  arming: SecurityArming,
  onToggleArming: (key: keyof SecurityArming) => void,
  canControl: boolean,
): FloorPlanPoint[] {
  const fixedPoints: (Omit<FloorPlanPoint, 'room' | keyof SecurityReading> & {
    reading: SecurityReading;
  })[] = [
    {
      id: 'door',
      label: '門位（常關）',
      position: 27,
      verticalPosition: 31,
      reading: triggered
        ? { kind: 'door', state: 'fault', status: '開啟警報', reading: 'DI 1' }
        : {
            kind: 'doorClosed',
            state: 'normal',
            status: '關閉',
            reading: 'DI 0',
          },
    },
    {
      id: 'sos',
      label: '緊急求救押扣',
      position: 50,
      verticalPosition: 31,
      reading: triggered
        ? { kind: 'sos', state: 'fault', status: '緊急求救警報' }
        : { kind: 'sos', state: 'normal', status: '待命' },
    },
    {
      id: 'co',
      label: '一氧化碳感知器',
      position: 73,
      verticalPosition: 31,
      reading: triggered
        ? {
            kind: 'carbonMonoxide',
            state: 'fault',
            status: '一氧化碳濃度警報',
            reading: '62 ppm',
          }
        : {
            kind: 'carbonMonoxide',
            state: 'normal',
            status: '正常',
            reading: '8 ppm',
          },
    },
  ];

  return [
    ...fixedPoints.map(({ reading, ...point }) => ({
      ...point,
      ...reading,
      displayId: `${floor}F-${point.id}`,
      room: `${floor} 樓`,
    })),
    ...securityDetectors.map((detector) => {
      const armed = arming[detector.key];
      return {
        ...detectorReading(detector, triggered, armed),
        id: detector.id,
        displayId: `${floor}F-${detector.code}`,
        label: detector.label,
        room: `${floor} 樓`,
        reading: `警報開關：${armed ? '開啟' : '關閉'}`,
        disarmed: !armed,
        position: detector.position,
        verticalPosition: 55,
        control: canControl ? (
          <SecurityArmingSwitch
            detector={detector}
            armed={armed}
            onToggle={() => onToggleArming(detector.key)}
          />
        ) : undefined,
      } satisfies FloorPlanPoint;
    }),
  ];
}

export const securityLegend = [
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
] as const;
