import { beforeEach, describe, expect, it } from 'vitest';
import type { Address } from '@/features/communication';
import { emptyAlarm } from './point-draft';
import { type Equipment, type EquipmentData, type Point } from './equipment';
import {
  bindSlot,
  slotBindProblem,
  slotPoint,
  unbindSlot,
  withSlots,
} from './lighting-slots';

const address = (id: string, area: Address['area'], offset = 0): Address => ({
  id,
  moduleId: 'm',
  area,
  offset,
  note: '',
});
const lamp: Equipment = {
  id: 'e',
  name: '111',
  subsystemId: 'lighting',
  pageId: 'p',
};
const empty = (equipment: Equipment = lamp): EquipmentData => ({
  modules: [],
  addresses: [
    address('coil', 'coil'),
    address('di', 'discreteInput'),
    address('hr', 'holdingRegister'),
  ],
  equipment: [equipment],
  points: [],
});
let seq = 0;
beforeEach(() => {
  seq = 0;
});
const ids = () => `p${++seq}`;
const bound = (
  data: EquipmentData,
  slot: Parameters<typeof bindSlot>[2],
  id: string,
) =>
  bindSlot(
    data,
    data.equipment[0],
    slot,
    data.addresses.find((a) => a.id === id)!,
    ids,
  );

describe('各功能可綁定的位址', () => {
  it('開關控制要可寫入的位址，狀態顯示什麼位址都可以，調光要可寫入的暫存器', () => {
    expect(slotBindProblem('switch', address('x', 'coil'))).toBeUndefined();
    expect(slotBindProblem('switch', address('x', 'discreteInput'))).toContain(
      '只能讀取',
    );
    expect(
      slotBindProblem('status', address('x', 'discreteInput')),
    ).toBeUndefined();
    expect(
      slotBindProblem('status', address('x', 'inputRegister')),
    ).toBeUndefined();
    expect(
      slotBindProblem('dimmer', address('x', 'holdingRegister')),
    ).toBeUndefined();
    expect(slotBindProblem('dimmer', address('x', 'coil'))).toContain('暫存器');
  });
});

describe('綁定位址到功能格', () => {
  it('開關控制建立可控制的數位點位，並記在設備上', () => {
    const next = bound(empty(), 'switch', 'coil');
    expect(next.points).toHaveLength(1);
    expect(next.points[0]).toMatchObject({
      id: 'p1',
      pointName: '開關控制',
      writable: true,
      decode: { kind: 'bit' },
    });
    expect(next.equipment[0].lighting?.switchPointId).toBe('p1');
    expect(slotPoint(next.equipment[0], next.points, 'switch')?.id).toBe('p1');
  });

  it('狀態顯示建立唯讀的數位點位，記為設備的狀態點位', () => {
    const next = bound(empty(), 'status', 'di');
    expect(next.points[0]).toMatchObject({
      pointName: '開關狀態',
      writable: false,
      decode: { kind: 'bit' },
    });
    expect(next.equipment[0].runPointId).toBe('p1');
  });

  it('調光建立可控制的數值點位，預設為無段 0～100，單位 %', () => {
    const next = bound(empty(), 'dimmer', 'hr');
    expect(next.points[0]).toMatchObject({
      pointName: '調光',
      writable: true,
      unit: '%',
      decode: { kind: 'number' },
    });
    expect(next.equipment[0].lighting?.dimmer).toEqual({
      mode: 'stepless',
      pointId: 'p1',
      min: 0,
      max: 100,
    });
  });

  it('調光已選按鍵方式時保留檔位', () => {
    const steps = [
      { value: 0, text: '關' },
      { value: 100, text: '亮' },
    ];
    const next = bound(
      empty({
        ...lamp,
        lighting: { dimmer: { mode: 'steps', pointId: '', steps } },
      }),
      'dimmer',
      'hr',
    );
    expect(next.equipment[0].lighting?.dimmer).toEqual({
      mode: 'steps',
      pointId: 'p1',
      steps,
    });
  });

  it('暫存器位元當開關時放在下一個可用的位元', () => {
    const first = bound(empty(), 'switch', 'hr');
    expect(first.points[0].decode).toEqual({ kind: 'registerBit', bit: 0 });
    const second = bindSlot(
      first,
      first.equipment[0],
      'status',
      first.addresses.find((a) => a.id === 'hr')!,
      ids,
    );
    expect(second.points[1].decode).toEqual({ kind: 'registerBit', bit: 1 });
  });

  it('功能格已有點位時更換位址，點位與設定不變', () => {
    const first = bound(empty(), 'switch', 'coil');
    const again = bindSlot(
      first,
      first.equipment[0],
      'switch',
      address('coil2', 'coil', 5),
      ids,
    );
    expect(again.points).toHaveLength(1);
    expect(again.points[0]).toMatchObject({ id: 'p1', addressId: 'coil2' });
  });

  it('位址不適合時不動資料', () => {
    const data = empty();
    expect(bound(data, 'switch', 'di')).toBe(data);
  });
});

