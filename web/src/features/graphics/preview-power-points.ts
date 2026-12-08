import type { FloorPlanPoint } from './gallery/FloorPlanIconPreview';

type PowerReading = Pick<
  FloorPlanPoint,
  'state' | 'status' | 'reading' | 'alarm'
> &
  Partial<Pick<FloorPlanPoint, 'kind'>>;
type PowerPoint = Omit<
  FloorPlanPoint,
  Exclude<keyof PowerReading, 'kind'> | 'room'
> & {
  normal: PowerReading;
  backup: PowerReading;
};

const powerPoints: readonly PowerPoint[] = [
  {
    id: 'oil',
    label: '發電機油位',
    kind: 'oilLevel',
    verticalPosition: 31,
    normal: { state: 'normal', status: '正常', reading: '72%' },
    backup: { state: 'fault', status: '低油位警報', reading: '24%' },
  },
  {
    id: 'voltage',
    label: '電壓',
    kind: 'voltage',
    position: 27,
    verticalPosition: 49,
    normal: { state: 'normal', status: '正常', reading: '220 V' },
    backup: { state: 'fault', status: '電壓偏低', reading: '195 V' },
  },
  {
    id: 'ats',
    label: 'ATS',
    kind: 'ats',
    position: 50,
    verticalPosition: 49,
    normal: {
      state: 'ats-normal',
      status: '台電供電',
      reading: '台電側 DI 1 · 發電機側 DI 0',
    },
    backup: {
      state: 'ats-backup',
      status: '發電機供電',
      reading: '台電側 DI 0 · 發電機側 DI 1',
      alarm: true,
    },
  },
  {
    id: 'generator-run',
    label: '發電機運轉狀態',
    kind: 'generator',
    position: 73,
    verticalPosition: 49,
    normal: { state: 'stopped', status: '停止' },
    backup: { state: 'running', status: '運轉中' },
  },
  {
    id: 'generator-fault',
    label: '發電機故障狀態',
    kind: 'normal',
    position: 50,
    verticalPosition: 67,
    normal: { state: 'normal', status: '無故障' },
    backup: { kind: 'fault', state: 'fault', status: '充電器故障警報' },
  },
];

export function getPreviewPowerPoints(
  floor: number,
  position: number,
  showAlternate: boolean,
): FloorPlanPoint[] {
  return powerPoints.map(({ normal, backup, ...point }) => ({
    ...point,
    ...(showAlternate ? backup : normal),
    displayId: `${floor}F-${point.id}`,
    room: `${floor} 樓`,
    position: point.position ?? position,
  }));
}
