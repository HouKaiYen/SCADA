import { describe, expect, it } from 'vitest';
import { evaluateDraft, stepDraft } from './setpoint';

describe('evaluateDraft', () => {
  it('合法且與目前設定不同時可送出，數值依小數位取整', () => {
    expect(evaluateDraft('22.04', 24, 1)).toEqual({
      valid: true,
      value: 22,
      changed: true,
    });
  });

  it('與目前設定相同時不可送出', () => {
    expect(evaluateDraft('24.0', 24, 1)).toMatchObject({
      valid: true,
      changed: false,
    });
  });

  it('空白或非數字時無效', () => {
    expect(evaluateDraft('', 24, 1).valid).toBe(false);
    expect(evaluateDraft('abc', 24, 1).valid).toBe(false);
  });

  it('超出上下限時無效', () => {
    expect(evaluateDraft('35', 24, 1, { min: 16, max: 30 }).valid).toBe(false);
    expect(evaluateDraft('16', 24, 1, { min: 16, max: 30 }).valid).toBe(true);
  });
});

describe('stepDraft', () => {
  it('依步距加減並保留小數位，無效草稿以目前設定為基準', () => {
    expect(stepDraft('22.0', 24, 0.5, 1, 1)).toBe('22.5');
    expect(stepDraft('abc', 24, 0.5, 1, -1)).toBe('23.5');
  });
});
