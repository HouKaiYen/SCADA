import { describe, expect, it } from 'vitest';
import { feedbackStatus } from './command-feedback';

describe('feedbackStatus', () => {
  it('沒有回授點位時只回報目前指令', () => {
    expect(
      feedbackStatus({
        hasFeedback: false,
        command: true,
        feedback: false,
        waiting: true,
      }),
    ).toBe('no-feedback');
  });

  it('送出後在逾時前為等待回授', () => {
    expect(
      feedbackStatus({
        hasFeedback: true,
        command: true,
        feedback: false,
        waiting: true,
      }),
    ).toBe('waiting');
  });

  it('逾時後回授與指令一致', () => {
    expect(
      feedbackStatus({
        hasFeedback: true,
        command: false,
        feedback: false,
        waiting: false,
      }),
    ).toBe('match');
  });

  it('逾時後回授與指令不一致', () => {
    expect(
      feedbackStatus({
        hasFeedback: true,
        command: true,
        feedback: false,
        waiting: false,
      }),
    ).toBe('mismatch');
  });
});
