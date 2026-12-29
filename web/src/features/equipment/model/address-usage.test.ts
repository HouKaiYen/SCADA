import { describe, expect, it } from 'vitest';
import { type Address } from '@/features/communication';
import { defaultNumber, emptyAlarm } from './point-draft';
import { pointsOnAddress, sourceUsers } from './point-usage';
import { type EquipmentData, type Point } from './equipment';
import { addressUsage } from './address-usage';

const register = (offset: number, moduleId = 'm'): Address => ({
  id: `${moduleId}-${offset}`,
  moduleId,
  area: 'holdingRegister',
  offset,
  note: '',
});

const point = (
  id: string,
  addressId: string,
  decode: Point['decode'],
): Point => ({
  id,
  addressId,
  equipmentId: 'e',
  pointName: id,
  writable: false,
  decode,
  offText: '',
  onText: '',
  unit: '',
  alarm: emptyAlarm,
});

const data: EquipmentData = {
  modules: [],
  equipment: [{ id: 'e', name: 'PM-01', subsystemId: 'power', pageId: 'B1' }],
  addresses: [0, 1, 2, 3].map((offset) => register(offset)),
  points: [
    // float32 佔用 m-0、m-1；小數位與倍率取自 m-2
    point('電能', 'm-0', {
      ...defaultNumber,
      format: 'float32',
      decimalsSource: 'm-2',
      multiplierSource: 'm-2',
    }),
    point('電壓', 'm-3', { ...defaultNumber, multiplierSource: 'm-2' }),
  ],
};

describe('位址的使用情形', () => {
  it('pointsOnAddress 包含起始位址與後續字組，來源位址不算佔用', () => {
    const names = (id: string) =>
      pointsOnAddress(id, data).map((item) => item.pointName);
    expect(names('m-0')).toEqual(['電能']);
    expect(names('m-1')).toEqual(['電能']);
    expect(names('m-2')).toEqual([]);
    expect(names('m-3')).toEqual(['電壓']);
  });

  it('sourceUsers 列出以此位址為小數位或倍率來源的點位與用途', () => {
    expect(
      sourceUsers('m-2', data).map(({ point: item, role }) => [
        item.pointName,
        role,
      ]),
    ).toEqual([
      ['電能', '小數位來源、放大倍率來源'],
      ['電壓', '放大倍率來源'],
    ]);
    expect(sourceUsers('m-0', data)).toEqual([]);
  });

  it('addressUsage 提供位址表的使用者、佔用數與模組點位數', () => {
    const usage = addressUsage(data);
    expect(usage.usersOf('m-0')).toEqual(['PM-01｜電能']);
    expect(usage.usersOf('m-1')).toEqual(['PM-01｜電能（後續字組）']);
    expect(usage.usersOf('m-2')).toEqual([
      '電能 的小數位來源、放大倍率來源',
      '電壓 的放大倍率來源',
    ]);
    expect([usage.pointsOn('m-1'), usage.pointsOn('m-2')]).toEqual([1, 0]);
    expect([usage.boundTo('m'), usage.boundTo('other')]).toEqual([2, 0]);
    expect(usage.decodesOf('m-0').map((item) => item.format)).toEqual([
      'float32',
    ]);
    expect(usage.decodesOf('m-1')).toEqual([]);
  });

  it('pointsOnAddress 與 sourceUsers 在更換清單參考後會重新計算', () => {
    expect(pointsOnAddress('m-2', data)).toEqual([]);
    const added: EquipmentData = {
      ...data,
      points: [...data.points, point('新點位', 'm-2', { kind: 'bit' })],
    };
    expect(pointsOnAddress('m-2', added).map((item) => item.pointName)).toEqual(
      ['新點位'],
    );
    expect(
      sourceUsers('m-2', added).map(({ point: item }) => item.pointName),
    ).toEqual(['電能', '電壓']);
  });
});
