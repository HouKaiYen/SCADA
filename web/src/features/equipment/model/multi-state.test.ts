import { describe, expect, it } from 'vitest';
import { stateAlarmTexts } from './alarm-defaults';
import { codeControl, isPulse } from './code-control';
import { alarmLevelOf } from './point-alarm';
import {
  decodeSummary,
  nextFreeBit,
  pointProblem,
  rangeLabel,
} from './point-decoding';
import { emptyAlarm } from './point-draft';
import { type Decoding, type EquipmentData, type Point } from './equipment';
import { displayValue, isAlarm, simValue } from './simulation';

const point = (overrides: Partial<Point> & { decode: Decoding }): Point => ({
  id: 'p',
  addressId: 'r0',
  equipmentId: 'e',
  pointName: '測試',
  writable: false,
  offText: '',
  onText: '',
  unit: '',
  alarm: emptyAlarm,
  ...overrides,
});

const fireLoop = (startBit: number): Decoding => ({
  kind: 'bitField',
  startBit,
  length: 2,
  codes: [
    { code: '0', text: '正常' },
    { code: '1', text: '斷線', level: '一般' },
    { code: '2', text: '動作', level: '重大' },
    { code: '3', text: '通訊異常', level: '一般' },
  ],
});

const data = (points: Point[]): EquipmentData => ({
  modules: [],
  equipment: [
    { id: 'e', name: '3F 火警迴路', subsystemId: 'fire', pageId: '3F' },
  ],
  addresses: [
    { id: 'r0', moduleId: 'm', area: 'inputRegister', offset: 0, note: '' },
  ],
  points,
});

describe('位元欄位', () => {
  it('同一暫存器不重疊的位元欄位可並存，重疊時提示', () => {
    const loop1 = point({
      id: '迴路 1',
      pointName: '迴路 1',
      decode: fireLoop(0),
    });
    const loop2 = point({
      id: '迴路 2',
      pointName: '迴路 2',
      decode: fireLoop(2),
    });
    const bit1 = point({
      id: '位元',
      pointName: '位元',
      decode: { kind: 'registerBit', bit: 1 },
    });
    const bit4 = point({
      id: '位元 4',
      pointName: '位元 4',
      decode: { kind: 'registerBit', bit: 4 },
    });
    expect(pointProblem(loop2, data([loop1, loop2, bit4]))).toBeUndefined();
    expect(pointProblem(bit1, data([loop1, bit1]))).toContain('迴路 1');
  });

  it('下一個可用的起始位元避開已使用的位元', () => {
    const points = [
      point({ id: 'a', decode: { kind: 'registerBit', bit: 0 } }),
      point({ id: 'b', decode: fireLoop(2) }),
    ];
    expect(nextFreeBit(points, 'r0', 1)).toBe(1);
    expect(nextFreeBit(points, 'r0', 2)).toBe(4);
  });

  it('位址標示位元範圍，摘要標示代碼對照', () => {
    const mode = point({
      decode: { kind: 'bitField', startBit: 11, length: 5, codes: [] },
    });
    const d = data([mode]);
    expect(rangeLabel(mode, d)).toBe('30001.11–15');
    expect(decodeSummary(mode.decode)).toBe('位元 11–15');
    expect(decodeSummary(fireLoop(0))).toBe('位元 0–1｜代碼對照（4 項）');
  });

  it('沒有代碼時以數值顯示，有代碼時顯示對照文字', () => {
    const floor = point({
      decode: { kind: 'bitField', startBit: 0, length: 7, codes: [] },
      unit: '樓',
    });
    expect(simValue(floor, {})).toBe(0);
    expect(displayValue(floor, 5)).toBe('5 樓');
    const loop = point({ decode: fireLoop(0) });
    expect(simValue(loop, {})).toBe('0');
    expect(displayValue(loop, '2')).toBe('動作');
  });
});

