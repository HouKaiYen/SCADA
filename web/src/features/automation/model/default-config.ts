import type { NodeConfig, NodeKind } from './rule-graph';

export function defaultConfig(kind: NodeKind): NodeConfig {
  switch (kind) {
    case 'point':
      return { kind, pointId: '' };
    case 'alarm':
      return { kind, source: 'group', id: '' };
    case 'time':
      return { kind, days: [1, 2, 3, 4, 5], from: '18:00', to: '08:00' };
    case 'compare':
      return { kind, op: 'gt', value: null };
    case 'sustain':
    case 'offDelay':
      return { kind, seconds: 10 };
    case 'notify':
      return { kind, level: '一般', text: '' };
    case 'action':
      return { kind, pointId: '', arming: false, onTrue: null, onFalse: null };
    default:
      return { kind };
  }
}
