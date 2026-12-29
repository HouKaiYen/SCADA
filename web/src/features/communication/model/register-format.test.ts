import { describe, expect, it } from 'vitest';
import { engineeringValue } from './register-format';

describe('engineeringValue', () => {
  it('原始值 × 10^(−小數位) × 倍率，小數位可為負數', () => {
    expect(engineeringValue(1234, 2, 1)).toBeCloseTo(12.34);
    expect(engineeringValue(5, -2, 1)).toBe(500);
    expect(engineeringValue(100, 1, 0.5)).toBe(5);
  });

  it('小數位非整數或超出 −15–15 時不可判定', () => {
    expect(engineeringValue(1, 1.5, 1)).toBeUndefined();
    expect(engineeringValue(1, 16, 1)).toBeUndefined();
  });
});
