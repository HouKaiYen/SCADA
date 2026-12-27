import { describe, expect, it } from 'vitest';
import { emptyAlarm } from './point-draft';
import { type Point } from './equipment';
import { isAlarm, isArmed } from './simulation';

const detector = (armingSwitch?: boolean): Point => ({
  id: 'ir',
  addressId: 'a1',
  equipmentId: 'zone',
  pointName: '紅外線 A',
  writable: false,
  decode: { kind: 'bit' },
  offText: '正常',
  onText: '偵測',
  unit: '',
  alarm: { ...emptyAlarm, enabled: true, condition: 'on', armingSwitch },
});

describe('點位的警報開關', () => {
  it('沒有警報開關的點位一律視為開啟', () => {
    expect(isArmed(detector(), { ir: { armed: false } })).toBe(true);
  });

  it('有警報開關時預設開啟，關閉後不產生警報', () => {
    expect(isArmed(detector(true), {})).toBe(true);
    expect(isArmed(detector(true), { ir: { armed: false } })).toBe(false);
    expect(isAlarm(detector(true), 1, false)).toBe(false);
    expect(isAlarm(detector(true), 1, true)).toBe(true);
  });
});
