import { afterEach, expect, test } from 'vitest';
import { emptyAlarm } from '../model/point-draft';
import { type EquipmentData, type Point } from '../model/equipment';
import { applyReadings, pointOnline } from './equipment-store';

const point: Point = {
  id: 'p1',
  addressId: 'a1',
  equipmentId: 'e1',
  pointName: '狀態',
  writable: false,
  decode: { kind: 'bit' },
  offText: '',
  onText: '',
  unit: '',
  alarm: emptyAlarm,
};
const data = (modules: EquipmentData['modules']): EquipmentData => ({
  modules,
  addresses: [],
  equipment: [],
  points: [point],
});

afterEach(() => applyReadings({}, []));

test('沒有模組資料（操作員）時依讀值品質判斷', () => {
  expect(pointOnline(point, data([]))).toBe(true);
  applyReadings({}, ['p1']);
  expect(pointOnline(point, data([]))).toBe(false);
});

test('有模組資料（工程人員）但找不到點位的模組時視為離線', () => {
  const module = { id: 'm1', online: true } as EquipmentData['modules'][number];
  expect(pointOnline(point, data([module]))).toBe(false);
});

test('已停用的點位視為離線', () => {
  applyReadings({}, ['p1'], {}, ['p1']);
  expect(pointOnline(point, data([]))).toBe(false);
});
