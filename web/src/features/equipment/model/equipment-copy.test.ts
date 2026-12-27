import { describe, expect, it } from 'vitest';
import { copyEquipment, suggestedOffset } from './equipment-copy';
import { emptyAlarm } from './point-draft';
import { type EquipmentData, type Point } from './equipment';
import { type Address } from '@/features/communication';

const di = (offset: number): Address => ({
  id: `di-${offset}`,
  moduleId: 'm',
  area: 'discreteInput',
  offset,
  note: '',
});

const point = (id: string, offset: number, extra: Partial<Point> = {}) =>
  ({
    id,
    addressId: `di-${offset}`,
    equipmentId: 'e1',
    pointName: id,
    writable: false,
    decode: { kind: 'bit' },
    offText: '正常',
    onText: '觸發',
    unit: '',
    alarm: emptyAlarm,
    ...extra,
  }) satisfies Point;

/** 對講機每戶 16 個 DI：DI1、DI5（壓扣）、SOS（DI11）。 */
const data: EquipmentData = {
  modules: [
    { id: 'm', connectionId: 'c', name: '對講', unitId: 1, online: true },
  ],
  addresses: Array.from({ length: 48 }, (_, i) => di(i)),
  equipment: [
    {
      id: 'e1',
      name: '2F 室內機',
      subsystemId: 'intercom',
      pageId: '2F',
      runPointId: 'sos',
    },
  ],
  points: [
    point('di1', 0),
    point('pushButton', 4),
    point('sos', 10, { feedbackPointId: 'di1' }),
  ],
};

let seq = 0;
const createId = () => `new-${++seq}`;

describe('copyEquipment', () => {
  it('複製設備與點位，位址依位移遞增，實際值與狀態點位對應到新點位', () => {
    seq = 0;
    const result = copyEquipment(
      data,
      'e1',
      { name: '3F 室內機', pageId: '3F', offset: 16 },
      createId,
    );
    expect(result.missing).toEqual([]);
    const copy = result.data.equipment.find((e) => e.name === '3F 室內機');
    expect(copy).toMatchObject({ pageId: '3F', subsystemId: 'intercom' });
    const points = result.data.points.filter((p) => p.equipmentId === copy?.id);
    expect(points.map((p) => p.addressId)).toEqual(['di-16', 'di-20', 'di-26']);
    const sos = points.find((p) => p.pointName === 'sos');
    const di1 = points.find((p) => p.pointName === 'di1');
    expect(sos?.feedbackPointId).toBe(di1?.id);
    expect(copy?.runPointId).toBe(sos?.id);
  });

  it('照明功能綁定的開關與調光點位對應到複製出的點位', () => {
    seq = 0;
    const result = copyEquipment(
      {
        ...data,
        equipment: [
          {
            ...data.equipment[0],
            lighting: {
              switchPointId: 'di1',
              dimmer: { mode: 'stepless', pointId: 'sos', min: 0, max: 100 },
            },
          },
        ],
      },
      'e1',
      { name: '3F 室內機', pageId: '3F', offset: 16 },
      createId,
    );
    const copy = result.data.equipment.find((e) => e.name === '3F 室內機');
    const points = result.data.points.filter((p) => p.equipmentId === copy?.id);
    const id = (name: string) => points.find((p) => p.pointName === name)?.id;
    expect(copy?.lighting).toEqual({
      switchPointId: id('di1'),
      dimmer: { mode: 'stepless', pointId: id('sos'), min: 0, max: 100 },
    });
  });

  it('卡片排列對應到複製出的點位，顯示在平面圖旁一併複製', () => {
    const original = data.points
      .filter((p) => p.equipmentId === 'e1')
      .map((p) => p.id);
    const result = copyEquipment(
      {
        ...data,
        equipment: data.equipment.map((e) =>
          e.id === 'e1'
            ? { ...e, pinned: true, cardRows: [[original[1]], [original[0]]] }
            : e,
        ),
      },
      'e1',
      { name: '排列', pageId: '3F', offset: 16 },
      createId,
    );
    const copied = result.data.points
      .filter((p) => p.equipmentId === result.equipment?.id)
      .map((p) => p.id);
    expect(result.equipment?.cardRows).toEqual([[copied[1]], [copied[0]]]);
    expect(result.equipment?.pinned).toBe(true);
  });

  it('多位元組合的全部位元位址一起位移；任一位址缺少時不複製', () => {
    const combo = point('floor', 0, {
      decode: {
        kind: 'bitCombo',
        otherAddressIds: ['di-1', 'di-2', 'di-3'],
        states: [{ code: '1000', text: 'B1' }],
      },
    });
    const source = { ...data, points: [combo] };
    const copy = (offset: number) =>
      copyEquipment(
        source,
        'e1',
        { name: '3F', pageId: '3F', offset },
        createId,
      );
    expect(copy(16).data.points[1]).toMatchObject({
      addressId: 'di-16',
      decode: { otherAddressIds: ['di-17', 'di-18', 'di-19'] },
    });
    expect(copy(45).missing).toEqual(['10049']);
  });

  it('目標位址尚未建立時不複製，並列出缺少的位址', () => {
    const result = copyEquipment(
      data,
      'e1',
      { name: '4F 室內機', pageId: '4F', offset: 40 },
      createId,
    );
    expect(result.data).toBe(data);
    expect(result.missing).toEqual(['10051']);
  });
});

describe('suggestedOffset', () => {
  it('建議位移為設備使用的位址跨距，並取整到 8 的倍數', () => {
    expect(suggestedOffset(data, 'e1')).toBe(16);
  });
});
