import { describe, expect, it } from 'vitest';
import { mergeOlder, olderWindow, type LoadedHistory } from './older-history';

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const now = Date.parse('2026-12-29T12:00:00Z');
/** 近 15 分鐘、每 10 秒一點 */
const main: LoadedHistory = { first: now - 15 * minute, step: 10 };
const view = (from: number, to: number) => ({ min: now + from, max: now + to });

describe('更早資料的讀取範圍', () => {
  it('檢視範圍在已讀取的資料內時不補讀', () => {
    expect(olderWindow(view(-15 * minute, 0), main, now)).toBeUndefined();
    // 長條的左右各多留半個間隔
    expect(
      olderWindow(view(-15 * minute - 5000, 5000), main, now),
    ).toBeUndefined();
  });

  it('往回平移時維持間隔，前後各多讀一段並與目前的資料重疊', () => {
    const near = olderWindow(view(-20 * minute, -5 * minute), main, now)!;
    expect(near).toMatchObject({ step: 10, live: false });
    expect(near.from).toBe(now - 35 * minute);
    expect(near.to).toBeGreaterThan(main.first);
    const far = olderWindow(view(-day - 15 * minute, -day), main, now)!;
    expect(far).toEqual({
      from: now - day - 30 * minute,
      to: now - day + 15 * minute,
      step: 10,
      live: false,
    });
  });

  it('範圍太寬時改用較長的間隔，讀到目前時間並取代原資料', () => {
    const wide = olderWindow(view(-7 * day, 0), main, now)!;
    expect(wide).toMatchObject({ step: 900, live: true, to: now });
    expect((wide.to - wide.from) / 1000 / wide.step).toBeLessThanOrEqual(1800);
  });

  it('間隔較長但離現在很遠時不讀到現在，其餘時段保留目前的資料', () => {
    const past = olderWindow(view(-58 * day, -53 * day), main, now)!;
    expect(past).toMatchObject({ step: 900, live: false, to: now - 48 * day });
    // 再往右移到現在附近時改讀新的時段
    expect(olderWindow(view(-7 * day, 0), main, now, past)).toMatchObject({
      live: true,
    });
  });

  it('單次最多讀 400 天', () => {
    const wide = olderWindow(view(-900 * day, 0), main, now)!;
    expect(wide.step).toBe(86_400);
    expect(wide.to - wide.from).toBeLessThanOrEqual(400 * day);
  });

  it('已讀取的範圍仍涵蓋檢視範圍時沿用，不重複讀取', () => {
    const first = olderWindow(view(-20 * minute, -5 * minute), main, now)!;
    expect(
      olderWindow(view(-25 * minute, -10 * minute), main, now, first),
    ).toBe(first);
    expect(
      olderWindow(view(-50 * minute, -35 * minute), main, now, first),
    ).not.toBe(first);
  });
});

it('合併時重疊的部分以目前的資料為準；讀到現在的較長間隔完全取代', () => {
  const at = (time: number, value: number) => ({ time, value });
  const older = [at(1, 1), at(2, 2), at(3, 3)];
  const current = [at(3, 30), at(4, 40)];
  const window = { from: 0, to: 4, step: 10 };
  expect(mergeOlder(older, current, { ...window, live: false })).toEqual([
    at(1, 1),
    at(2, 2),
    at(3, 30),
    at(4, 40),
  ]);
  expect(mergeOlder(older, current, { ...window, live: true })).toEqual(older);
});
