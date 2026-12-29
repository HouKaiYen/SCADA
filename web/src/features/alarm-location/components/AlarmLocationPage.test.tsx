// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { siteQuery } from '@/features/site';
import { AlarmLocationPage } from './AlarmLocationPage';

const fault = {
  id: 'fault',
  name: '故障',
  unit: '',
  decode: { mode: 'direct' },
};
const server = setupServer(
  http.get('*/api/site/configuration', () =>
    HttpResponse.json({
      revision: 1,
      plans: [{ id: 'plan4', name: '4F', width: 800, height: 600 }],
      pages: [
        { id: 'p3', name: '3F', planId: null, kind: 'plan' },
        { id: 'p4', name: '4F', planId: 'plan4', kind: 'plan' },
      ],
      subsystems: [{ id: 'fire', enabled: true, pageIds: ['p3', 'p4'] }],
    }),
  ),
  http.get('*/api/equipment', () =>
    HttpResponse.json([
      {
        id: 'fp',
        name: 'FP-01',
        subsystemId: 'fire',
        pageId: 'p3',
        revision: 1,
      },
      {
        id: 'fp4',
        name: 'FP-04',
        subsystemId: 'fire',
        pageId: 'p4',
        revision: 1,
      },
    ]),
  ),
  http.get('*/api/screens/:screen/snapshot', ({ params }) =>
    HttpResponse.json({
      screen: params.screen,
      equipment: [
        {
          id: 'fp',
          name: 'FP-01',
          subsystemId: 'fire',
          pageId: 'p3',
          points: [fault],
        },
        {
          id: 'fp4',
          name: 'FP-04',
          subsystemId: 'fire',
          pageId: 'p4',
          points: [{ ...fault, id: 'fault4' }],
        },
      ],
      samples: [],
      arming: [],
    }),
  ),
  http.get('*/api/subsystem-graphics/fire/pages/:page', () =>
    HttpResponse.json({ version: 0, layout: {}, positions: {} }),
  ),
  http.get('*/api/subsystem-graphics/fire/settings', () =>
    HttpResponse.json({ revision: 0 }),
  ),
  http.get('*/api/capabilities', () => HttpResponse.json([])),
  http.get('*/api/alarms', () => HttpResponse.json([])),
  http.get('*/api/cameras', () => HttpResponse.json([])),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(cleanup);
afterAll(() => server.close());

async function open(query: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'operator',
    canControl: true,
    canEngineer: false,
    viewableSubsystems: null,
  } as never);
  await client.fetchQuery(siteQuery);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/monitoring/alarm-location?${query}`]}>
        <AlarmLocationPage controlSummary={() => null} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('操作員沒有工程資料，仍能看到警報設備的位置與沒有攝影機的說明', async () => {
  await open('point=fault&equipment=fp');

  expect(await screen.findByText('FP-01／故障')).toBeTruthy();
  expect(screen.getByText('3F 沒有平面圖，以下只列出攝影機。')).toBeTruthy();
  expect(await screen.findByText(/沒有照得到這個位置的攝影機/)).toBeTruthy();
});

it('設備已刪除時說明找不到', async () => {
  await open('point=gone&equipment=gone');

  expect(
    await screen.findByText('找不到這則警報的設備或所在頁面。'),
  ).toBeTruthy();
});

it('有平面圖時，上方直接顯示警報狀態與攝影機的圖例', async () => {
  await open('point=fault4&equipment=fp4');

  const plan = await screen.findByRole('img', { name: '4F 平面圖' });
  const legend = screen.getByRole('list', { name: '本頁圖例' });
  expect(legend.textContent).toContain('警報未確認');
  expect(legend.textContent).toContain('攝影機');
  expect(
    legend.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
