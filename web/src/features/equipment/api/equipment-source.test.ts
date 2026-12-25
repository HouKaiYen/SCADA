import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ConflictError, createApiClient } from '@/shared/api';
import { emptyAlarm, type Equipment, type Point } from '../model/equipment';
import {
  loadEquipmentState,
  PlacementsRejectedError,
  PointsRejectedError,
  syncEquipment,
} from './equipment-source';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const equipment = (id: string, extra: Partial<Equipment> = {}): Equipment => ({
  id,
  name: `設備 ${id}`,
  subsystemId: 'hvac',
  pageId: 'page-1',
  ...extra,
});
const point = (
  id: string,
  equipmentId: string,
  extra: Partial<Point> = {},
): Point => ({
  id,
  addressId: `a-${id}`,
  equipmentId,
  pointName: `點位 ${id}`,
  writable: false,
  decode: { kind: 'bit' },
  offText: '停止',
  onText: '運轉',
  unit: '',
  alarm: emptyAlarm,
  ...extra,
});

/** 記錄請求並依序回傳修訂號 revision + 1。 */
function record(revisions: Record<string, number> = {}) {
  const calls: string[] = [];
  const bodies: Record<string, unknown>[] = [];
  server.use(
    http.all(base + '/api/equipment*', async ({ request }) => {
      const path =
        new URL(request.url).pathname.replace('/api/equipment', '') || '/';
      calls.push(`${request.method} ${path}`);
      const body =
        request.method === 'DELETE'
          ? {}
          : ((await request.json()) as Record<string, unknown>);
      bodies.push(body);
      if (request.method === 'DELETE')
        return new HttpResponse(null, { status: 204 });
      const id = path.split('/')[1];
      const next = Number(body.revision ?? 0) + 1;
      if (id) revisions[id] = next;
      return HttpResponse.json({ revision: next });
    }),
  );
  return { calls, bodies };
}

describe('loadEquipmentState', () => {
  it('讀取設備與各設備的點位、運轉點位、卡片排列與修訂號；能源設備沒有頁面', async () => {
    server.use(
      http.get(base + '/api/equipment', () =>
        HttpResponse.json([
          {
            id: 'e1',
            name: 'AHU-01',
            subsystemId: 'hvac',
            pageId: 'pg',
            icon: 'fan',
            showBesidePlan: true,
            firePanel: false,
            revision: 4,
            pointCount: 1,
          },
          {
            id: 'e2',
            name: 'B1 電表',
            subsystemId: 'energy',
            pageId: null,
            icon: null,
            showBesidePlan: false,
            firePanel: false,
            revision: 0,
            pointCount: 0,
          },
        ]),
      ),
      http.get(base + '/api/equipment/e1/points', () =>
        HttpResponse.json({
          equipmentId: 'e1',
          revision: 4,
          runPointId: 'p1',
          cardRows: [['p1']],
          points: [
            {
              id: 'p1',
              name: '運轉',
              addressId: 'a1',
              decode: { mode: 'direct', invert: false },
              offText: '停止',
              onText: '運轉',
              unit: '',
              writable: true,
              states: [],
              alarm: null,
            },
          ],
        }),
      ),
      http.get(base + '/api/meters', () => HttpResponse.json([])),
      http.get(base + '/api/equipment/e2/points', () =>
        HttpResponse.json({
          equipmentId: 'e2',
          revision: 0,
          runPointId: null,
          cardRows: [],
          points: [],
        }),
      ),
    );
    const state = await loadEquipmentState(client);
    expect(state.revisions).toEqual({ e1: 4, e2: 0 });
    expect(state.equipment[0]).toEqual({
      id: 'e1',
      name: 'AHU-01',
      subsystemId: 'hvac',
      pageId: 'pg',
      icon: 'fan',
      runPointId: 'p1',
      cardRows: [['p1']],
      pinned: true,
    });
    expect(state.equipment[1]).toEqual({
      id: 'e2',
      name: 'B1 電表',
      subsystemId: 'energy',
      pageId: '',
    });
    expect(state.points).toHaveLength(1);
    expect(state.points[0]).toMatchObject({
      id: 'p1',
      equipmentId: 'e1',
      pointName: '運轉',
      writable: true,
      decode: { kind: 'bit' },
    });
  });
});

