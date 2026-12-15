import type { LegendItem } from '@/features/graphics/GraphicBoard';

export const cameraLegend: readonly LegendItem[] = [
  { kind: 'camera', state: 'normal', label: '攝影機，藍色扇形為朝向與視角' },
  { kind: 'camera', state: 'offline', label: '灰色虛線：影像中斷或未設定來源' },
];
