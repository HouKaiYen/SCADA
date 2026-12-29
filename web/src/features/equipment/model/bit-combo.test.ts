import { describe, expect, it } from 'vitest';
import { alarmSummary } from './point-alarm';
import { decodeSummary, pointProblem, rangeLabel } from './point-decoding';
import { emptyAlarm } from './point-draft';
import { type EquipmentData, type Point } from './equipment';
import { usedAddresses } from './point-usage';
import { type Address } from '@/features/communication';
import {
  comboAlarmLevel,
  comboCandidates,
  comboIconState,
  comboStatesForIcon,
  comboValueLabel,
  nextComboCode,
  setComboWidth,
  toBitCombo,
  toSingleBit,
} from './bit-combo';
import { displayValue, isAlarm, simValue } from './simulation';

const di = (offset: number): Address => ({
  id: `di-${offset}`,
  moduleId: 'm',
  area: 'discreteInput',
  offset,
  note: '',
});

const base: Point = {
  id: 'p',
  addressId: 'di-0',
  equipmentId: 'e',
  pointName: 'ATS 回授',
  writable: false,
  decode: { kind: 'bit' },
  offText: '關',
  onText: '開',
  unit: '',
  alarm: emptyAlarm,
};

const data = (points: Point[], bits = 3): EquipmentData => ({
  modules: [
    { id: 'm', connectionId: 'c', name: 'IO', unitId: 1, online: true },
  ],
  addresses: [
    ...Array.from({ length: bits }, (_, offset) => di(offset)),
    { ...di(20), area: 'coil', id: 'co-20' },
  ],
  equipment: [{ id: 'e', name: 'ATS-1', subsystemId: 'power', pageId: 'B1' }],
  points,
});

const codes = (point: Point) =>
  point.decode.kind === 'bitCombo'
    ? point.decode.states.map((item) => item.code)
    : [];
const others = (point: Point) =>
  point.decode.kind === 'bitCombo' ? point.decode.otherAddressIds : [];

describe('toBitCombo', () => {
  it('改為多位元組合：預設 2 個位元，第二位元為下一個未使用的位元位址，帶入通用狀態', () => {
    const pair = toBitCombo(base, data([base]));
    expect(pair.decode).toEqual({
      kind: 'bitCombo',
      otherAddressIds: ['di-1'],
      states: [
        { code: '10', text: '位元 1 到位', level: undefined },
        { code: '01', text: '位元 2 到位', level: undefined },
        { code: '00', text: '無到位回授', level: '一般' },
        { code: '11', text: '兩側皆有回授', level: '一般' },
      ],
    });
    expect(pair.writable).toBe(false);
  });

  it('點位圖示為 ATS 時帶入 ATS 的狀態文字與警報等級', () => {
    const pair = toBitCombo({ ...base, icon: 'ats' }, data([base]));
    expect(pair.decode.kind === 'bitCombo' && pair.decode.states).toEqual([
      { code: '10', text: '台電供電', level: undefined },
      { code: '01', text: '發電機供電', level: '一般' },
      { code: '00', text: '無到位回授', level: '重大' },
      { code: '11', text: '兩側皆有回授', level: '重大' },
    ]);
  });

  it('改回單一位元時保留起始位址並恢復開關文字', () => {
    const single = toSingleBit(toBitCombo(base, data([base])));
    expect(single.decode).toEqual({ kind: 'bit' });
    expect(single.addressId).toBe('di-0');
  });
});

describe('setComboWidth', () => {
  it('3 個位元時依序選下一個位址，並預列全部 8 個組合', () => {
    const three = setComboWidth(
      toBitCombo(base, data([base])),
      data([base]),
      3,
    );
    expect(others(three)).toEqual(['di-1', 'di-2']);
    expect(codes(three)).toEqual([
      '000',
      '001',
      '010',
      '011',
      '100',
      '101',
      '110',
      '111',
    ]);
  });

  it('4 個以上只列工程人員加入的組合；加減位元時保留已加入的組合', () => {
    const d = data([base], 8);
    const four = setComboWidth(toBitCombo(base, d), d, 4);
    expect(codes(four)).toEqual(['1000']);
    const named: Point =
      four.decode.kind === 'bitCombo'
        ? {
            ...four,
            decode: {
              ...four.decode,
              states: [{ code: '0100', text: '1F', level: '一般' }],
            },
          }
        : four;
    const five = setComboWidth(named, d, 5);
    expect(others(five)).toEqual(['di-1', 'di-2', 'di-3', 'di-4']);
    expect(five.decode.kind === 'bitCombo' && five.decode.states).toEqual([
      { code: '01000', text: '1F', level: '一般' },
    ]);
  });

  it('超出 2–8 的位元數限制在範圍內', () => {
    const d = data([base], 9);
    const pair = toBitCombo(base, d);
    expect(others(setComboWidth(pair, d, 12))).toHaveLength(7);
    expect(others(setComboWidth(pair, d, 1))).toHaveLength(1);
  });

  it('可用位址不足時留白並提示選擇該位元', () => {
    const d = data([base], 2);
    const three = setComboWidth(
      toBitCombo(base, d),
      { ...d, addresses: d.addresses.filter((item) => item.id !== 'co-20') },
      3,
    );
    expect(others(three)).toEqual(['di-1', '']);
    expect(pointProblem(three, data([three], 2))).toBe('請選擇位元 3 位址');
  });

  it('下一個可加入的組合先取單一位元為 1 者', () => {
    expect(nextComboCode(['1000'], 4)).toBe('0100');
    expect(nextComboCode(['1000', '0100', '0010', '0001'], 4)).toBe('0000');
  });
});

