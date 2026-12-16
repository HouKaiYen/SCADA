import { describe, expect, it } from 'vitest';
import {
  emptyAlarm,
  type EquipmentData,
  type Point,
  usedAddresses,
  rangeLabel,
  pointProblem,
} from './equipment';
import { type Address } from '@/features/communication';
import {
  pairAlarmLevel,
  pairCandidates,
  pairIconState,
  pairStatesForIcon,
  toBitPair,
  toSingleBit,
} from './bit-pair';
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

const data = (points: Point[]): EquipmentData => ({
  modules: [
    { id: 'm', connectionId: 'c', name: 'IO', unitId: 1, online: true },
  ],
  addresses: [di(0), di(1), di(2), { ...di(3), area: 'coil', id: 'co-3' }],
  equipment: [{ id: 'e', name: 'ATS-1', subsystemId: 'power', pageId: 'B1' }],
  points,
});

describe('toBitPair', () => {
  it('改為雙位元組合：第二位元預設為下一個未使用的位元位址，帶入通用狀態', () => {
    const pair = toBitPair(base, data([base]));
    expect(pair.decode).toEqual({
      kind: 'bitPair',
      secondAddressId: 'di-1',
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
    const pair = toBitPair({ ...base, icon: 'ats' }, data([base]));
    expect(pair.decode.kind === 'bitPair' && pair.decode.states).toEqual([
      { code: '10', text: '台電供電', level: undefined },
      { code: '01', text: '發電機供電', level: '一般' },
      { code: '00', text: '無到位回授', level: '重大' },
      { code: '11', text: '兩側皆有回授', level: '重大' },
    ]);
  });

  it('改回單一位元時保留起始位址並恢復開關文字', () => {
    const single = toSingleBit(toBitPair(base, data([base])));
    expect(single.decode).toEqual({ kind: 'bit' });
    expect(single.addressId).toBe('di-0');
  });
});

describe('pairCandidates', () => {
  it('只列同模組、位元區段、未被其他點位使用的位址', () => {
    const other: Point = { ...base, id: 'o', addressId: 'di-1' };
    expect(pairCandidates(base, data([base, other])).map((a) => a.id)).toEqual([
      'co-3',
      'di-2',
    ]);
  });
});

describe('雙位元組合點位', () => {
  const pair = toBitPair({ ...base, icon: 'ats' }, data([base]));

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
    expect(pairAlarmLevel(alarmed, '00')).toBe('重大');
    expect(isAlarm(alarmed, '01', false)).toBe(false);
    expect(isAlarm(pair, '01')).toBe(false);
  });

  it('ATS 圖示依組合顯示四種狀態', () => {
    expect(pairIconState('ats', '10')).toBe('ats-normal');
    expect(pairIconState('ats', '01')).toBe('ats-backup');
    expect(pairIconState('ats', '00')).toBe('ats-no-feedback');
    expect(pairIconState('ats', '11')).toBe('ats-dual-feedback');
    expect(pairIconState('normal', '10')).toBeUndefined();
  });
});

describe('pairStatesForIcon', () => {
  it('狀態仍為通用文字時，選 ATS 圖示帶入 ATS 狀態；自訂過的不變', () => {
    const pair = toBitPair(base, data([base]));
    if (pair.decode.kind !== 'bitPair') throw new Error();
    const ats = pairStatesForIcon('ats', undefined, pair.decode.states);
    expect(ats?.[1].text).toBe('發電機供電');
    const custom = pair.decode.states.map((s) =>
      s.code === '10' ? { ...s, text: '開到位' } : s,
    );
    expect(pairStatesForIcon('ats', undefined, custom)).toBeUndefined();
  });
});
