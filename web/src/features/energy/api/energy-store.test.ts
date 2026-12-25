// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { SavedVirtualMeter, VirtualMeter } from '../model/virtual-meter';
import {
  energySettingsQuery,
  saveCardOrder,
  saveVirtualMeters,
} from './energy-store';

afterEach(() => vi.unstubAllGlobals());

type Sent = { readonly method: string; readonly path: string; body?: unknown };

/** 以路徑回應的假伺服器，並記下寫入的內容。 */
function server(replies: Record<string, (body: never) => unknown>) {
  const sent: Sent[] = [];
  vi.stubGlobal('fetch', async (request: Request) => {
    const path = new URL(request.url).pathname + new URL(request.url).search;
    const entry: Sent = { method: request.method, path };
    if (request.method === 'PUT') entry.body = await request.json();
    if (request.method !== 'GET') sent.push(entry);
    const reply = replies[`${request.method} ${path}`];
    if (!reply) return Response.json({}, { status: 404 });
    const result = reply(entry.body as never);
    return result instanceof Response ? result : Response.json(result);
  });
  return sent;
}

const hvac: SavedVirtualMeter = {
  id: 'v1',
  revision: 3,
  name: '空調',
  memberIds: ['m1'],
  items: ['power', 'energy'],
};
const reads = {
  'GET /api/virtual-meters': () => [hvac],
  'GET /api/meter-card-orders/electric': () => ({
    revision: 2,
    equipmentIds: ['m2', 'm1'],
  }),
  'GET /api/meter-card-orders/water': () => ({
    revision: 0,
    equipmentIds: [],
  }),
};
const load = () => energySettingsQuery.queryFn!({} as never);

it('讀取虛擬電表與兩頁各自的順序', async () => {
  server(reads);
  expect(await load()).toEqual({
    virtualMeters: [hvac],
    orders: {
      electric: { revision: 2, equipmentIds: ['m2', 'm1'] },
      water: { revision: 0, equipmentIds: [] },
    },
  });
});

it('卡片順序只儲存該頁面並帶上修訂號', async () => {
  const sent = server({
    ...reads,
    'PUT /api/meter-card-orders/electric': () => ({
      revision: 3,
      equipmentIds: ['m1', 'm2'],
    }),
  });
  await saveCardOrder('electric', { revision: 2, equipmentIds: ['m1', 'm2'] });
  expect(sent).toEqual([
    {
      method: 'PUT',
      path: '/api/meter-card-orders/electric',
      body: { revision: 2, equipmentIds: ['m1', 'm2'] },
    },
  ]);
});

it('虛擬電表只送出有變動的：先刪除，再修改與新增', async () => {
  const kept = { ...hvac, id: 'v2', name: '電梯' };
  const removed = { ...hvac, id: 'v3', name: '插座' };
  const saved = [hvac, kept, removed];
  const echo = () => ({});
  const sent = server({
    'DELETE /api/virtual-meters/v3?revision=3': () =>
      new Response(null, { status: 204 }),
    'PUT /api/virtual-meters/v1': echo,
    'PUT /api/virtual-meters/v4': echo,
  });
  const added: VirtualMeter = {
    id: 'v4',
    name: '插座',
    memberIds: ['m1'],
  };
  await saveVirtualMeters(saved, [
    { ...hvac, revision: 1, memberIds: ['m1', 'm2'] } as VirtualMeter,
    kept,
    added,
  ]);
  expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
    'DELETE /api/virtual-meters/v3?revision=3',
    'PUT /api/virtual-meters/v1',
    'PUT /api/virtual-meters/v4',
  ]);
  expect(sent[1]!.body).toEqual({
    revision: 3,
    name: '空調',
    memberIds: ['m1', 'm2'],
    items: ['power', 'energy'],
  });
  expect(sent[2]!.body).toMatchObject({ revision: 0, items: null });
});
