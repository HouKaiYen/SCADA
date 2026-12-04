export const subsystems = [
  {
    id: 'hvac',
    name: '空調',
    asset: '空調箱 AHU-01',
    state: '異常',
    unit: '溫度 29.4 °C',
  },
  {
    id: 'power',
    name: '電力',
    asset: '主配電盤 MDB-01',
    state: '正常',
    unit: '需量 128 kW',
  },
  {
    id: 'lighting',
    name: '照明',
    asset: '公共照明 L-01',
    state: '離線',
    unit: '通訊中斷',
  },
  {
    id: 'intercom',
    name: '對講機',
    asset: '梯廳對講機 IC-01',
    state: '異常',
    unit: '1 筆未確認求救警報',
  },
] as const;

export type PreviewSubsystem = (typeof subsystems)[number];

export function isConfigured(id: string) {
  return localStorage.getItem(`scada-preview-subsystem-${id}`) !== 'disabled';
}
