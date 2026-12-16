import type { Equipment } from './equipment';

/** 受信總機以警報群組放上點位總表；其餘消防設備（泵浦、水箱等）顯示在平面圖。 */
export const isFirePanel = ({
  subsystemId,
  firePanel,
}: Pick<Equipment, 'subsystemId' | 'firePanel'>) =>
  subsystemId === 'fire' && firePanel === true;

export const firePanelTypes = [
  { value: 'equipment', label: '消防設備（泵浦、水箱等）' },
  { value: 'panel', label: '受信總機' },
] as const;
