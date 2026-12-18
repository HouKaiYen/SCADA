import { expect, test } from 'vitest';
import { toScreenSnapshot } from './screen-source';

const body = {
  screen: 'page:lighting:p1',
  equipment: [
    {
      id: 'e1',
      name: '123',
      subsystemId: 'lighting',
      pageId: 'p1',
      icon: 'light',
      showBesidePlan: true,
      firePanel: false,
      runPointId: 'status',
      cardRows: [['status']],
      points: [
        {
          id: 'switch',
          name: '開關控制',
          addressId: null,
          writable: true,
          decode: { mode: 'direct', invert: false },
          offText: '關',
          onText: '開',
        },
        {
          id: 'status',
          name: '開關狀態',
          addressId: null,
          decode: { mode: 'direct', invert: true },
          offText: '關',
          onText: '開',
        },
      ],
    },
  ],
  samples: [
    { pointId: 'switch', value: 1, quality: 'good' },
    { pointId: 'status', value: 1, quality: 'good' },
    { pointId: 'missing', value: 5, quality: 'good' },
  ],
};

test('設備與點位沒有通訊位址，讀值依點位對應', () => {
  const { equipment, points, readings } = toScreenSnapshot(body);
  expect(equipment).toEqual([
    {
      id: 'e1',
      name: '123',
      subsystemId: 'lighting',
      pageId: 'p1',
      icon: 'light',
      runPointId: 'status',
      cardRows: [['status']],
      pinned: true,
    },
  ]);
  expect(
    points.map(({ id, addressId, equipmentId }) => [
      id,
      addressId,
      equipmentId,
    ]),
  ).toEqual([
    ['switch', '', 'e1'],
    ['status', '', 'e1'],
  ]);
  expect(points[0].writable).toBe(true);
  expect(Object.keys(readings)).toEqual(['switch', 'status']);
});

test('訊號反向的數位點位把邏輯值換回原始值，其他維持原值', () => {
  const { readings } = toScreenSnapshot(body);
  expect(readings.switch).toBe(1);
  expect(readings.status).toBe(0);
});

test('沒有讀值或讀值為空的點位不列入', () => {
  const { readings } = toScreenSnapshot({
    ...body,
    samples: [{ pointId: 'switch', value: null, quality: 'communicationLost' }],
  });
  expect(readings).toEqual({});
});
