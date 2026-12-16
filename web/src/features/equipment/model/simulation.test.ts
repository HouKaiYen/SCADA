import { describe, expect, it } from 'vitest';
import { defaultNumber, emptyAlarm, type IoPoint } from './equipment';
import {
  displayValue,
  hasOnOff,
  isAlarm,
  isOnValue,
  simValue,
} from './simulation';

const point = (overrides: Partial<IoPoint>): IoPoint => ({
  id: 'p',
  addressId: 'a',
  equipmentId: 'e',
  pointName: '測試',
  writable: false,
  decode: { kind: 'bit' },
  offText: '正常',
  onText: '故障',
  unit: '',
  alarm: emptyAlarm,
  ...overrides,
});

describe('simValue', () => {
  it('未設定時數位與數值為 0，代碼取第一項', () => {
    expect(simValue(point({}), {})).toBe(0);
    expect(
      simValue(
        point({
          decode: {
            kind: 'codeMap',
            codes: [
              { code: '5', text: '待機' },
              { code: '6', text: '運轉' },
            ],
          },
        }),
        {},
      ),
    ).toBe('5');
    expect(simValue(point({}), { p: { value: 1 } })).toBe(1);
  });

  it('訊號反向的數位點位，實際讀值先 0、1 互換；模擬值已是邏輯值', () => {
    const inverted = point({ decode: { kind: 'bit', invert: true } });
    expect(simValue(inverted, {}, { p: 1 })).toBe(0);
    expect(simValue(inverted, {}, { p: 0 })).toBe(1);
    expect(simValue(inverted, {})).toBe(1);
    expect(simValue(inverted, { p: { value: 1 } }, { p: 1 })).toBe(1);
  });

  it('沒有模擬值時使用實際讀值，模擬值優先', () => {
    expect(simValue(point({}), {}, { p: 1 })).toBe(1);
    expect(simValue(point({}), { p: { value: 0 } }, { p: 1 })).toBe(0);
    expect(simValue(point({}), { p: { offline: true } }, { p: 1 })).toBe(1);
  });
});

describe('isAlarm', () => {
  const enabled = { ...emptyAlarm, enabled: true };

  it('數位依值為 1 或 0 判斷', () => {
    const fault = point({ alarm: { ...enabled, condition: 'on' } });
    expect(isAlarm(fault, 1)).toBe(true);
    expect(isAlarm(fault, 0)).toBe(false);
    expect(isAlarm(point({ alarm: { ...enabled, condition: 'off' } }), 0)).toBe(
      true,
    );
  });

  it('數值依門檻判斷，門檻空白時不觸發', () => {
    const level = point({
      decode: defaultNumber,
      alarm: { ...enabled, condition: 'low', threshold: '20' },
    });
    expect(isAlarm(level, 15)).toBe(true);
    expect(isAlarm(level, 20)).toBe(false);
    expect(
      isAlarm(
        point({
          decode: defaultNumber,
          alarm: { ...enabled, condition: 'high' },
        }),
        999,
      ),
    ).toBe(false);
  });

  it('代碼設定了警報等級時觸發，未啟用警報時一律不觸發', () => {
    const decode: IoPoint['decode'] = {
      kind: 'codeMap',
      codes: [
        { code: '0', text: '正常監視' },
        { code: '2', text: '停用', level: '重大' },
      ],
    };
    expect(
      isAlarm(point({ decode, alarm: { ...enabled, condition: 'code' } }), '2'),
    ).toBe(true);
    expect(
      isAlarm(point({ decode, alarm: { ...enabled, condition: 'code' } }), '0'),
    ).toBe(false);
    expect(isAlarm(point({}), 1)).toBe(false);
  });
});

describe('displayValue', () => {
  it('數位顯示狀態文字，數值依小數位加單位', () => {
    expect(displayValue(point({}), 1)).toBe('故障');
    expect(
      displayValue(
        point({ decode: { ...defaultNumber, decimals: 1 }, unit: '%' }),
        15,
      ),
    ).toBe('15.0 %');
  });
});

describe('兩種狀態的點位', () => {
  const codes = (...values: string[]) =>
    point({
      decode: {
        kind: 'codeMap',
        codes: values.map((code) => ({ code, text: code })),
      },
    });

  it('兩個代碼的點位以第二個代碼為開', () => {
    expect(hasOnOff(codes('0', '255'))).toBe(true);
    expect(isOnValue(codes('0', '255'), '255')).toBe(true);
    expect(isOnValue(codes('0', '255'), '0')).toBe(false);
  });

  it('三個以上代碼不能作為開關狀態', () => {
    expect(hasOnOff(codes('0', '1', '2'))).toBe(false);
    expect(isOnValue(codes('0', '1', '2'), '1')).toBe(false);
  });
});
