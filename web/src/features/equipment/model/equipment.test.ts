import { describe, expect, it } from 'vitest';
import { alarmLevelOf, alarmSummary } from './point-alarm';
import { defaultNumber, emptyAlarm, newPoint } from './point-draft';
import { decodeSummary, pointProblem } from './point-decoding';
import { logicalBit, type EquipmentData, type Point } from './equipment';
import { removePoint } from './point-usage';

describe('pointProblem', () => {
  const data: EquipmentData = {
    modules: [],
    equipment: [{ id: 'e', name: '總機', subsystemId: 'fire', pageId: '3F' }],
    addresses: [
      { id: 'r0', moduleId: 'm', area: 'holdingRegister', offset: 0, note: '' },
      { id: 'r1', moduleId: 'm', area: 'holdingRegister', offset: 1, note: '' },
    ],
    points: [],
  };
  const point = (id: string, addressId: string, decode: Point['decode']) =>
    ({
      id,
      addressId,
      equipmentId: 'e',
      pointName: id,
      writable: false,
      decode,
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
    }) satisfies Point;

  it('float32 需要連續兩個暫存器，缺少時提示', () => {
    const ok = point('a', 'r0', {
      ...defaultNumber,
      format: 'float32',
    } as Point['decode']);
    const missing = point('b', 'r1', {
      ...defaultNumber,
      format: 'float32',
    } as Point['decode']);
    expect(pointProblem(ok, data)).toBeUndefined();
    expect(pointProblem(missing, data)).toContain('40003');
  });

  it('同一暫存器的不同位元可並存，相同位元或與數值重疊則提示', () => {
    const fire = point('火警', 'r0', { kind: 'registerBit', bit: 0 });
    const fault = point('故障', 'r0', { kind: 'registerBit', bit: 1 });
    const dup = point('重複', 'r0', { kind: 'registerBit', bit: 0 });
    const withPoints = { ...data, points: [fire, fault, dup] };
    expect(pointProblem(fault, withPoints)).toBeUndefined();
    expect(pointProblem(dup, withPoints)).toContain('火警');
    const number = point('值', 'r0', defaultNumber);
    expect(pointProblem(number, { ...data, points: [fire, number] })).toContain(
      '火警',
    );
  });
});

describe('removePoint', () => {
  it('移除點位並清除以它作為實際值的設定', () => {
    const base = {
      equipmentId: 'e',
      decode: { kind: 'bit' } as const,
      offText: '',
      onText: '',
      unit: '',
      alarm: {
        enabled: false,
        condition: 'on' as const,
        threshold: '',
        text: '',
        level: '一般' as const,
      },
    };
    const data: EquipmentData = {
      modules: [],
      addresses: [],
      equipment: [],
      points: [
        {
          ...base,
          id: 'run',
          addressId: 'a',
          pointName: '運轉回授',
          writable: false,
        },
        {
          ...base,
          id: 'cmd',
          addressId: 'b',
          pointName: '啟停',
          writable: true,
          feedbackPointId: 'run',
        },
      ],
    };
    const next = removePoint(data, 'run');
    expect(next.points.map((item) => item.id)).toEqual(['cmd']);
    expect(next.points[0].feedbackPointId).toBeUndefined();
  });

  it('把點位移出卡片排列，空的列一併移除', () => {
    const data: EquipmentData = {
      modules: [],
      addresses: [],
      equipment: [
        {
          id: 'e',
          name: '空調箱',
          subsystemId: 'hvac',
          pageId: '3F',
          cardRows: [['temp'], ['run', 'fault']],
        },
      ],
      points: [],
    };
    const withoutTemp = removePoint(data, 'temp');
    expect(withoutTemp.equipment[0].cardRows).toEqual([['run', 'fault']]);
    expect(removePoint(data, 'run').equipment[0].cardRows).toEqual([
      ['temp'],
      ['fault'],
    ]);
  });

  it('清除照明功能對該點位的綁定', () => {
    const base = {
      equipmentId: 'e',
      addressId: 'a',
      pointName: 'p',
      writable: true,
      decode: { kind: 'bit' } as const,
      offText: '',
      onText: '',
      unit: '',
      alarm: emptyAlarm,
    };
    const data: EquipmentData = {
      modules: [],
      addresses: [],
      equipment: [
        {
          id: 'e',
          name: '燈',
          subsystemId: 'lighting',
          pageId: '3F',
          lighting: {
            switchPointId: 'sw',
            dimmer: { mode: 'stepless', pointId: 'dim', min: 0, max: 100 },
          },
        },
      ],
      points: [
        { ...base, id: 'sw' },
        { ...base, id: 'dim' },
      ],
    };
    expect(removePoint(data, 'sw').equipment[0].lighting).toEqual({
      switchPointId: undefined,
      dimmer: { mode: 'stepless', pointId: 'dim', min: 0, max: 100 },
    });
    expect(removePoint(data, 'dim').equipment[0].lighting).toEqual({
      switchPointId: 'sw',
      dimmer: undefined,
    });
  });
});

