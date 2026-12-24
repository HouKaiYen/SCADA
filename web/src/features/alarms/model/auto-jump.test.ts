import { describe, expect, it } from 'vitest';
import { defaultReactions } from '../api/alarm-store';
import { jumpHref, latestToJump, shouldJump } from './auto-jump';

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

describe('打開開關時跳到最新一則未確認的警報', () => {
  const entry = (
    id: string,
    raisedAt: string,
    level: '重大' | '一般',
    acknowledged = false,
  ) => ({
    id,
    raisedAt,
    level,
    href: `/page/${id}`,
    acknowledgedAt: acknowledged ? raisedAt : undefined,
  });

  it('取等級可自動切換、尚未確認的警報中等級最高、同等級時間最新的一則', () => {
    expect(
      latestToJump(
        [
          entry('a', '2026-12-11T09:00:00Z', '重大'),
          entry('b', '2026-12-11T09:05:00Z', '重大'),
          entry('c', '2026-12-11T09:10:00Z', '重大', true),
          entry('d', '2026-12-11T09:20:00Z', '一般'),
        ],
        { ...defaultReactions, 一般: { ...defaultReactions.一般, jump: true } },
      )?.id,
    ).toBe('b');
  });

  it('較早的重大與較新的一般都可跳時跳重大', () => {
    const reactions = {
      ...defaultReactions,
      一般: { ...defaultReactions.一般, jump: true },
    };
    expect(
      latestToJump(
        [
          entry('major', '2026-12-11T09:00:00Z', '重大'),
          entry('minor', '2026-12-11T09:30:00Z', '一般'),
        ],
        reactions,
      )?.id,
    ).toBe('major');
  });

  it('重大已確認時，改取可跳的一般中最新的一則', () => {
    const reactions = {
      ...defaultReactions,
      一般: { ...defaultReactions.一般, jump: true },
    };
    expect(
      latestToJump(
        [
          entry('major', '2026-12-11T09:00:00Z', '重大', true),
          entry('old', '2026-12-11T09:10:00Z', '一般'),
          entry('new', '2026-12-11T09:30:00Z', '一般'),
        ],
        reactions,
      )?.id,
    ).toBe('new');
  });

  it('都確認過或等級都不能自動切換時不跳', () => {
    expect(
      latestToJump(
        [
          entry('a', '2026-12-11T09:00:00Z', '重大', true),
          entry('d', '2026-12-11T09:20:00Z', '一般'),
        ],
        defaultReactions,
      ),
    ).toBeUndefined();
  });
});
