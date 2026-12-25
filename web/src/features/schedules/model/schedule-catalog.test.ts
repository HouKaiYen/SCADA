import { describe, expect, it } from 'vitest';
import { targetValid, valueText } from '@/features/control-targets';
import {
  emptyAlarm,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import { scheduleCatalog } from './schedule-catalog';

const point = (id: string, patch: Partial<Point>): Point => ({
  id,
  addressId: '',
  equipmentId: 'e1',
  pointName: id,
  writable: true,
  decode: { kind: 'bit' },
  offText: '關',
  onText: '開',
  unit: '',
  alarm: emptyAlarm,
  ...patch,
});
const data: EquipmentData = {
  modules: [],
  addresses: [],
  equipment: [
    { id: 'e1', name: '燈控', subsystemId: 'lighting', pageId: 'p1' },
  ],
  points: [point('switch', {}), point('button', { pulse: true })],
};
const view = (pointId: string, arming: boolean, valid: boolean) => ({
  pointId,
  arming,
  valid,
  name: '3F 保全區－紅外線 A',
  subsystemId: 'safety',
  pageId: 'p2',
});

describe('排程的控制對象目錄', () => {
  it('按鈕式點位的動作只有送出', () => {
    const catalog = scheduleCatalog(data);
    expect(catalog.point('button')).toMatchObject({
      pulse: true,
      states: [{ value: 1, text: '送出' }],
    });
    expect(valueText(catalog, 'button', 1)).toBe('送出');
    expect(valueText(catalog, 'switch', 1)).toBe('開');
  });

  it('畫面沒有的點位用伺服器清單的名稱、位置與是否有效', () => {
    const catalog = scheduleCatalog(data, [
      view('pir', true, true),
      view('gone', false, false),
      view('switch', false, false),
    ]);
    expect(catalog.point('pir')).toMatchObject({
      label: '3F 保全區－紅外線 A',
      subsystemId: 'safety',
      pageId: 'p2',
    });
    expect(targetValid(catalog, 'pir', true)).toBe(true);
    expect(targetValid(catalog, 'pir', false)).toBe(false);
    expect(targetValid(catalog, 'gone', false)).toBe(false);
    // 畫面已有的點位以目前設定為準
    expect(targetValid(catalog, 'switch', false)).toBe(true);
  });
});
