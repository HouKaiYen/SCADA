import { describe, expect, it } from 'vitest';
import {
  defaultNumber,
  emptyAlarm,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import { alarmRows, setAlarmLevel } from './alarm-rows';

const point = (id: string, values: Partial<Point>): Point => ({
  id,
  addressId: id,
  equipmentId: 'e',
  pointName: id,
  writable: false,
  decode: { kind: 'bit' },
  offText: '正常',
  onText: '故障',
  unit: '',
  alarm: emptyAlarm,
  ...values,
});
const on = { ...emptyAlarm, enabled: true, condition: 'on' } as const;
const data: EquipmentData = {
  modules: [],
  addresses: [],
  equipment: [{ id: 'e', name: '受信總機', subsystemId: 'fire', pageId: '3F' }],
  points: [
    point('火警', { onText: '火警', alarm: { ...on, level: '一般' } }),
    point('自訂', { alarm: { ...on, level: '一般', text: '請通知主管' } }),
    point('迴路', {
      decode: {
        kind: 'codeMap',
        codes: [
          { code: '0', text: '正常' },
          { code: '1', text: '斷線', level: '一般' },
          { code: '2', text: '火警', level: '重大' },
        ],
      },
      alarm: { ...on, condition: 'code' },
    }),
    point('水位', {
      decode: defaultNumber,
      unit: '%',
      alarm: { ...on, condition: 'low', threshold: '' },
    }),
    point('運轉', {}),
    point('啟停', { writable: true }),
  ],
};
const place = () => ({
  floor: '3F',
  subsystemId: 'fire',
  equipmentName: '受信總機',
});
const rows = alarmRows(data, place);
const named = (name: string) => rows.filter((row) => row.point.id === name);

describe('警報總表', () => {
  it('多狀態點位每個警報狀態各一則，不列控制點位', () => {
    expect(named('迴路').map((row) => [row.condition, row.level])).toEqual([
      ['斷線', '一般'],
      ['火警', '重大'],
    ]);
    expect(named('啟停')).toEqual([]);
  });

  it('標示未設定警報與設定不完整的點位', () => {
    expect(named('運轉')[0].level).toBeUndefined();
    expect(named('水位')[0].problem).toBe('未填寫門檻');
  });

  it('變更等級時更新預設文字，自訂文字與未選的狀態不變', () => {
    const picked = [...named('火警'), ...named('自訂'), named('迴路')[0]];
    const first = setAlarmLevel(data, picked, '重大', place);
    const next = alarmRows(first, place);
    const of = (name: string) => next.filter((row) => row.point.id === name);
    expect(of('火警')[0]).toMatchObject({
      level: '重大',
      text: '重大-3F-受信總機-火警',
    });
    expect(of('自訂')[0]).toMatchObject({ level: '重大', text: '請通知主管' });
    expect(of('迴路').map(({ level }) => level)).toEqual(['重大', '重大']);
    const lowered = setAlarmLevel(first, [named('迴路')[0]], '提示', place);
    expect(
      alarmRows(lowered, place)
        .filter((row) => row.point.id === '迴路')
        .map(({ level }) => level),
    ).toEqual(['提示', '重大']);
  });

  it('未設定警報的點位不會因變更等級而開啟警報', () => {
    const next = setAlarmLevel(data, named('運轉'), '重大', place);
    expect(next.points).toEqual(data.points);
  });
});
