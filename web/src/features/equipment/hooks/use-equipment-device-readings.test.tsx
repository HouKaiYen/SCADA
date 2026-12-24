// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { applyReadings } from '../api/equipment-store';
import {
  defaultNumber,
  emptyAlarm,
  type EquipmentData,
  type Point,
} from '../model/equipment';
import { useEquipmentDevice } from './use-equipment-device';

const point = (overrides: Partial<Point>): Point => ({
  id: 'temp',
  addressId: 'a1',
  equipmentId: 'e1',
  pointName: '室溫',
  writable: false,
  decode: { ...defaultNumber, decimals: 1 },
  offText: '',
  onText: '',
  unit: '°C',
  alarm: emptyAlarm,
  ...overrides,
});

const dataOf = (points: Point[], online = true): EquipmentData =>
  ({
    modules: [{ id: 'm1', online }],
    addresses: [{ id: 'a1', moduleId: 'm1', area: 'holding', offset: 0 }],
    equipment: [{ id: 'e1', name: 'AHU-01', subsystemId: 'hvac', pageId: 'p' }],
    points,
  }) as unknown as EquipmentData;

const preview = (data: EquipmentData) =>
  renderHook(() =>
    useEquipmentDevice({
      equipment: data.equipment[0]!,
      data,
      controlSummary: () => null,
    } as never),
  ).result.current;

afterEach(() => applyReadings({}, []));

describe('預覽沒有模擬，只顯示真實讀值', () => {
  it('有讀值時顯示實際值', () => {
    applyReadings({ temp: 23.5 }, []);
    const device = preview(dataOf([point({})]));
    expect(device.points[0]?.value).toBe('23.5 °C');
    expect(device.points[0]?.level).toBe('normal');
  });

  it('尚未讀到時顯示無讀值與原因，不以 0 代替', () => {
    const device = preview(dataOf([point({})]));
    expect(device.points[0]?.value).toBe('無讀值（尚未讀到）');
    expect(device.points[0]?.level).toBe('offline');
  });

  it('模組離線時顯示無讀值（模組離線）', () => {
    applyReadings({ temp: 23.5 }, []);
    const device = preview(dataOf([point({})], false));
    expect(device.points[0]?.value).toBe('無讀值（模組離線）');
  });

  it('沒有通訊位址時顯示通訊位址未建立', () => {
    const data = dataOf([point({ addressId: 'missing' })]);
    expect(preview(data).points[0]?.value).toBe('無讀值（通訊位址未建立）');
  });
});

describe('通訊已停用', () => {
  it('點位顯示已停用，層級為 disabled 而非離線', () => {
    applyReadings({}, ['temp'], {}, ['temp']);
    const device = preview(dataOf([point({})]));
    expect(device.points[0]?.value).toBe('已停用');
    expect(device.points[0]?.level).toBe('disabled');
  });
});
