import { describe, expect, it } from 'vitest';
import { defaultReactions } from '../api/alarm-store';
import { jumpHref, shouldJump } from './auto-jump';

const alarm = {
  level: '重大',
  href: '/monitoring/subsystems/fire?page=3F',
} as const;

describe('是否自動跳頁', () => {
  it('開關開啟、在監控總覽、等級勾選自動切換時才跳', () => {
    expect(
      shouldJump(alarm, { enabled: true, onOverview: true }, defaultReactions),
    ).toBe(true);
  });

  it('開關關閉時不管在哪都不跳', () => {
    expect(
      shouldJump(alarm, { enabled: false, onOverview: true }, defaultReactions),
    ).toBe(false);
  });

  it('不在監控總覽時不跳', () => {
    expect(
      shouldJump(alarm, { enabled: true, onOverview: false }, defaultReactions),
    ).toBe(false);
  });

  it('等級未勾選自動切換時不跳', () => {
    expect(
      shouldJump(
        { ...alarm, level: '一般' },
        { enabled: true, onOverview: true },
        defaultReactions,
      ),
    ).toBe(false);
  });

  it('沒有目標（例如群組未放上總表）時不跳', () => {
    expect(
      shouldJump(
        { level: '重大' },
        { enabled: true, onOverview: true },
        defaultReactions,
      ),
    ).toBe(false);
  });
});

it('跳頁的網址標示來自警報，目標頁可提供返回監控總覽', () => {
  expect(jumpHref('/monitoring/subsystems/fire?page=3F')).toBe(
    '/monitoring/subsystems/fire?page=3F&from=alarm',
  );
  expect(jumpHref('/monitoring/alarm-location?point=p1')).toBe(
    '/monitoring/alarm-location?point=p1&from=alarm',
  );
});
