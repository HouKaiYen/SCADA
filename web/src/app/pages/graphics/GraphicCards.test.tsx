// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest';
import { grantsQuery, sessionQuery } from '@/features/auth';
import { pageScreensQuery } from '@/features/equipment';
import { EquipmentGraphic } from '@/features/graphics';
import { subsystems } from '@/features/subsystems';
import { monitoringControlSummary } from '../control-summary';

const names = ['1', '2', '3'];
let summaries: string[] = [];
let answer = () => {};
const server = setupServer(
  http.get('*/api/alarms', () => HttpResponse.json([])),
  http.get('*/api/screens/:screen/snapshot', () =>
    HttpResponse.json({
      screen: 'page:hvac:p',
      equipment: names.map((name) => ({
        id: `fan-${name}`,
        name: `風機 ${name}`,
        subsystemId: 'hvac',
        pageId: 'p',
        points: [
          {
            id: `run-${name}`,
            name: '啟停',
            decode: { mode: 'direct' },
            offText: '關',
            onText: '開',
            writable: true,
          },
        ],
      })),
      samples: names.map((name) => ({
        pointId: `run-${name}`,
        value: 0,
        quality: 'good',
      })),
      arming: [],
    }),
  ),
  http.get('*/api/control/targets', ({ request }) => {
    const ids = new URL(request.url).searchParams.getAll('pointId');
    summaries.push(...ids);
    return HttpResponse.json(
      ids.map((pointId) => ({ pointId, last: null, next: null })),
    );
  }),
  http.post('*/api/points/:id/commands', async () => {
    await new Promise<void>((resolve) => (answer = resolve));
    return HttpResponse.json({}, { status: 500 });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  summaries = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

async function open() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'operator',
    canControl: true,
    canEngineer: false,
  } as never);
  client.setQueryData(grantsQuery.queryKey, {
    fullAccess: true,
    subsystems: [],
    devices: [],
  });
  await client.fetchQuery(pageScreensQuery('hvac', ['p'], true));
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <EquipmentGraphic
          subsystem={subsystems.find(({ id }) => id === 'hvac')!}
          floor={{ id: 'p', name: '空調機房' } as never}
          image={{ src: 'plan.png', width: 100, height: 100, alt: '平面圖' }}
          editing={false}
          positions={{}}
          markerBaseSize={24}
          showLabels
          controlSummary={monitoringControlSummary}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const marker = (name: string) =>
  screen.getByRole('button', { name: new RegExp(`^風機 ${name}`) });

it('卡片打開才查詢控制摘要，收起後不再保留內容', async () => {
  await open();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(summaries).toEqual([]);

  fireEvent.click(marker('2'));
  expect(screen.getByRole('switch', { name: /啟停/ })).toBeTruthy();
  await waitFor(() => expect(summaries).toEqual(['run-2']));

  fireEvent.click(marker('2'));
  expect(screen.queryByRole('switch', { hidden: true })).toBeNull();
});

it('控制失敗時卡片已收起，仍顯示一次原因', async () => {
  await open();
  fireEvent.click(marker('1'));
  fireEvent.click(screen.getByRole('switch', { name: /啟停/ }));
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('switch', { hidden: true })).toBeNull();
  await waitFor(() => {
    answer();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });
  expect(screen.getByRole('alert').textContent).toContain('控制沒有執行');
});
