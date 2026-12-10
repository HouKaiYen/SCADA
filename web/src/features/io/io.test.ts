import { describe, expect, it } from 'vitest';
import {
  alarmLevelOf,
  alarmSummary,
  defaultNumber,
  emptyAlarm,
  decodeSummary,
  engineeringValue,
  logicalBit,
  formatRef,
  generateRange,
  generateProtocolRange,
  mergeAddresses,
  parseImport,
  parseRef,
  pointProblem,
  removePoint,
  type IoData,
  type IoPoint,
} from './io';

describe('參考位址', () => {
  it('依區段加首碼並自 1 起編號', () => {
    expect(formatRef('coil', 16)).toBe('00017');
    expect(formatRef('discreteInput', 0)).toBe('10001');
    expect(formatRef('inputRegister', 0)).toBe('30001');
    expect(formatRef('holdingRegister', 9999)).toBe('410000');
  });

  it('解析 5 或 6 碼參考位址', () => {
    expect(parseRef('00017')).toEqual({ area: 'coil', offset: 16 });
    expect(parseRef('40001')).toEqual({ area: 'holdingRegister', offset: 0 });
    expect(parseRef('410000')).toEqual({
      area: 'holdingRegister',
      offset: 9999,
    });
    for (const bad of ['20001', '40000', '4001', 'DI0', '465537'])
      expect(parseRef(bad)).toBeUndefined();
  });
});

describe('generateRange', () => {
  it('研華 DO 自 00017 起', () => {
    const result = generateRange('m', '00017', '00022', '');
    expect(result.ok && result.addresses.map((a) => a.offset)).toEqual([
      16, 17, 18, 19, 20, 21,
    ]);
  });

  it('起訖區段不同或順序相反時回傳錯誤', () => {
    expect(generateRange('m', '00001', '10001', '').ok).toBe(false);
    expect(generateRange('m', '40010', '40001', '').ok).toBe(false);
  });
});

describe('parseImport', () => {
  it('略過標題列，回報錯誤列', () => {
    const result = parseImport('m', '位址,備註\n40001\t電流\n00017,DO1\nDI0');
    expect(
      result.addresses.map((a) => `${a.area}${a.offset}${a.note}`),
    ).toEqual(['holdingRegister0電流', 'coil16DO1']);
    expect(result.errors).toEqual([{ line: 4, message: '位址「DI0」不正確' }]);
  });
});

describe('mergeAddresses', () => {
  it('略過重複位址', () => {
    let id = 0;
    const first = mergeAddresses(
      [],
      [{ moduleId: 'm', area: 'coil', offset: 0, note: '' }],
      () => `a${id++}`,
    );
    const second = mergeAddresses(
      first.addresses,
      [
        { moduleId: 'm', area: 'coil', offset: 0, note: '' },
        { moduleId: 'm', area: 'coil', offset: 1, note: '' },
      ],
      () => `a${id++}`,
    );
    expect(second).toMatchObject({ added: 1, skipped: 1 });
  });
});

describe('pointProblem', () => {
  const data: IoData = {
    modules: [],
    equipment: [{ id: 'e', name: '總機', subsystemId: 'fire', floorId: '3F' }],
    addresses: [
      { id: 'r0', moduleId: 'm', area: 'holdingRegister', offset: 0, note: '' },
      { id: 'r1', moduleId: 'm', area: 'holdingRegister', offset: 1, note: '' },
    ],
    points: [],
  };
  const point = (id: string, addressId: string, decode: IoPoint['decode']) =>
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
    }) satisfies IoPoint;

  it('float32 需要連續兩個暫存器，缺少時提示', () => {
    const ok = point('a', 'r0', {
      ...defaultNumber,
      format: 'float32',
    } as IoPoint['decode']);
    const missing = point('b', 'r1', {
      ...defaultNumber,
      format: 'float32',
    } as IoPoint['decode']);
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

describe('engineeringValue', () => {
  it('原始值 × 10^(−小數位) × 倍率，小數位可為負數', () => {
    expect(engineeringValue(1234, 2, 1)).toBeCloseTo(12.34);
    expect(engineeringValue(5, -2, 1)).toBe(500);
    expect(engineeringValue(100, 1, 0.5)).toBe(5);
  });

  it('小數位非整數或超出 −15–15 時不可判定', () => {
    expect(engineeringValue(1, 1.5, 1)).toBeUndefined();
    expect(engineeringValue(1, 16, 1)).toBeUndefined();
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
    const data: IoData = {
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
  const base: IoPoint = {
    id: 'p',
    addressId: 'a',
    equipmentId: 'e',
    pointName: 'ATS',
    writable: false,
    decode: {
      kind: 'bitPair',
      secondAddressId: 'b',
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
        decode: { kind: 'bitPair', secondAddressId: 'b', states: [] },
      }),
    ).toBeUndefined();
  });
});

describe('generateProtocolRange', () => {
  it('以協定位址（自 0 起）加區段產生位址，與參考位址差 1', () => {
    const result = generateProtocolRange('m', 'coil', '1', '4', '');
    expect(
      result.ok && result.addresses.map((a) => formatRef(a.area, a.offset)),
    ).toEqual(['00002', '00003', '00004', '00005']);
  });

  it('協定位址須為 0–65535 的整數', () => {
    expect(generateProtocolRange('m', 'holdingRegister', '-1', '', '').ok).toBe(
      false,
    );
    expect(
      generateProtocolRange('m', 'holdingRegister', '65536', '', '').ok,
    ).toBe(false);
    expect(
      generateProtocolRange('m', 'holdingRegister', 'abc', '', '').ok,
    ).toBe(false);
  });
});
