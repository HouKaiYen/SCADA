import { describe, expect, it } from 'vitest';
import type { Address } from '@/features/communication';
import { demoAddressReadings } from './demo-address-readings';
import { defaultNumber, type EquipmentData, type Point } from './equipment';

const reg = (offset: number, id = `r${offset}`): Address => ({
  id,
  moduleId: 'm',
  area: 'holdingRegister',
  offset,
  note: '',
});

describe('示範讀值', () => {
  const point = (values: Partial<Point>): Point =>
    ({
      id: 'p',
      addressId: 'r0',
      equipmentId: 'e',
      pointName: 'p',
      writable: false,
      decode: { kind: 'bit' },
      offText: '',
      onText: '',
      unit: '',
      alarm: {
        enabled: false,
        condition: 'on',
        threshold: '',
        text: '',
        level: '一般',
      },
      ...values,
    }) as Point;
  const data = (points: Point[], online = true): EquipmentData => ({
    modules: [{ id: 'm', connectionId: 'c', name: 'M', unitId: 1, online }],
    addresses: [reg(0), reg(1), reg(2)],
    equipment: [],
    points,
  });

  it('數值點位依解碼方式寫入各暫存器', () => {
    const readings = demoAddressReadings(
      data([
        point({
          decode: { ...defaultNumber, format: 'float32' },
        }),
      ]),
      { r0: 12.5 },
    );
    expect(readings.r0).toEqual({ value: 0x4148 });
    expect(readings.r1).toEqual({ value: 0 });
  });

  it('同一暫存器的多個位元合併', () => {
    const readings = demoAddressReadings(
      data([
        point({ id: 'a', decode: { kind: 'registerBit', bit: 0 } }),
        point({ id: 'b', decode: { kind: 'registerBit', bit: 3 } }),
      ]),
      { a: 1, b: 1 },
    );
    expect(readings.r0).toEqual({ value: 0b1001 });
  });

  it('模組離線時所有位址為讀取失敗', () => {
    const readings = demoAddressReadings(data([], false), {});
    expect(readings.r2).toEqual({ fault: { kind: 'offline' } });
  });

  it('套用指定的讀取失敗', () => {
    const readings = demoAddressReadings(
      data([]),
      {},
      {
        r2: { kind: 'exception', code: 2 },
      },
    );
    expect(readings.r2).toEqual({ fault: { kind: 'exception', code: 2 } });
  });
});
