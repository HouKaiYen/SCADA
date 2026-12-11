import { describe, expect, it } from 'vitest';
import {
  blockingStep,
  defaultStep,
  isSiteReady,
  parseStepKey,
  setupSteps,
  stepStatuses,
} from './setup-steps';

describe('setupSteps', () => {
  it('依序為八個步驟', () => {
    expect(setupSteps.map((step) => `${step.number}${step.title}`)).toEqual([
      '1子系統及頁面',
      '2通訊連線',
      '3設備與點位',
      '4警報',
      '5圖控',
      '6排程與連動',
      '7帳號與權限',
      '8備份與還原',
    ]);
  });
});

describe('isSiteReady', () => {
  it('至少一個頁面且至少一個啟用子系統才算完成', () => {
    expect(isSiteReady({ floorCount: 1, enabledCount: 1 })).toBe(true);
    expect(isSiteReady({ floorCount: 0, enabledCount: 1 })).toBe(false);
    expect(isSiteReady({ floorCount: 3, enabledCount: 0 })).toBe(false);
  });
});

describe('stepStatuses', () => {
  it('第一步依案場狀態判斷，未實作步驟為建置中，已有內容但無完成條件的步驟為未判斷', () => {
    const statuses = stepStatuses({ siteReady: false });
    expect(statuses.floors).toBe('todo');
    expect(statuses.communication).toBe('none');
    expect(statuses.points).toBe('none');
    expect(statuses.alarms).toBe('none');
    expect(statuses.accounts).toBe('pending');
    expect(statuses.graphics).toBe('none');
    expect(statuses.schedules).toBe('none');
    expect(stepStatuses({ siteReady: true }).floors).toBe('done');
  });
});

describe('defaultStep', () => {
  it('有未完成步驟時從第一個未完成開始', () => {
    expect(defaultStep(stepStatuses({ siteReady: false }))).toBe('floors');
  });

  it('沒有未完成步驟時，前往第一個尚未完成的步驟', () => {
    expect(defaultStep(stepStatuses({ siteReady: true }))).toBe(
      'communication',
    );
  });
});

describe('blockingStep', () => {
  const pending = stepStatuses({ siteReady: false });

  it('回傳在它之前第一個未完成的步驟', () => {
    expect(blockingStep('points', pending)?.key).toBe('floors');
  });

  it('步驟本身或之前沒有未完成時不提示', () => {
    expect(blockingStep('floors', pending)).toBeUndefined();
    expect(
      blockingStep('points', stepStatuses({ siteReady: true })),
    ).toBeUndefined();
  });
});

describe('parseStepKey', () => {
  it('合法 key 原樣回傳，未知或空白回到第一步', () => {
    expect(parseStepKey('graphics')).toBe('graphics');
    expect(parseStepKey('unknown')).toBe('floors');
    expect(parseStepKey(null)).toBeUndefined();
  });
});
