import { expect, test } from 'vitest';
import { toReadingChanges, toScreenSnapshot } from './screen-source';
import { displayValue } from '../model/simulation';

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

test('快照帶出各點位讀值的版本', () => {
  const { versions } = toScreenSnapshot({
    ...body,
    samples: [
      { pointId: 'switch', value: 1, quality: 'good', version: 'v2' },
      { pointId: 'status', value: null, quality: 'noData', version: null },
    ],
  });
  expect(versions).toEqual({ switch: 'v2' });
});

test('推送的讀值依點位換算：反向點位換回原始值、品質不正常為離線、不認得的點位略過', () => {
  const { points } = toScreenSnapshot(body);
  expect(
    toReadingChanges(
      [
        {
          pointId: 'switch',
          value: 0,
          quality: 'good',
          sampledAt: 't',
          version: 'v1',
        },
        {
          pointId: 'status',
          value: 1,
          quality: 'good',
          sampledAt: 't',
          version: 'v1',
        },
        {
          pointId: 'missing',
          value: 1,
          quality: 'good',
          sampledAt: 't',
          version: 'v1',
        },
        {
          pointId: 'status',
          value: null,
          quality: 'communicationLost',
          sampledAt: 't',
          version: 'v2',
        },
      ],
      points,
    ),
  ).toEqual([
    { pointId: 'switch', value: 0, online: true, version: 'v1' },
    { pointId: 'status', value: 0, online: true, version: 'v1' },
    { pointId: 'status', value: undefined, online: false, version: 'v2' },
  ]);
});

test('品質為已停用的點位列入停用清單，也視為離線', () => {
  const { disabled, offline, readings } = toScreenSnapshot({
    ...body,
    samples: [
      { pointId: 'switch', value: null, quality: 'disabled' },
      { pointId: 'status', value: null, quality: 'communicationLost' },
    ],
  });
  expect(disabled).toEqual(['switch']);
  expect(offline).toEqual(['switch', 'status']);
  expect(readings).toEqual({});
});

test('推送的已停用讀值標示 disabled 且沒有讀值', () => {
  const { points } = toScreenSnapshot(body);
  expect(
    toReadingChanges(
      [
        {
          pointId: 'switch',
          value: null,
          quality: 'disabled',
          sampledAt: 't',
          version: 'v1',
        },
      ],
      points,
    ),
  ).toEqual([
    {
      pointId: 'switch',
      value: undefined,
      online: false,
      disabled: true,
      version: 'v1',
    },
  ]);
});

test('快照的警報開關狀態以點位為鍵，空值欄位省略', () => {
  const snapshot = toScreenSnapshot({
    equipment: [],
    samples: [],
    arming: [
      {
        pointId: 'ir',
        armed: false,
        source: 'schedule',
        changedAt: '2026-12-24T00:00:00+00:00',
        next: { armed: true, at: '2026-12-24T10:00:00+00:00' },
      },
      {
        pointId: 'glass',
        armed: true,
        source: null,
        changedAt: null,
        next: null,
      },
    ],
  });
  expect(snapshot.arming).toStrictEqual({
    ir: {
      armed: false,
      source: 'schedule',
      changedAt: '2026-12-24T00:00:00+00:00',
      next: { armed: true, at: '2026-12-24T10:00:00+00:00' },
    },
    glass: { armed: true },
  });
});

test('雙位元組合的讀值與推送換算為組合位元字串，卡片才對得到狀態文字', () => {
  const snapshot = toScreenSnapshot({
    ...body,
    equipment: [
      {
        ...body.equipment[0],
        points: [
          {
            id: 'ats',
            name: 'ATS 回授',
            addressId: null,
            decode: { mode: 'bitCombo', bitCount: 2 },
            states: [
              { code: 2, text: '台電供電' },
              { code: 1, text: '發電機供電' },
            ],
          },
        ],
      },
    ],
    samples: [{ pointId: 'ats', value: 1, quality: 'good' }],
  });
  expect(snapshot.readings).toEqual({ ats: '01' });
  expect(displayValue(snapshot.points[0], snapshot.readings.ats)).toBe(
    '發電機供電',
  );
  expect(
    toReadingChanges(
      [
        {
          pointId: 'ats',
          value: 2,
          quality: 'good',
          sampledAt: 't',
          version: 'v1',
        },
      ],
      snapshot.points,
    )[0].value,
  ).toBe('10');
});

test('監控畫面沒有位元位址時，依伺服器給的位元數換算組合位元', () => {
  const snapshot = toScreenSnapshot({
    ...body,
    equipment: [
      {
        ...body.equipment[0],
        points: [
          {
            id: 'floor',
            name: '樓層',
            addressId: null,
            decode: { mode: 'bitCombo', bitCount: 4 },
            states: [{ code: 2, text: '2F' }],
          },
        ],
      },
    ],
    samples: [{ pointId: 'floor', value: 2, quality: 'good' }],
  });
  expect(snapshot.readings).toEqual({ floor: '0010' });
  expect(displayValue(snapshot.points[0], snapshot.readings.floor)).toBe('2F');
});

const floorBody = {
  ...body,
  equipment: [
    {
      ...body.equipment[0],
      points: [
        {
          id: 'floor',
          name: '樓層',
          addressId: null,
          decode: { mode: 'bitCombo', bitCount: 4 },
          states: [{ code: 2, text: '2F' }],
        },
      ],
    },
  ],
};
const sample = {
  pointId: 'floor',
  value: null,
  sampledAt: 't',
  version: 'v1',
};

test('未定義組合沿用伺服器給的組合位元，不算離線；品質不良仍為離線', () => {
  const undefinedCombo = toScreenSnapshot({
    ...floorBody,
    samples: [{ ...sample, quality: 'indeterminate', bits: '0110' }],
  });
  expect(undefinedCombo.readings).toEqual({ floor: '0110' });
  expect(undefinedCombo.offline).toEqual([]);

  const badSource = toScreenSnapshot({
    ...floorBody,
    samples: [{ ...sample, quality: 'indeterminate', bits: null }],
  });
  expect(badSource.readings).toEqual({});
  expect(badSource.offline).toEqual(['floor']);

  const { points } = undefinedCombo;
  expect(
    toReadingChanges(
      [{ ...sample, quality: 'indeterminate', bits: '0111' }],
      points,
    )[0],
  ).toMatchObject({ value: '0111', online: true });
  expect(
    toReadingChanges([{ ...sample, quality: 'communicationLost' }], points)[0],
  ).toMatchObject({ value: undefined, online: false });
});

test('快照帶出本頁另外放置的設備與點位；沒有欄位時為空', () => {
  const snapshot = toScreenSnapshot({
    equipment: [],
    samples: [],
    placedEquipmentIds: ['e1'],
    placedPointIds: ['p1'],
  });
  expect(snapshot.placedEquipmentIds).toEqual(['e1']);
  expect(snapshot.placedPointIds).toEqual(['p1']);
  expect(
    toScreenSnapshot({ equipment: [], samples: [] }).placedPointIds,
  ).toEqual([]);
});
