/** 能源管理以卡片顯示電表與水表，沒有平面圖頁面；設備不指定頁面，① 也不配置頁面。 */
export const hasPages = (subsystemId: string) => subsystemId !== 'energy';

export const subsystems = [
  {
    id: 'hvac',
    name: '空調',
  },
  {
    id: 'power',
    name: '電力',
  },
  {
    id: 'energy',
    name: '能源管理',
  },
  {
    id: 'lighting',
    name: '照明',
  },
  {
    id: 'intercom',
    name: '對講機',
  },
  {
    id: 'ventilation',
    name: '送排風',
  },
  {
    id: 'water',
    name: '給排水',
  },
  {
    id: 'safety',
    name: '安全',
  },
  {
    id: 'fire',
    name: '消防',
  },
  {
    id: 'parking',
    name: '停管',
  },
  {
    id: 'elevator',
    name: '電梯',
  },
  {
    id: 'surveillance',
    name: '監視',
  },
  {
    id: 'access',
    name: '門禁',
  },
] as const;

export type Subsystem = (typeof subsystems)[number];
