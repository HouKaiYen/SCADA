import { describe, expect, it } from 'vitest';
import {
  currentCommand,
  quicklyOverridden,
  resolveCommands,
  type ControlCommand,
} from './conflict';

const at = (time: string) => new Date(`2026-12-15T${time}`).getTime();

const manualOn: ControlCommand = {
  id: 'm',
  at: at('09:00:00'),
  order: 1,
  source: 'manual',
  actor: '王小明',
  value: 1,
};
const ruleOff: ControlCommand = {
  id: 'r',
  at: at('09:05:00'),
  order: 2,
  source: 'rule',
  actor: '火警停空調',
  value: 0,
};

describe('控制衝突以最後一次為準', () => {
  it('手動後連動送出，連動為目前值，手動標示被連動覆蓋', () => {
    const resolved = resolveCommands([ruleOff, manualOn]);
    expect(resolved.map(({ id }) => id)).toEqual(['m', 'r']);
    expect(resolved[0].overriddenBy?.id).toBe('r');
    expect(resolved[1].overriddenBy).toBeUndefined();
    expect(currentCommand([ruleOff, manualOn])?.value).toBe(0);
  });

  it('同一時間受理時依受理先後，後者為準', () => {
    const schedule: ControlCommand = {
      ...manualOn,
      id: 's',
      source: 'schedule',
      actor: '公共區照明',
      at: at('18:00:00'),
      order: 5,
    };
    const rule: ControlCommand = { ...ruleOff, at: at('18:00:00'), order: 6 };
    expect(currentCommand([rule, schedule])?.id).toBe('r');
  });

  it('手動在短時間內被自動控制改成不同值時提醒', () => {
    const quick = { ...ruleOff, at: at('09:00:20') };
    const [manual] = resolveCommands([manualOn, quick]);
    expect(quicklyOverridden(manual, 60)).toBe(true);
    const [late] = resolveCommands([manualOn, ruleOff]);
    expect(quicklyOverridden(late, 60)).toBe(false);
  });
});