describe('舊設備沒有功能格設定', () => {
  const legacy = (): EquipmentData => {
    const data = bound(empty(), 'switch', 'coil');
    return {
      ...data,
      equipment: [{ ...data.equipment[0], lighting: undefined }],
    };
  };

  it('唯一可開關的點位視為開關控制', () => {
    const data = legacy();
    expect(withSlots(data.equipment[0], data.points).lighting).toEqual({
      switchPointId: 'p1',
    });
  });

  it('改動其他功能格時保留這個開關控制', () => {
    const data = legacy();
    const next = bindSlot(
      data,
      data.equipment[0],
      'dimmer',
      data.addresses[2],
      ids,
    );
    expect(next.equipment[0].lighting?.switchPointId).toBe('p1');
    expect(next.equipment[0].lighting?.dimmer?.pointId).toBe('p2');
  });
});

describe('清空功能格', () => {
  it('移除該功能的點位並清除設備上的綁定，其他功能不受影響', () => {
    let data = bound(empty(), 'switch', 'coil');
    data = bindSlot(data, data.equipment[0], 'status', data.addresses[1], ids);
    const next = unbindSlot(data, data.equipment[0], 'switch');
    expect(next.points.map((p) => p.id)).toEqual(['p2']);
    expect(next.equipment[0].lighting?.switchPointId).toBeUndefined();
    expect(next.equipment[0].runPointId).toBe('p2');
  });
});

describe('以 empty 設備起算', () => {
  it('沒有點位時三個功能都沒有點位', () => {
    const data = empty();
    for (const slot of ['switch', 'status', 'dimmer'] as const)
      expect(slotPoint(data.equipment[0], data.points, slot)).toBeUndefined();
  });
});

void emptyAlarm;
void ({} as Point);

describe('色溫功能格', () => {
  const twoRegisters = (): EquipmentData => ({
    ...empty(),
    addresses: [
      address('hr', 'holdingRegister'),
      address('hr2', 'holdingRegister', 1),
    ],
  });

  it('綁定色溫不影響已綁的調光，兩者各有自己的點位', () => {
    const withDimmer = bound(twoRegisters(), 'dimmer', 'hr');
    const data = bound(withDimmer, 'colorTemp', 'hr2');
    const equipment = data.equipment[0];
    expect(equipment.lighting?.dimmer?.pointId).toBe('p1');
    expect(equipment.lighting?.colorTemp).toMatchObject({
      mode: 'stepless',
      pointId: 'p2',
      min: 0,
      max: 100,
      kelvinMin: 2700,
      kelvinMax: 6500,
    });
    expect(data.points.map(({ pointName, unit }) => [pointName, unit])).toEqual(
      [
        ['調光', '%'],
        ['色溫', 'K'],
      ],
    );
  });

  it('色溫要可寫入的暫存器；沒綁就是沒有色溫', () => {
    expect(slotBindProblem('colorTemp', address('x', 'coil'))).toContain(
      '色溫需要可寫入的暫存器',
    );
    expect(slotPoint(lamp, [], 'colorTemp')).toBeUndefined();
  });

  it('清空色溫只移除色溫點位，調光保留', () => {
    const both = bound(
      bound(twoRegisters(), 'dimmer', 'hr'),
      'colorTemp',
      'hr2',
    );
    const cleared = unbindSlot(both, both.equipment[0], 'colorTemp');
    expect(cleared.equipment[0].lighting?.colorTemp).toBeUndefined();
    expect(cleared.equipment[0].lighting?.dimmer?.pointId).toBe('p1');
    expect(cleared.points.map(({ id }) => id)).toEqual(['p1']);
  });
});
