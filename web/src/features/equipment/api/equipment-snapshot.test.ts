import { beforeEach, expect, it } from 'vitest';
import { emptyAlarm } from '../model/point-draft';
import { type Equipment, type Point } from '../model/equipment';
import {
  applyEquipmentState,
  applyMonitoredPages,
  currentEquipmentState,
} from './equipment-snapshot';

const pump: Equipment = {
  id: 'pump',
  name: '泵',
  subsystemId: 'fire',
  pageId: 'f3',
};
const point = (id: string): Point => ({
  id,
  addressId: '',
  equipmentId: 'pump',
  pointName: id,
  writable: false,
  decode: { kind: 'bit' },
  offText: '',
  onText: '',
  unit: '',
  alarm: emptyAlarm,
});
const page = (
  pageId: string,
  extra: Partial<Parameters<typeof applyMonitoredPages>[2][number]> = {},
) => ({
  pageId,
  equipment: [],
  points: [],
  placedEquipmentIds: [],
  placedPointIds: [],
  ...extra,
});
const water = { subsystemId: 'water', pageId: 'w3' };

beforeEach(() =>
  applyEquipmentState({ equipment: [], points: [], revisions: {} }),
);

it('另外放置的對象在該頁標上出現頁面，同一台設備只留一份', () => {
  applyMonitoredPages(
    'water',
    ['w3', 'board'],
    [
      page('w3', {
        equipment: [pump],
        points: [point('fault')],
        placedPointIds: ['fault'],
      }),
      page('board', { equipment: [pump], points: [point('run')] }),
    ],
  );
  const { equipment, points } = currentEquipmentState();
  expect(equipment.map(({ id }) => id)).toEqual(['pump']);
  expect(equipment[0].placements).toBeUndefined();
  expect(points.map(({ id, placements }) => [id, placements])).toEqual([
    ['fault', [water]],
    ['run', undefined],
  ]);
});

it('重新讀取後，已取消放置的對象不再出現在該頁', () => {
  applyMonitoredPages(
    'water',
    ['w3'],
    [
      page('w3', {
        equipment: [pump],
        points: [point('run')],
        placedEquipmentIds: ['pump'],
      }),
    ],
  );
  expect(currentEquipmentState().equipment[0].placements).toEqual([water]);
  applyMonitoredPages('water', ['w3'], [page('w3')]);
  expect(currentEquipmentState().equipment[0]?.placements).toBeUndefined();
});

it('重新讀取後，所在頁面已沒有的設備與點位移除', () => {
  applyMonitoredPages(
    'fire',
    ['f3'],
    [page('f3', { equipment: [pump], points: [point('run'), point('fault')] })],
  );
  applyMonitoredPages(
    'fire',
    ['f3'],
    [page('f3', { equipment: [pump], points: [point('run')] })],
  );
  expect(currentEquipmentState().points.map(({ id }) => id)).toEqual(['run']);
});

it('一次載入多頁時，單獨放置點位的頁面不蓋掉完整設備的卡片排列', () => {
  const whole: Equipment = { ...pump, cardRows: [['run', 'fault']] };
  applyMonitoredPages(
    'fire',
    ['f3', 'f4'],
    [
      page('f3', {
        equipment: [whole],
        points: [point('run'), point('fault')],
      }),
      page('f4', {
        equipment: [{ ...pump, cardRows: [['fault']] }],
        points: [point('fault')],
        placedPointIds: ['fault'],
      }),
    ],
  );
  const { equipment, points } = currentEquipmentState();
  expect(equipment.map(({ cardRows }) => cardRows)).toEqual([whole.cardRows]);
  expect(points).toHaveLength(2);
});
