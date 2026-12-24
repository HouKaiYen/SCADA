import { describe, expect, it } from 'vitest';
import {
  defaultNumber,
  emptyAlarm,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import { linkagePoints, linkedCommand } from './hvac-linkage';

describe('溫濕度連動', () => {
  const temperature = (value: number) => ({ value, lower: 24, upper: 27 });
  const humidity = (value: number) => ({ value, lower: 55, upper: 65 });

  it('任一讀值達上限時啟動', () => {
    expect(linkedCommand([temperature(27), humidity(50)], false)).toBe(true);
  });
  it('所有讀值降到下限才停止', () => {
    expect(linkedCommand([temperature(24), humidity(60)], true)).toBe(true);
    expect(linkedCommand([temperature(24), humidity(55)], true)).toBe(false);
  });
  it('介於上下限或沒有讀值時維持原狀', () => {
    expect(linkedCommand([temperature(25)], false)).toBe(false);
    expect(linkedCommand([], true)).toBe(true);
  });

  it('讀值取自常駐設備，開關取自本頁所有設備', () => {
    const point = (
      id: string,
      equipmentId: string,
      values: Partial<Point>,
    ): Point => ({
      id,
      equipmentId,
      addressId: id,
      pointName: id,
      writable: false,
      decode: defaultNumber,
      offText: '',
      onText: '',
      unit: '',
      alarm: emptyAlarm,
      ...values,
    });
    const equipment = [
      { id: 'th', name: '', subsystemId: 'hvac', pageId: 'a', pinned: true },
      { id: 'ac', name: '', subsystemId: 'hvac', pageId: 'a' },
    ];
    const data: EquipmentData = {
      modules: [],
      addresses: [],
      equipment,
      points: [
        point('溫度', 'th', { unit: '℃' }),
        point('濕度', 'th', { unit: '%RH' }),
        point('電流', 'th', { unit: 'A' }),
        point('出水溫度', 'ac', { unit: '℃' }),
        point('啟停', 'ac', { writable: true, decode: { kind: 'bit' } }),
        point('別頁啟停', 'x', { writable: true, decode: { kind: 'bit' } }),
      ],
    };
    const { sources, targets } = linkagePoints(data, equipment, () => true);
    expect(sources.map(({ id }) => id)).toEqual(['溫度', '濕度']);
    expect(targets.map(({ id }) => id)).toEqual(['啟停']);
    // 沒有控制權限的點位不能當連動對象
    expect(linkagePoints(data, equipment, () => false).targets).toEqual([]);
  });
});
