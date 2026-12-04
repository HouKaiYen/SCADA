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
  {
    id: 'ventilation',
    name: '送排風',
    asset: '排風機 EF-01',
    state: '正常',
    unit: '運轉中 · 42 Hz',
    alternate: { state: '異常', unit: '故障回饋 · 已停止' },
  },
  {
    id: 'water',
    name: '給排水',
    asset: '地下蓄水池 WT-01',
    state: '正常',
    unit: '水位 67%',
    alternate: { state: '異常', unit: '水位 18% · 低水位警報' },
  },
  {
    id: 'safety',
    name: '安全',
    asset: '地下室一氧化碳感知器 CO-01',
    state: '正常',
    unit: '一氧化碳 8 ppm',
    alternate: { state: '異常', unit: '一氧化碳濃度警報' },
  },
  {
    id: 'fire',
    name: '消防',
    asset: '消防受信總機 FACP-01',
    state: '正常',
    unit: '一樓迴路正常',
    alternate: { state: '異常', unit: '一樓火警回饋' },
  },
  {
    id: 'parking',
    name: '停管',
    asset: '地下停車場 PK-01',
    state: '正常',
    unit: '剩餘 24 個車位',
    alternate: { state: '正常', unit: '剩餘 0 個車位 · 滿位' },
  },
  {
    id: 'elevator',
    name: '電梯',
    asset: '客梯 EL-01',
    state: '正常',
    unit: '3 樓 · 上行',
    alternate: { state: '正常', unit: '8 樓 · 停止' },
  },
  {
    id: 'surveillance',
    name: '監視',
    asset: '大廳攝影機 CAM-01',
    state: '正常',
    unit: '串流連線正常',
    alternate: { state: '離線', unit: '串流中斷' },
  },
  {
    id: 'access',
    name: '門禁',
    asset: '一樓門禁 AC-01',
    state: '正常',
    unit: '門扇已關閉',
    alternate: { state: '異常', unit: '門扇逾時未關閉' },
  },
] as const;

export type PreviewSubsystem = (typeof subsystems)[number];

export function isConfigured(id: string) {
  return localStorage.getItem(`scada-preview-subsystem-${id}`) !== 'disabled';
}
