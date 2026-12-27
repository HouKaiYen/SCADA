import { describe, expect, it } from 'vitest';
import {
  canWrite,
  isBitArea,
  isRegister,
  type Area,
  type Address,
} from '@/features/communication';
import { bacnetDecode } from './bacnet-decode';
import { emptyAlarm, newPoint, replaceAddress } from './point-draft';
import { isNumeric, pointProblem } from './point-decoding';
import { type EquipmentData, type Point } from './equipment';
import { displayValue } from './simulation';

const object = <T extends Area>(
  area: T,
  offset: number,
): Address & { area: T } => ({
  id: `${area}-${offset}`,
  moduleId: 'ch-01',
  area,
  offset,
  note: '',
});
const dataOf = (addresses: Address[], points: Point[] = []): EquipmentData => ({
  modules: [],
  addresses,
  equipment: [{ id: 'e', name: '冰水主機', subsystemId: 'hvac', pageId: '1F' }],
  points,
});

describe('物件分配為點位', () => {
  it('輸入物件唯讀，輸出與值物件可寫入', () => {
    const areas: Area[] = ['binaryInput', 'analogInput', 'multiStateInput'];
    expect(areas.some(canWrite)).toBe(false);
    const writable: Area[] = [
      'binaryOutput',
      'binaryValue',
      'analogOutput',
      'analogValue',
      'multiStateOutput',
      'multiStateValue',
    ];
    expect(writable.every(canWrite)).toBe(true);
  });

  it('依物件類型決定解碼', () => {
    expect(isBitArea('binaryValue')).toBe(true);
    expect(isRegister('analogInput')).toBe(false);
    expect(isRegister('holdingRegister')).toBe(true);
    expect(bacnetDecode('binaryInput')).toEqual({ kind: 'bit' });
    expect(bacnetDecode('analogInput')).toEqual({
      kind: 'analog',
      decimals: 1,
    });
    expect(bacnetDecode('multiStateValue')).toEqual({
      kind: 'codeMap',
      codes: [{ code: '1', text: '' }],
    });
  });

  it('類比物件以工程值顯示並可設高低警報', () => {
    const decode = bacnetDecode('analogInput');
    const point = {
      ...newPoint(object('analogInput', 1), 'e', decode),
      unit: '℃',
    };
    expect(isNumeric(decode)).toBe(true);
    expect(point.alarm.condition).toBe('high');
    expect(displayValue(point, 7.23)).toBe('7.2 ℃');
  });

  it('多狀態代碼須自 1 起', () => {
    const address = object('multiStateValue', 1);
    const point = newPoint(address, 'e', bacnetDecode(address.area));
    expect(pointProblem(point, dataOf([address], [point]))).toBeUndefined();
    const zero: Point = {
      ...point,
      decode: { kind: 'codeMap', codes: [{ code: '0', text: '停止' }] },
    };
    expect(pointProblem(zero, dataOf([address], [zero]))).toContain('自 1 起');
  });

  it('一個物件只能被一個點位使用', () => {
    const address = object('analogInput', 1);
    const first = newPoint(address, 'e', bacnetDecode(address.area));
    const second = newPoint(address, 'e', bacnetDecode(address.area));
    expect(pointProblem(second, dataOf([address], [first, second]))).toContain(
      '使用相同位址',
    );
  });
});

describe('更換位址', () => {
  const register = object('holdingRegister', 0);
  const setpoint: Point = {
    ...newPoint(register, 'e', {
      kind: 'number',
      format: 'uint16',
      lowWordFirst: false,
      swapBytes: false,
      decimals: 0,
      multiplier: 1,
    }),
    pointName: '電流',
    unit: 'A',
    writable: true,
    feedbackPointId: 'f',
    alarm: { ...emptyAlarm, enabled: true, condition: 'low', threshold: '30' },
  };

  it('數值換成類比輸入：保留名稱、單位與門檻，改為唯讀', () => {
    const address = object('analogInput', 1);
    expect(
      replaceAddress(setpoint, address, bacnetDecode(address.area)),
    ).toEqual({
      ...setpoint,
      addressId: address.id,
      decode: { kind: 'analog', decimals: 1 },
      writable: false,
      feedbackPointId: undefined,
    });
  });

  it('數值換成二進位物件：警報條件與狀態文字改為數位', () => {
    const address = object('binaryValue', 1);
    const next = replaceAddress(setpoint, address, bacnetDecode(address.area));
    expect(next).toMatchObject({
      writable: true,
      offText: '關',
      onText: '開',
      alarm: { enabled: true, condition: 'on', threshold: '' },
    });
  });

  it('同一種解碼時保留原設定', () => {
    const point = newPoint(object('coil', 0), 'e', {
      kind: 'bit',
      invert: true,
    });
    const address = object('binaryInput', 1);
    expect(
      replaceAddress(point, address, bacnetDecode(address.area)).decode,
    ).toEqual({ kind: 'bit', invert: true });
  });
});
