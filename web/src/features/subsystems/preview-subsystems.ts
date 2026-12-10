export const subsystems = [
  {
    id: 'hvac',
    name: '空調',
    asset: '空調箱 AHU-01',
    state: '正常',
    unit: '停止',
    icon: { kind: 'acSwitch', state: 'stopped' },
    alternate: {
      state: '正常',
      unit: '運轉中',
      icon: { kind: 'acSwitch', state: 'running' },
    },
  },
  {
    id: 'power',
    name: '電力',
    asset: '主配電盤 MDB-01',
    state: '正常',
    unit: '需量 128 kW',
    icon: { kind: 'meter', state: 'normal' },
    alternate: {
      state: '異常',
      unit: '需量 162 kW · 超過模擬門檻',
      icon: { kind: 'meter', state: 'fault' },
    },
  },
  {
    id: 'energy',
    name: '能源管理',
    asset: '電表與水表卡片',
    state: '正常',
    unit: '用電與用水讀值',
    icon: { kind: 'meter', state: 'normal' },
    alternate: {
      state: '離線',
      unit: '通訊中斷',
      icon: { kind: 'meter', state: 'offline' },
    },
  },
  {
    id: 'lighting',
    name: '照明',
    asset: '公共照明 L-01',
    state: '離線',
    unit: '通訊中斷',
    icon: { kind: 'light', state: 'offline' },
    alternate: {
      state: '正常',
      unit: '公共照明迴路已開啟',
      icon: { kind: 'light', state: 'on' },
    },
  },
  {
    id: 'intercom',
    name: '對講機',
    asset: '梯廳對講機 IC-01',
    state: '異常',
    unit: '1 筆未確認求救警報',
    icon: { kind: 'sos', state: 'fault' },
    alternate: {
      state: '正常',
      unit: '對講機待命',
      icon: { kind: 'intercom', state: 'normal' },
    },
  },
  {
    id: 'ventilation',
    name: '送排風',
    asset: '排風機 EF-01',
    state: '正常',
    unit: '運轉中',
    icon: { kind: 'fan', state: 'running' },
    alternate: {
      state: '正常',
      unit: '停止',
      icon: { kind: 'fan', state: 'stopped' },
    },
  },
  {
    id: 'water',
    name: '給排水',
    asset: '地下蓄水池 WT-01',
    state: '正常',
    unit: '水位 67%',
    icon: { kind: 'waterLevel', state: 'water-normal' },
    alternate: {
      state: '異常',
      unit: '水位 18% · 低水位警報',
      icon: { kind: 'waterLevel', state: 'water-low' },
    },
  },
  {
    id: 'safety',
    name: '安全',
    asset: '地下室一氧化碳感知器 CO-01',
    state: '正常',
    unit: '一氧化碳 8 ppm',
    icon: { kind: 'carbonMonoxide', state: 'normal' },
    alternate: {
      state: '異常',
      unit: '一氧化碳濃度警報',
      icon: { kind: 'carbonMonoxide', state: 'fault' },
    },
  },
  {
    id: 'fire',
    name: '消防',
    asset: '消防受信總機 FACP-01',
    state: '正常',
    unit: '一樓迴路正常',
    icon: { kind: 'alarmHorn', state: 'stopped' },
    alternate: {
      state: '異常',
      unit: '一樓火警回饋',
      icon: { kind: 'alarmHorn', state: 'sounding' },
    },
  },
  {
    id: 'parking',
    name: '停管',
    asset: '地下停車場 PK-01',
    state: '正常',
    unit: '剩餘 24 個車位',
    icon: { kind: 'normal', state: 'normal' },
    alternate: {
      state: '正常',
      unit: '剩餘 0 個車位 · 滿位',
      icon: { kind: 'normal', state: 'stopped' },
    },
  },
  {
    id: 'elevator',
    name: '電梯',
    asset: '客梯 EL-01',
    state: '正常',
    unit: '3 樓 · 上行',
    icon: { kind: 'elevator', state: 'going-up' },
    alternate: {
      state: '正常',
      unit: '8 樓 · 停止',
      icon: { kind: 'elevator', state: 'stopped' },
    },
  },
  {
    id: 'surveillance',
    name: '監視',
    asset: '大廳攝影機 CAM-01',
    state: '正常',
    unit: '串流連線正常',
    icon: { kind: 'camera', state: 'normal' },
    alternate: {
      state: '離線',
      unit: '串流中斷',
      icon: { kind: 'camera', state: 'offline' },
    },
  },
  {
    id: 'access',
    name: '門禁',
    asset: '一樓門禁 AC-01',
    state: '正常',
    unit: '門扇已關閉',
    icon: { kind: 'doorClosed', state: 'normal' },
    alternate: {
      state: '異常',
      unit: '門扇逾時未關閉',
      icon: { kind: 'door', state: 'fault' },
    },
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
