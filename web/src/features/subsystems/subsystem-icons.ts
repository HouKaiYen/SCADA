import type { IconKind } from '../../shared/floor-plan/types';

/** 子系統在清單與選單中的圖示。 */
const subsystemIcons: Readonly<Record<string, IconKind>> = {
  hvac: 'acSwitch',
  power: 'power',
  energy: 'meter',
  lighting: 'light',
  intercom: 'intercom',
  ventilation: 'fan',
  water: 'water',
  safety: 'carbonMonoxide',
  fire: 'alarmHorn',
  parking: 'shutter',
  elevator: 'elevator',
  surveillance: 'camera',
  access: 'doorClosed',
};

export const subsystemIcon = (id: string): IconKind =>
  subsystemIcons[id] ?? 'normal';