describe('各代碼的警報等級', () => {
  const enabled = { ...emptyAlarm, enabled: true, condition: 'code' as const };

  it('讀值為設定了等級的代碼時觸發警報', () => {
    const loop = point({ decode: fireLoop(0), alarm: enabled });
    expect(isAlarm(loop, '0')).toBe(false);
    expect(isAlarm(loop, '2')).toBe(true);
    expect(isAlarm(loop, '3')).toBe(true);
    expect(isAlarm(loop, '2', false)).toBe(false);
    expect(alarmLevelOf(loop)).toBe('重大');
  });

  it('代碼對照也可以各代碼設定警報等級', () => {
    const intercom = point({
      decode: {
        kind: 'codeMap',
        codes: [
          { code: '0', text: '正常' },
          { code: '1', text: '緊急求救', level: '重大' },
          { code: '2', text: '瓦斯', level: '重大' },
          { code: '6', text: '大門開啟', level: '提示' },
        ],
      },
      alarm: enabled,
    });
    expect(isAlarm(intercom, '6')).toBe(true);
    expect(isAlarm(intercom, '0')).toBe(false);
    expect(
      stateAlarmTexts(intercom, {
        floor: '5F',
        equipmentName: '182號05樓',
      }).map((item) => item.text),
    ).toEqual([
      '重大-5F-182號05樓-緊急求救',
      '重大-5F-182號05樓-瓦斯',
      '提示-5F-182號05樓-大門開啟',
    ]);
  });

  it('沒有代碼的位元欄位依高於、低於門檻判斷', () => {
    const floor = point({
      decode: { kind: 'bitField', startBit: 0, length: 7, codes: [] },
      alarm: {
        ...emptyAlarm,
        enabled: true,
        condition: 'high',
        threshold: '20',
      },
    });
    expect(isAlarm(floor, 21)).toBe(true);
    expect(isAlarm(floor, 5)).toBe(false);
  });
});

describe('codeControl', () => {
  const codes = (n: number) =>
    ['關機', '開機', '自動'].slice(0, n).map((text, index) => ({
      code: String(index),
      text,
    }));

  it('可控制的代碼對照：兩個代碼為開關，三個以上為選單', () => {
    const power = point({
      writable: true,
      decode: { kind: 'codeMap', codes: codes(2) },
    });
    expect(codeControl(power)).toEqual({
      kind: 'switch',
      off: { code: '0', text: '關機' },
      on: { code: '1', text: '開機' },
    });
    const mode = point({
      writable: true,
      decode: { kind: 'codeMap', codes: codes(3) },
    });
    expect(codeControl(mode)).toEqual({ kind: 'select', options: codes(3) });
  });

  it('燈控以 0／255 作為開關值', () => {
    const light = point({
      writable: true,
      decode: {
        kind: 'codeMap',
        codes: [
          { code: '0', text: '關燈' },
          { code: '255', text: '開燈' },
        ],
      },
    });
    expect(codeControl(light)).toMatchObject({
      kind: 'switch',
      on: { code: '255' },
    });
  });

  it('唯讀或非代碼對照的點位沒有代碼控制', () => {
    expect(
      codeControl(point({ decode: { kind: 'codeMap', codes: codes(2) } })),
    ).toBeUndefined();
    expect(
      codeControl(point({ writable: true, decode: { kind: 'bit' } })),
    ).toBeUndefined();
  });
});

describe('isPulse', () => {
  it('可控制的數位點位設為按鈕時只送出開', () => {
    expect(
      isPulse(point({ writable: true, pulse: true, decode: { kind: 'bit' } })),
    ).toBe(true);
    expect(isPulse(point({ writable: true, decode: { kind: 'bit' } }))).toBe(
      false,
    );
    expect(
      isPulse(point({ writable: false, pulse: true, decode: { kind: 'bit' } })),
    ).toBe(false);
    expect(
      isPulse(
        point({
          writable: true,
          pulse: true,
          decode: { kind: 'codeMap', codes: [] },
        }),
      ),
    ).toBe(false);
  });
});
