// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { applyReadings } from '../api/equipment-store';
import { defaultNumber, emptyAlarm } from '../model/point-draft';
import { type EquipmentData, type Point } from '../model/equipment';
import { previewPermission } from '../model/control-permission';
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
      permission: previewPermission,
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

describe('多位元組合的未定義組合', () => {
  // 只定義兩個代碼的組合點位平常套用成對的開關外觀
  const floor = point({
    id: 'floor',
    decode: {
      kind: 'bitCombo',
      otherAddressIds: ['a2', 'a3', 'a4'],
      states: [
        { code: '1000', text: 'B1' },
        { code: '0100', text: '1F', level: '一般' },
      ],
    },
    unit: '',
    alarm: { ...emptyAlarm, enabled: true, condition: 'code' },
  });

  it('顯示組合位元並標示不可判定，不套用開關外觀也不視為離線或警報', () => {
    applyReadings({ floor: '0110' }, []);
    const shown = preview(dataOf([floor])).points[0];
    expect(shown?.value).toBe('0110 不可判定');
    expect(shown?.level).toBe('normal');
    expect(shown?.state).toBeUndefined();
  });
});

it.each([
  ['bit', 'DI'],
  ['registerBit', 'DI'],
  ['uint16', 'AI'],
])('操作員沒有通訊位址時依解碼方式標示訊號型別（%s 為 %s）', (kind, signal) => {
  const data = dataOf([
    point({ addressId: '', decode: { kind } as unknown as Point['decode'] }),
  ]);
  const device = preview({ ...data, addresses: [] });
  expect(device.points[0]!.signal).toBe(signal);
});