describe('comboCandidates', () => {
  it('只列同模組、位元區段、未被其他點位或其他位元使用的位址', () => {
    const other: Point = { ...base, id: 'o', addressId: 'di-1' };
    expect(
      comboCandidates(base, data([base, other]), 0).map((a) => a.id),
    ).toEqual(['co-20', 'di-2']);
    const d = data([base]);
    const three = setComboWidth(toBitCombo(base, d), d, 3);
    expect(comboCandidates(three, data([three]), 1).map((a) => a.id)).toEqual([
      'co-20',
      'di-2',
    ]);
  });
});

describe('雙位元組合點位', () => {
  const pair = toBitCombo({ ...base, icon: 'ats' }, data([base]));

  it('使用起始位址與第二位址，位址標示為兩個位址', () => {
    const d = data([pair]);
    expect(usedAddresses(pair, d.addresses).map((a) => a?.id)).toEqual([
      'di-0',
      'di-1',
    ]);
    expect(rangeLabel(pair, d)).toBe('10001＋10002');
  });

  it('第二位址被其他點位使用時提示重疊', () => {
    const other: Point = {
      ...base,
      id: 'o',
      addressId: 'di-1',
      pointName: '門位',
    };
    expect(pointProblem(pair, data([pair, other]))).toContain('門位');
  });

  it('讀值為兩位元組合代碼，沒有讀值時視為 00', () => {
    expect(simValue(pair, {})).toBe('00');
    expect(simValue(pair, {}, { p: '10' })).toBe('10');
    expect(displayValue(pair, '01')).toBe('發電機供電');
  });

  it('依各狀態的警報等級判斷警報', () => {
    const alarmed = { ...pair, alarm: { ...pair.alarm, enabled: true } };
    expect(isAlarm(alarmed, '10')).toBe(false);
    expect(isAlarm(alarmed, '01')).toBe(true);
    expect(comboAlarmLevel(alarmed, '00')).toBe('重大');
    expect(isAlarm(alarmed, '01', false)).toBe(false);
    expect(isAlarm(pair, '01')).toBe(false);
  });

  it('ATS 圖示依組合顯示四種狀態', () => {
    expect(comboIconState('ats', '10')).toBe('ats-normal');
    expect(comboIconState('ats', '01')).toBe('ats-backup');
    expect(comboIconState('ats', '00')).toBe('ats-no-feedback');
    expect(comboIconState('ats', '11')).toBe('ats-dual-feedback');
    expect(comboIconState('ats', '101')).toBeUndefined();
    expect(comboIconState('normal', '10')).toBeUndefined();
  });
});

describe('以 DI 回報樓層的電梯（4 個位元）', () => {
  const floor: Point = {
    ...base,
    pointName: '樓層',
    decode: {
      kind: 'bitCombo',
      otherAddressIds: ['di-1', 'di-2', 'di-3'],
      states: [
        { code: '1000', text: 'B1' },
        { code: '0100', text: '1F' },
        { code: '0010', text: '2F', level: '提示' },
        { code: '0001', text: '3F' },
      ],
    },
    alarm: { ...emptyAlarm, enabled: true, condition: 'code' },
  };

  it('四個位址都計為已使用，位址與解碼摘要列出全部', () => {
    const d = data([floor], 4);
    expect(usedAddresses(floor, d.addresses).map((a) => a?.id)).toEqual([
      'di-0',
      'di-1',
      'di-2',
      'di-3',
    ]);
    expect(rangeLabel(floor, d)).toBe('10001＋10002＋10003＋10004');
    expect(decodeSummary(floor.decode, d)).toBe(
      '多位元組合（＋10002＋10003＋10004）',
    );
    const door: Point = {
      ...base,
      id: 'o',
      addressId: 'di-3',
      pointName: '門位',
    };
    expect(pointProblem(floor, data([floor, door], 4))).toContain('門位');
    expect(pointProblem(floor, d)).toBeUndefined();
  });

  it('顯示組合的文字；未定義的組合顯示組合位元、標示不可判定且不警報', () => {
    expect(displayValue(floor, '0010')).toBe('2F');
    expect(displayValue(floor, '0110')).toBe('0110 不可判定');
    expect(isAlarm(floor, '0010')).toBe(true);
    expect(isAlarm(floor, '0110')).toBe(false);
    expect(simValue(floor, {})).toBe('0000');
    expect(alarmSummary(floor)).toBe('提示｜2F');
    expect(comboValueLabel('101')).toBe('101（代碼 5）');
  });

  it('同一位元位址不可選兩次', () => {
    const twice: Point = {
      ...floor,
      decode: {
        ...floor.decode,
        kind: 'bitCombo',
        otherAddressIds: ['di-1', 'di-1'],
        states: [],
      },
    };
    expect(pointProblem(twice, data([twice], 4))).toBe('位元位址不可重複');
  });
});

describe('comboStatesForIcon', () => {
  it('狀態仍為通用文字時，選 ATS 圖示帶入 ATS 狀態；自訂過的與 3 個位元以上不變', () => {
    const pair = toBitCombo(base, data([base]));
    if (pair.decode.kind !== 'bitCombo') throw new Error();
    const ats = comboStatesForIcon('ats', undefined, pair.decode.states);
    expect(ats?.[1].text).toBe('發電機供電');
    const custom = pair.decode.states.map((s) =>
      s.code === '10' ? { ...s, text: '開到位' } : s,
    );
    expect(comboStatesForIcon('ats', undefined, custom)).toBeUndefined();
    expect(
      comboStatesForIcon('ats', undefined, [{ code: '100', text: 'x' }]),
    ).toBeUndefined();
  });
});
