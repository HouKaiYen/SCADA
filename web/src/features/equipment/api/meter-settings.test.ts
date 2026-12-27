import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { ConflictError, createApiClient } from '@/shared/api';
import { emptyAlarm } from '../model/point-draft';
import { type Equipment, type Point } from '../model/equipment';
import { loadEquipmentState, syncEquipment } from './equipment-source';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const meter: Equipment = {
  id: 'm1',
  name: 'B1 總電表',
  subsystemId: 'energy',
  pageId: '',
  meter: { kind: 'electric', moduleId: 'io', items: ['power', 'energy'] },
};
const power: Point = {
  id: 'p1',
  addressId: 'a1',
  equipmentId: 'm1',
  pointName: '功率',
  writable: false,
  decode: { kind: 'bit' },
  offText: '停止',
  onText: '運轉',
  unit: 'kW',
  alarm: emptyAlarm,
  meterItem: 'power',
};

/** 記錄送出的請求；電表設定回傳 meterStatus。 */
function record(meterStatus = 200) {
  const calls: string[] = [];
  const bodies: unknown[] = [];
  server.use(
    http.all(base + '/api/*', async ({ request }) => {
      calls.push(`${request.method} ${new URL(request.url).pathname}`);
      bodies.push(await request.json().catch(() => undefined));
      return calls.at(-1)!.includes('/api/meters/')
        ? HttpResponse.json({ revision: 1 }, { status: meterStatus })
        : HttpResponse.json({ revision: 1 });
    }),
  );
  return { calls, bodies };
}

const serve = (subsystemId: string, meters?: unknown[]) =>
  server.use(
    http.get(base + '/api/equipment', () =>
      HttpResponse.json([
        { id: 'm1', name: 'B1 總電表', subsystemId, pageId: null, revision: 2 },
      ]),
    ),
    http.get(base + '/api/equipment/points', () =>
      HttpResponse.json([
        {
          equipmentId: 'm1',
          revision: 2,
          points: [
            {
              id: 'p1',
              name: '功率',
              addressId: 'a1',
              decode: { mode: 'direct' },
            },
          ],
        },
      ]),
    ),
    ...(meters
      ? [http.get(base + '/api/meters', () => HttpResponse.json(meters))]
      : []),
  );
const view = {
  equipmentId: 'm1',
  name: 'B1 總電表',
  revision: 3,
  kind: 'water',
  moduleId: null,
  items: null,
  display: ['flow'],
  points: [{ pointId: 'p1', item: 'flow' }],
};

it('讀取設備時併入伺服器的電表設定、量測項目與修訂號', async () => {
  serve('energy', [view]);
  const state = await loadEquipmentState(client);
  expect(state.equipment[0].meter).toEqual({
    kind: 'water',
    moduleId: '',
    display: ['flow'],
  });
  expect(state.points[0].meterItem).toBe('flow');
  expect(state.meterRevisions).toEqual({ m1: 3 });
});

it('尚未設定過的表不帶設定，畫面依預設顯示', async () => {
  serve('energy', [{ ...view, revision: 0, points: [], display: null }]);
  expect((await loadEquipmentState(client)).equipment[0].meter).toBeUndefined();
});

it('沒有能源設備時不讀取電表設定', async () => {
  serve('hvac');
  expect((await loadEquipmentState(client)).equipment).toHaveLength(1);
});

it('新增電表：設備與點位存入後才送電表設定', async () => {
  const { calls, bodies } = record();
  await syncEquipment(
    { equipment: [], points: [] },
    { equipment: [meter], points: [power] },
    {},
    client,
  );
  expect(calls).toEqual([
    'POST /api/equipment',
    'PUT /api/equipment/m1/points',
    'PUT /api/meters/m1',
  ]);
  expect(bodies[2]).toEqual({
    revision: 0,
    kind: 'electric',
    moduleId: 'io',
    items: ['power', 'energy'],
    display: null,
    points: [{ pointId: 'p1', item: 'power' }],
  });
});

it('只改電表設定時只送設定並帶回修訂號；沒有變動不送', async () => {
  const { calls, bodies } = record();
  const before = {
    equipment: [meter],
    points: [power],
    meterRevisions: { m1: 5 },
  };
  await syncEquipment(before, before, { m1: 2 }, client);
  expect(calls).toEqual([]);
  const shown = {
    ...meter,
    meter: { ...meter.meter!, display: ['power'] as const },
  };
  await syncEquipment(
    before,
    { equipment: [shown], points: [power] },
    { m1: 2 },
    client,
  );
  expect(calls).toEqual(['PUT /api/meters/m1']);
  expect(bodies[0]).toMatchObject({ revision: 5, display: ['power'] });
});

it('改到其他子系統的設備不再送電表設定', async () => {
  const { calls } = record();
  await syncEquipment(
    { equipment: [meter], points: [power], meterRevisions: { m1: 5 } },
    { equipment: [{ ...meter, subsystemId: 'hvac' }], points: [power] },
    { m1: 2 },
    client,
  );
  expect(calls).toEqual(['PUT /api/equipment/m1']);
});

it('電表設定已被他人更新時丟出 ConflictError', async () => {
  record(409);
  await expect(
    syncEquipment(
      { equipment: [], points: [] },
      { equipment: [meter], points: [] },
      {},
      client,
    ),
  ).rejects.toBeInstanceOf(ConflictError);
});
