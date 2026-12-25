// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { equipmentQuery } from '@/features/equipment';
import { EnergyEditor } from './EnergyEditor';

const point = {
  id: 'flow',
  name: '瞬間流量',
  unit: 'm³/h',
  addressId: 'a',
  decode: { mode: 'registers', format: 'uint16' },
};
const meter = { id: 'w', name: '總水表', subsystemId: 'energy', pageId: null };
const server = setupServer(
  http.get('*/api/equipment', () =>
    HttpResponse.json([{ ...meter, revision: 1 }]),
  ),
  http.get('*/api/equipment/w/points', () =>
    HttpResponse.json({ revision: 1, points: [point] }),
  ),
  http.get('*/api/meters', () =>
    HttpResponse.json([
      {
        equipmentId: 'w',
        revision: 1,
        kind: 'water',
        moduleId: null,
        items: ['flow'],
        display: null,
        points: [{ pointId: 'flow', item: 'flow' }],
      },
    ]),
  ),
  http.get('*/api/meter-card-orders/:kind', () =>
    HttpResponse.json({ revision: 0, equipmentIds: [] }),
  ),
  http.get('*/api/virtual-meters', () => HttpResponse.json([])),
  http.get('*/api/meter-sampling-defaults', () =>
    HttpResponse.json({ revision: 0, periodSec: 60, changeBy: 0 }),
  ),
  http.get('*/api/screens/:screen/snapshot', () =>
    HttpResponse.json({
      equipment: [{ ...meter, points: [point] }],
      samples: [
        {
          pointId: 'flow',
          value: 12,
          quality: 'good',
          version: '2026-12-25T06:00:01.000000Z',
        },
      ],
      arming: [],
    }),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(cleanup);
afterAll(() => server.close());

it('工程區卡片顯示伺服器的即時讀值', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'engineer',
    canEngineer: true,
  } as never);
  await client.fetchQuery(equipmentQuery);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <EnergyEditor kind="water" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByText('總水表')).toBeTruthy();
  expect(await screen.findByText('12.0')).toBeTruthy();
});
