import { describe, expect, it } from 'vitest';
import { passwordProblem } from './password';

describe('passwordProblem', () => {
  it('接受 12 到 128 字', () => {
    expect(passwordProblem('a'.repeat(12))).toBeUndefined();
    expect(passwordProblem('a'.repeat(128))).toBeUndefined();
  });

  it('太短、太長或全為空白都不接受', () => {
    expect(passwordProblem('a'.repeat(11))).toBe('length');
    expect(passwordProblem('a'.repeat(129))).toBe('length');
    expect(passwordProblem(' '.repeat(12))).toBe('blank');
  });
});
