import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ConflictError, createApiClient } from '@/shared/api';
import type { Address, CommunicationModule } from '../model/address';
import type { ModbusTcpConnection } from '../model/communication';
import { loadModbusState, syncModbus } from './communication-source';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const tcp = (id: string, host: string): ModbusTcpConnection => ({
  id,
  transport: 'tcp',
  host,
  port: 502,
  timeoutMs: 1000,
  retries: 1,
  devices: [],
});
const module = (
  id: string,
  connectionId: string,
  unitId = 1,
): CommunicationModule => ({
  id,
  connectionId,
  name: `模組 ${id}`,
  unitId,
  online: true,
});
const address = (
  id: string,
  moduleId: string,
  offset: number,
  note = '',
): Address => ({
  id,
  moduleId,
  area: 'holdingRegister',
  offset,
  note,
});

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

describe('loadModbusState', () => {
  it('讀取連線、模組與各模組的位址，模組狀態對應通訊狀態', async () => {
    server.use(
      http.get(base + '/api/acquisition/connections', () =>
        HttpResponse.json([
          {
            id: 'c1',
            transport: 'tcp',
            host: '192.168.10.20',
            port: 502,
            timeoutMs: 2500,
            retries: 0,
            status: 'partial',
            modules: [
              {
                id: 'm1',
                name: '電表',
                unitId: 10,
                addressCount: 1,
                usedCount: 1,
                status: 'offline',
              },
              {
                id: 'm2',
                name: 'IO',
                unitId: 1,
                addressCount: 0,
                usedCount: 0,
                status: 'noData',
              },
            ],
          },
        ]),
      ),
      http.get(base + '/api/acquisition/modules/m1/addresses', () =>
        HttpResponse.json([
          {
            id: 'a1',
            moduleId: 'm1',
            area: 'holdingRegister',
            offset: 0,
            ref: '40001',
            note: '電壓',
            enabled: false,
          },
        ]),
      ),
      http.get(base + '/api/acquisition/modules/m2/addresses', () =>
        HttpResponse.json([]),
      ),
    );
    const state = await loadModbusState(client);
    expect(state.connections[0]).toMatchObject({
      id: 'c1',
      host: '192.168.10.20',
      timeoutMs: 2500,
      retries: 0,
    });
    expect(
      state.modules.map(({ id, online, status }) => [id, online, status]),
    ).toEqual([
      ['m1', false, 'offline'],
      ['m2', true, 'noData'],
    ]);
    expect(state.addresses).toEqual([
      {
        id: 'a1',
        moduleId: 'm1',
        area: 'holdingRegister',
        offset: 0,
        note: '電壓',
      },
    ]);
  });
});

describe('syncModbus', () => {
  it('新增依連線、模組、位址的順序送出，並使用前端產生的識別碼', async () => {
    const { calls, bodies } = record();
    await syncModbus(
      { connections: [], data: { modules: [], addresses: [] } },
      {
        connections: [tcp('c1', '10.0.0.1')],
        data: {
          modules: [module('m1', 'c1')],
          addresses: [address('a1', 'm1', 0, '電壓'), address('a2', 'm1', 1)],
        },
      },
      client,
    );
    expect(calls).toEqual([
      'POST /connections',
      'POST /connections/c1/modules',
      'POST /modules/m1/addresses',
    ]);
    expect(bodies[0]).toMatchObject({ id: 'c1', host: '10.0.0.1', port: 502 });
    expect(bodies[1]).toEqual({ id: 'm1', name: '模組 m1', unitId: 1 });
    expect(bodies[2]).toEqual({
      rows: [
        { id: 'a1', address: '40001', note: '電壓' },
        { id: 'a2', address: '40002', note: '' },
      ],
    });
  });

  it('刪除依位址、模組、連線的順序，刪除模組不再逐一刪除它的位址', async () => {
    const { calls } = record();
    await syncModbus(
      {
        connections: [tcp('c1', '10.0.0.1'), tcp('c2', '10.0.0.2')],
        data: {
          modules: [module('m1', 'c1'), module('m2', 'c2')],
          addresses: [
            address('a1', 'm1', 0),
            address('a2', 'm2', 0),
            address('a3', 'm2', 1),
          ],
        },
      },
      {
        connections: [tcp('c1', '10.0.0.1')],
        data: {
          modules: [module('m1', 'c1')],
          addresses: [address('a1', 'm1', 0)],
        },
      },
      client,
    );
    expect(calls).toEqual(['DELETE /modules/m2', 'DELETE /connections/c2']);
  });

  it('只送出有變動的連線、模組與備註', async () => {
    const { calls, bodies } = record();
    const before = {
      connections: [tcp('c1', '10.0.0.1')],
      data: {
        modules: [module('m1', 'c1', 1)],
        addresses: [address('a1', 'm1', 0)],
      },
    };
    await syncModbus(before, before, client);
    expect(calls).toEqual([]);
    await syncModbus(
      before,
      {
        connections: [{ ...tcp('c1', '10.0.0.1'), port: 503 }],
        data: {
          modules: [module('m1', 'c1', 5)],
          addresses: [address('a1', 'm1', 0, '備註')],
        },
      },
      client,
    );
    expect(calls).toEqual([
      'PUT /connections/c1',
      'PUT /modules/m1',
      'PATCH /addresses/a1',
    ]);
    expect(bodies[2]).toEqual({ note: '備註' });
  });

  it('只改一次讀取的數量也會送出；清空代表改回預設值', async () => {
    const { calls, bodies } = record();
    const state = (registerBlock?: number) => ({
      connections: [tcp('c1', '10.0.0.1')],
      data: {
        modules: [{ ...module('m1', 'c1'), registerBlock }],
        addresses: [],
      },
    });
    await syncModbus(state(), state(1), client);
    await syncModbus(state(1), state(), client);
    expect(calls).toEqual(['PUT /modules/m1', 'PUT /modules/m1']);
    expect(bodies).toEqual([
      { name: '模組 m1', unitId: 1, registerBlock: 1 },
      { name: '模組 m1', unitId: 1 },
    ]);
  });

  it('不處理 BACnet 的設備與物件', async () => {
    const { calls } = record();
    await syncModbus(
      { connections: [], data: { modules: [], addresses: [] } },
      {
        connections: [],
        data: {
          modules: [
            {
              id: 'b1',
              protocol: 'bacnetIp',
              name: 'CH',
              host: '10.0.0.9',
              port: 47808,
              online: true,
            },
          ],
          addresses: [
            {
              id: 'o1',
              moduleId: 'b1',
              area: 'analogInput',
              offset: 1,
              note: '',
            },
          ],
        },
      },
      client,
    );
    expect(calls).toEqual([]);
  });

  it('伺服器拒絕時丟出對應的錯誤，後面的步驟不再送出', async () => {
    server.use(
      http.post(base + '/api/acquisition/connections', () =>
        HttpResponse.json(
          {
            code: 'duplicateConnection',
            detail: '10.0.0.1:502 已被其他連線使用',
          },
          { status: 409 },
        ),
      ),
    );
    await expect(
      syncModbus(
        { connections: [], data: { modules: [], addresses: [] } },
        {
          connections: [tcp('c1', '10.0.0.1')],
          data: { modules: [module('m1', 'c1')], addresses: [] },
        },
        client,
      ),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
