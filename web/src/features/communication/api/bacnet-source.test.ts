import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ConflictError, createApiClient } from '@/shared/api';
import type { Address, BacnetDevice } from '../model/address';
import { loadBacnetState, syncBacnet } from './bacnet-source';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const device = (
  id: string,
  extra: Partial<BacnetDevice> = {},
): BacnetDevice => ({
  id,
  protocol: 'bacnetIp',
  name: `設備 ${id}`,
  host: '10.0.0.9',
  port: 47808,
  roundPauseMs: 100,
  online: true,
  ...extra,
});
const object = (
  id: string,
  moduleId: string,
  offset: number,
  note = '',
): Address => ({ id, moduleId, area: 'analogInput', offset, note });
const none = { modules: [], addresses: [] };

/** 記錄送到伺服器的請求，一律回成功。 */
function record() {
  const calls: string[] = [];
  const bodies: unknown[] = [];
  server.use(
    http.all(base + '/api/acquisition/*', async ({ request }) => {
      calls.push(
        `${request.method} ${new URL(request.url).pathname.replace('/api/acquisition', '')}`,
      );
      bodies.push(request.method === 'DELETE' ? null : await request.json());
      return request.method === 'DELETE'
        ? new HttpResponse(null, { status: 204 })
        : HttpResponse.json({});
    }),
  );
  return { calls, bodies };
}

describe('loadBacnetState', () => {
  it('讀取設備與各設備的物件，狀態取自伺服器', async () => {
    server.use(
      http.get(base + '/api/acquisition/bacnet-devices', () =>
        HttpResponse.json([
          {
            id: 'b1',
            name: '冰水主機',
            host: '10.0.0.9',
            port: 47809,
            roundPauseMs: 250,
            status: 'offline',
          },
        ]),
      ),
      http.get(base + '/api/acquisition/bacnet-devices/b1/objects', () =>
        HttpResponse.json([
          { id: 'o1', type: 'multiStateValue', instance: 3, note: '模式' },
        ]),
      ),
    );
    expect(await loadBacnetState(client)).toEqual({
      modules: [
        device('b1', {
          name: '冰水主機',
          port: 47809,
          roundPauseMs: 250,
          online: false,
          status: 'offline',
        }),
      ],
      addresses: [
        {
          id: 'o1',
          moduleId: 'b1',
          area: 'multiStateValue',
          offset: 3,
          note: '模式',
        },
      ],
    });
  });
});

describe('syncBacnet', () => {
  it('先新增設備再新增物件，使用前端產生的識別碼，每批最多 500 個', async () => {
    const { calls, bodies } = record();
    await syncBacnet(
      none,
      {
        modules: [device('b1')],
        addresses: Array.from({ length: 501 }, (_, index) =>
          object(`o${index}`, 'b1', index, index === 0 ? '出水' : ''),
        ),
      },
      client,
    );
    expect(calls).toEqual([
      'POST /bacnet-devices',
      'POST /bacnet-devices/b1/objects',
      'POST /bacnet-devices/b1/objects',
    ]);
    expect(bodies[0]).toEqual({
      id: 'b1',
      name: '設備 b1',
      host: '10.0.0.9',
      port: 47808,
      roundPauseMs: 100,
    });
    const { objects } = bodies[1] as { objects: unknown[] };
    expect(objects).toHaveLength(500);
    expect(objects[0]).toEqual({
      id: 'o0',
      type: 'analogInput',
      instance: 0,
      note: '出水',
    });
  });

  it('只送出有變動的設備與備註', async () => {
    const { calls, bodies } = record();
    const before = {
      modules: [device('b1'), device('b2')],
      addresses: [object('o1', 'b1', 1), object('o2', 'b1', 2)],
    };
    await syncBacnet(
      before,
      {
        modules: [device('b1', { host: '10.0.0.8' }), device('b2')],
        addresses: [object('o1', 'b1', 1, '出水'), object('o2', 'b1', 2)],
      },
      client,
    );
    expect(calls).toEqual([
      'PUT /bacnet-devices/b1',
      'PATCH /bacnet-objects/o1',
    ]);
    expect(bodies[1]).toEqual({ note: '出水' });
  });

  it('刪除設備時不逐一刪除它的物件', async () => {
    const { calls } = record();
    await syncBacnet(
      {
        modules: [device('b1'), device('b2')],
        addresses: [object('o1', 'b1', 1), object('o2', 'b2', 1)],
      },
      { modules: [device('b2')], addresses: [] },
      client,
    );
    expect(calls).toEqual([
      'DELETE /bacnet-objects/o2',
      'DELETE /bacnet-devices/b1',
    ]);
  });

  it('不處理 Modbus 的模組與位址', async () => {
    const { calls } = record();
    await syncBacnet(
      none,
      {
        modules: [
          { id: 'm', connectionId: 'c', name: 'IO', unitId: 1, online: true },
        ],
        addresses: [
          { id: 'a', moduleId: 'm', area: 'coil', offset: 0, note: '' },
        ],
      },
      client,
    );
    expect(calls).toEqual([]);
  });

  it('伺服器拒絕時丟出錯誤，後面的步驟不再送出', async () => {
    server.use(
      http.post(base + '/api/acquisition/bacnet-devices', () =>
        HttpResponse.json(
          { code: 'duplicateEndpoint', detail: '已被「甲」使用' },
          { status: 409 },
        ),
      ),
    );
    await expect(
      syncBacnet(
        none,
        { modules: [device('b1')], addresses: [object('o1', 'b1', 1)] },
        client,
      ),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
