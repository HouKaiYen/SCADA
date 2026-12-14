/** 能源管理以卡片顯示電表與水表，沒有平面圖頁面；設備不指定頁面，① 也不配置頁面。 */
export const hasPages = (subsystemId: string) => subsystemId !== 'energy';

export const subsystems = [
  {
    id: 'hvac',
    name: '空調',
    asset: '空調箱 AHU-01',
    state: '正常',
    unit: '停止',
    icon: { kind: 'acSwitch', state: 'stopped' },
  },
  {
    id: 'power',
    name: '電力',
    asset: '主配電盤 MDB-01',
    state: '正常',
    unit: '需量 128 kW',
    icon: { kind: 'meter', state: 'normal' },
  },
  {
    id: 'energy',
    name: '能源管理',
    asset: '電表與水表卡片',
    state: '正常',
    unit: '用電與用水讀值',
    icon: { kind: 'meter', state: 'normal' },
  },
  {
    id: 'lighting',
    name: '照明',
    asset: '公共照明 L-01',
    state: '離線',
    unit: '通訊中斷',
    icon: { kind: 'light', state: 'offline' },
  },
  {
    id: 'intercom',
    name: '對講機',
    asset: '梯廳對講機 IC-01',
    state: '異常',
    unit: '1 筆未確認求救警報',
    icon: { kind: 'sos', state: 'fault' },
  },
  {
    id: 'ventilation',
    name: '送排風',
    asset: '排風機 EF-01',
    state: '正常',
    unit: '運轉中',
    icon: { kind: 'fan', state: 'running' },
  },
  {
    id: 'water',
    name: '給排水',
    asset: '地下蓄水池 WT-01',
    state: '正常',
    unit: '水位 67%',
    icon: { kind: 'waterLevel', state: 'water-normal' },
  },
  {
    id: 'safety',
    name: '安全',
    asset: '地下室一氧化碳感知器 CO-01',
    state: '正常',
    unit: '一氧化碳 8 ppm',
    icon: { kind: 'carbonMonoxide', state: 'normal' },
  },
  {
    id: 'fire',
    name: '消防',
    asset: '消防受信總機 FACP-01',
    state: '正常',
    unit: '一樓迴路正常',
    icon: { kind: 'alarmHorn', state: 'stopped' },
  },
  {
    id: 'parking',
    name: '停管',
    asset: '地下停車場 PK-01',
    state: '正常',
    unit: '剩餘 24 個車位',
    icon: { kind: 'normal', state: 'normal' },
  },
  {
    id: 'elevator',
    name: '電梯',
    asset: '客梯 EL-01',
    state: '正常',
    unit: '3 樓 · 上行',
    icon: { kind: 'elevator', state: 'going-up' },
  },
  {
    id: 'surveillance',
    name: '監視',
    asset: '大廳攝影機 CAM-01',
    state: '正常',
    unit: '串流連線正常',
    icon: { kind: 'camera', state: 'normal' },
  },
  {
    id: 'access',
    name: '門禁',
    asset: '一樓門禁 AC-01',
    state: '正常',
    unit: '門扇已關閉',
    icon: { kind: 'doorClosed', state: 'normal' },
  },
] as const;

export type PreviewSubsystem = (typeof subsystems)[number];

export function isConfigured(id: string) {
  return localStorage.getItem(`scada-preview-subsystem-${id}`) !== 'disabled';
}

export function setConfigured(id: string, enabled: boolean) {
  localStorage.setItem(
    `scada-preview-subsystem-${id}`,
    enabled ? 'enabled' : 'disabled',
  );
}