describe('syncEquipment', () => {
  const none = { equipment: [], points: [] };

  it('新增設備先建立設備再送出點位；沒有點位的設備只建立設備', async () => {
    const { calls, bodies } = record();
    await syncEquipment(
      none,
      {
        equipment: [equipment('e1', { runPointId: 'p1' }), equipment('e2')],
        points: [point('p1', 'e1')],
      },
      {},
      client,
    );
    expect(calls).toEqual(['POST /', 'PUT /e1/points', 'POST /']);
    expect(bodies[0]).toMatchObject({
      id: 'e1',
      name: '設備 e1',
      subsystemId: 'hvac',
      pageId: 'page-1',
    });
    expect(bodies[1]).toMatchObject({ revision: 0, runPointId: 'p1' });
    expect(
      (bodies[1].points as { id: string }[]).map((item) => item.id),
    ).toEqual(['p1']);
  });

  it('設備資料與點位都改時，點位以設備修改後的修訂號接續', async () => {
    const { calls, bodies } = record();
    const before = {
      equipment: [equipment('e1')],
      points: [point('p1', 'e1')],
    };
    await syncEquipment(
      before,
      {
        equipment: [equipment('e1', { name: '改名' })],
        points: [point('p1', 'e1', { unit: '℃' })],
      },
      { e1: 5 },
      client,
    );
    expect(calls).toEqual(['PUT /e1', 'PUT /e1/points']);
    expect(bodies[0]).toMatchObject({ revision: 5, name: '改名' });
    expect(bodies[1]).toMatchObject({ revision: 6 });
  });

  it('只改點位時不更新設備；沒有變動時不送出任何請求', async () => {
    const { calls } = record();
    const same = { equipment: [equipment('e1')], points: [point('p1', 'e1')] };
    await syncEquipment(same, same, { e1: 1 }, client);
    expect(calls).toEqual([]);
    await syncEquipment(
      same,
      { ...same, points: [point('p1', 'e1', { pointName: '改名' })] },
      { e1: 1 },
      client,
    );
    expect(calls).toEqual(['PUT /e1/points']);
  });

  it('刪除設備先於新增與修改', async () => {
    const { calls } = record();
    await syncEquipment(
      { equipment: [equipment('e1'), equipment('e2')], points: [] },
      { equipment: [equipment('e2'), equipment('e3')], points: [] },
      { e2: 0 },
      client,
    );
    expect(calls).toEqual(['DELETE /e1', 'POST /']);
  });

  it('能源管理設備以空的頁面送出為 null', async () => {
    const { bodies } = record();
    await syncEquipment(
      none,
      {
        equipment: [equipment('m1', { subsystemId: 'energy', pageId: '' })],
        points: [],
      },
      {},
      client,
    );
    expect(bodies[0]).toMatchObject({ subsystemId: 'energy', pageId: null });
  });

  it('後端尚不支援的點位（BACnet 類比物件）丟出說明，不送出該設備的點位', async () => {
    const { calls } = record();
    await expect(
      syncEquipment(
        none,
        {
          equipment: [equipment('e1')],
          points: [
            point('p1', 'e1', { decode: { kind: 'analog', decimals: 1 } }),
          ],
        },
        {},
        client,
      ),
    ).rejects.toThrow('BACnet 類比物件');
    expect(calls).toEqual(['POST /']);
  });

  it('修訂號衝突（409）丟出 ConflictError', async () => {
    server.use(
      http.put(base + '/api/equipment/e1/points', () =>
        HttpResponse.json(
          { code: 'revisionConflict', detail: '資料已被其他人更新' },
          { status: 409 },
        ),
      ),
    );
    const before = {
      equipment: [equipment('e1')],
      points: [point('p1', 'e1')],
    };
    await expect(
      syncEquipment(
        before,
        { ...before, points: [point('p1', 'e1', { unit: 'x' })] },
        { e1: 1 },
        client,
      ),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('點位驗證錯誤（400）對應回該設備的點位與欄位，其他錯誤對應到設備', async () => {
    server.use(
      http.put(base + '/api/equipment/e1/points', () =>
        HttpResponse.json(
          {
            errors: {
              'points[1].addressId': ['位址已被「冰水主機」的「運轉」使用'],
              'points[0]': ['點位內容不完整'],
              runPointId: ['運轉點位不在此設備'],
            },
          },
          {
            status: 400,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        ),
      ),
    );
    const before = {
      equipment: [equipment('e1')],
      points: [point('p1', 'e1'), point('p2', 'e1')],
    };
    const error = await syncEquipment(
      before,
      {
        ...before,
        points: [point('p1', 'e1'), point('p2', 'e1', { unit: 'x' })],
      },
      { e1: 1 },
      client,
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PointsRejectedError);
    expect((error as PointsRejectedError).problems).toEqual([
      {
        equipmentId: 'e1',
        pointId: 'p2',
        field: 'addressId',
        message: '位址已被「冰水主機」的「運轉」使用',
      },
      { equipmentId: 'e1', pointId: 'p1', message: '點位內容不完整' },
      {
        equipmentId: 'e1',
        field: 'runPointId',
        message: '運轉點位不在此設備',
      },
    ]);
  });
});

describe('另外出現的平面圖頁（placements）', () => {
  const at = { subsystemId: 'water', pageId: 'page-2' };

  it('讀取設備與點位清單帶回的 placements', async () => {
    server.use(
      http.get(base + '/api/equipment', () =>
        HttpResponse.json([
          {
            id: 'e1',
            name: '泵',
            subsystemId: 'fire',
            pageId: 'page-1',
            revision: 1,
            placements: [at],
          },
        ]),
      ),
      http.get(base + '/api/equipment/e1/points', () =>
        HttpResponse.json({
          revision: 1,
          points: [
            { id: 'p1', name: '故障', decode: {}, placements: [at] },
            { id: 'p2', name: '運轉', decode: {}, placements: [] },
          ],
        }),
      ),
    );
    const state = await loadEquipmentState(client);
    expect(state.equipment[0].placements).toEqual([at]);
    expect(state.points.map((item) => item.placements)).toEqual([
      [at],
      undefined,
    ]);
  });

  it('只改出現頁面時整份送到 placements，不動設備與點位', async () => {
    const { calls, bodies } = record();
    const before = {
      equipment: [equipment('e1')],
      points: [point('p1', 'e1', { placements: [at] })],
    };
    await syncEquipment(
      before,
      {
        equipment: [equipment('e1', { placements: [at] })],
        points: [point('p1', 'e1')],
      },
      { e1: 3 },
      client,
    );
    expect(calls).toEqual([
      'PUT /e1/placements',
      'PUT /e1/points/p1/placements',
    ]);
    expect(bodies).toEqual([{ placements: [at] }, { placements: [] }]);
  });

  it('新點位先送點位內容，再送它的出現頁面', async () => {
    const { calls } = record();
    await syncEquipment(
      { equipment: [equipment('e1')], points: [] },
      {
        equipment: [equipment('e1')],
        points: [point('p1', 'e1', { placements: [at] })],
      },
      { e1: 3 },
      client,
    );
    expect(calls).toEqual(['PUT /e1/points', 'PUT /e1/points/p1/placements']);
  });

  it('placements 被拒絕時丟出伺服器說明', async () => {
    server.use(
      http.put(base + '/api/equipment/e1/placements', () =>
        HttpResponse.json(
          { errors: { placements: ['這個頁面不能放置設備'] } },
          { status: 400 },
        ),
      ),
    );
    await expect(
      syncEquipment(
        { equipment: [equipment('e1')], points: [] },
        { equipment: [equipment('e1', { placements: [at] })], points: [] },
        { e1: 3 },
        client,
      ),
    ).rejects.toThrow(PlacementsRejectedError);
  });
});