describe('訊號反向', () => {
  it('反向時 0、1 互換，未反向時維持原值', () => {
    expect(logicalBit(0, true)).toBe(1);
    expect(logicalBit(1, true)).toBe(0);
    expect(logicalBit(1)).toBe(1);
  });

  it('解碼摘要標示反向', () => {
    expect(decodeSummary({ kind: 'bit', invert: true })).toBe('位元｜反向');
    expect(decodeSummary({ kind: 'registerBit', bit: 3, invert: true })).toBe(
      '位元 3｜反向',
    );
  });
});

describe('alarmLevelOf', () => {
  const base: Point = {
    id: 'p',
    addressId: 'a',
    equipmentId: 'e',
    pointName: 'ATS',
    writable: false,
    decode: {
      kind: 'bitCombo',
      otherAddressIds: ['b'],
      states: [
        { code: '10', text: '台電供電' },
        { code: '01', text: '發電機供電', level: '一般' },
        { code: '00', text: '無到位回授', level: '重大' },
        { code: '11', text: '兩側皆有回授' },
      ],
    },
    offText: '',
    onText: '',
    unit: '',
    alarm: { ...emptyAlarm, enabled: true, condition: 'code' },
  };

  it('雙位元組合取各組合中最高的等級，並列出各組合的警報', () => {
    expect(alarmLevelOf(base)).toBe('重大');
    expect(alarmSummary(base)).toBe('一般｜發電機供電、重大｜無到位回授');
  });

  it('未開啟警報或沒有任何組合設定等級時沒有等級', () => {
    expect(alarmLevelOf({ ...base, alarm: emptyAlarm })).toBeUndefined();
    expect(
      alarmLevelOf({
        ...base,
        decode: { kind: 'bitCombo', otherAddressIds: ['b'], states: [] },
      }),
    ).toBeUndefined();
  });
});

describe('新增點位的讀寫預設', () => {
  const at = (
    area: 'coil' | 'holdingRegister' | 'discreteInput' | 'inputRegister',
  ) => ({
    id: area,
    moduleId: 'm',
    area,
    offset: 0,
    note: '',
  });

  it('位址可寫入時預設可控制，只能讀取的位址預設唯讀', () => {
    expect(newPoint(at('coil'), 'e', { kind: 'bit' }).writable).toBe(true);
    expect(newPoint(at('holdingRegister'), 'e', defaultNumber).writable).toBe(
      true,
    );
    expect(newPoint(at('discreteInput'), 'e', { kind: 'bit' }).writable).toBe(
      false,
    );
    expect(newPoint(at('inputRegister'), 'e', defaultNumber).writable).toBe(
      false,
    );
  });

  it('位元欄位與雙位元組合不能控制，即使位址可寫入', () => {
    expect(
      newPoint(at('holdingRegister'), 'e', {
        kind: 'bitField',
        startBit: 0,
        length: 2,
        codes: [],
      }).writable,
    ).toBe(false);
  });
});
