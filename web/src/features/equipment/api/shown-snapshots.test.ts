import { afterEach, expect, it } from 'vitest';
import { resetIdentityStores } from '@/shared/api';
import { emptyAlarm } from '../model/point-draft';
import { type Point } from '../model/equipment';
import { currentEquipmentState } from './equipment-snapshot';
import { applyReadingChanges, liveReadings } from './equipment-store';
import type { ScreenSnapshot } from './screen-source';
import { showScreens } from './shown-snapshots';

afterEach(resetIdentityStores);

const point = (id: string, equipmentId: string): Point => ({
  id,
  addressId: '',
  equipmentId,
  pointName: id,
  writable: false,
  decode: { kind: 'bit' },
  offText: '',
  onText: '',
  unit: '',
  alarm: emptyAlarm,
});

/** 每頁一台設備，另外帶出另一頁設備的共用點位。 */
const snapshot = (
  pageId: string,
  readings: Record<string, number>,
  version: string,
): ScreenSnapshot => ({
  equipment: [{ id: `e-${pageId}`, name: pageId, subsystemId: 'hvac', pageId }],
  points: Object.keys(readings).map((id) => point(id, `e-${pageId}`)),
  placedEquipmentIds: [],
  placedPointIds: [],
  releasablePointIds: [],
  readings,
  offline: [],
  disabled: [],
  versions: Object.fromEntries(
    Object.keys(readings).map((id) => [id, version]),
  ),
  arming: {},
});
const show = (pageId: string, screen: ScreenSnapshot) =>
  showScreens({
    subsystemId: 'hvac',
    pages: [{ pageId, screen }],
    applyEquipment: true,
  });
const push = (pointId: string, value: number, version: string) =>
  applyReadingChanges([{ pointId, value, online: true, version }]);

it('只更新該頁點位的讀值，換回已顯示過的頁面時保留之後推送的讀值', () => {
  const first = snapshot('p1', { a: 1 }, 'v1');
  show('p1', first);
  push('a', 2, 'v2');
  show('p2', snapshot('p2', { b: 5 }, 'v1'));
  expect(liveReadings).toMatchObject({ a: 2, b: 5 });
  show('p1', first);
  expect(liveReadings.a).toBe(2);
  expect(
    currentEquipmentState()
      .equipment.map(({ id }) => id)
      .sort(),
  ).toEqual(['e-p1', 'e-p2']);
});

it('先前預抓的快照不蓋掉共用點位較新的推送；重讀的快照一律為準', () => {
  const prefetched = snapshot('p2', { shared: 1 }, 'v1');
  show('p1', snapshot('p1', { shared: 1 }, 'v1'));
  push('shared', 9, 'v3');
  show('p2', prefetched);
  expect(liveReadings.shared).toBe(9);
  show('p2', snapshot('p2', { shared: 4 }, 'v2'));
  expect(liveReadings.shared).toBe(4);
});

it('重讀後點位沒有讀值時清除舊值', () => {
  show('p1', snapshot('p1', { a: 1 }, 'v1'));
  show('p1', { ...snapshot('p1', { a: 1 }, 'v2'), readings: {}, versions: {} });
  expect(liveReadings.a).toBeUndefined();
});
