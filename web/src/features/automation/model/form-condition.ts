import type { FormCondition } from './rule-graph';

export type ConditionType = Exclude<FormCondition['type'], 'group'>;

export const newCondition = (type: ConditionType): FormCondition => {
  switch (type) {
    case 'point':
      return { type, pointId: '', op: 'eq', value: null };
    case 'alarm':
      return { type, source: 'group', id: '' };
    case 'time':
      return { type, days: [1, 2, 3, 4, 5], from: '18:00', to: '08:00' };
  }
};
