// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { createQueryClient } from '@/shared/api';
import { AlarmHistory } from './AlarmHistory';

vi.mock('@/features/equipment', async (original) => ({
  ...(await original<object>()),
  siteInfo: () => ({
    enabledSubsystems: [
      { id: 'hvac', name: '空調' },
      { id: 'fire', name: '消防' },
    ],
  }),
  loadEquipmentData: () => ({
    equipment: [
      { id: 'e1', name: 'AHU-01', subsystemId: 'hvac' },
      { id: 'e2', name: '受信總機', subsystemId: 'fire' },
    ],
    points: [
      { id: 'p1', equipmentId: 'e1', pointName: '送風溫度' },
      { id: 'p2', equipmentId: 'e2', pointName: '火警' },
    ],
  }),
}));

const entry = (index: number) => ({
  id: `a${index}`,
  name: `警報 ${index}`,
  category: 'hvac',
  level: '一般',
  alarmText: null,
  subsystemId: 'hvac',
  subsystemName: '空調',
  pageName: '3F',
  equipmentName: 'AHU-01',
  raisedAt: '2026-12-24T01:00:00Z',
  recoveredAt: null,
  acknowledgedAt: null,
  acknowledgedBy: null,
  href: null,
});

const requests: URLSearchParams[] = [];
let total = 3;
const server = setupServer(
  http.get('*/api/alarms', ({ request }) => {
    const query = new URL(request.url).searchParams;
    requests.push(query);
    const offset = Number(query.get('offset') ?? 0);
    const count = Math.min(Number(query.get('limit')), total - offset);
    return HttpResponse.json(
      Array.from({ length: Math.max(0, count) }, (_, i) => entry(offset + i)),
    );
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  requests.length = 0;
  total = 3;
});
afterAll(() => server.close());

function open(session: object = {}) {
  const client = createQueryClient();
  client.setQueryData(sessionQuery.queryKey, {
    username: 'op',
    viewOnly: false,
    ...session,
  } as never);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AlarmHistory />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const options = (label: string) =>
  [...screen.getByLabelText<HTMLSelectElement>(label).options].map(
    ({ text }) => text,
  );
const last = () => Object.fromEntries(requests.at(-1)!);

it('依時間、等級、子系統、設備與點位查詢，並以相同條件匯出', async () => {
  open();
  await screen.findByText('共 3 筆');

  choose('子系統', 'hvac');
  expect(options('設備')).toEqual(['全部', 'AHU-01']);
  choose('設備', 'e1');
  expect(options('點位')).toEqual(['全部', '送風溫度']);
  choose('點位', 'p1');
  choose('等級', '重大');
  choose('從', '2026-12-01');
  choose('到', '2026-12-02');

  const expected = {
    level: '重大',
    subsystem: 'hvac',
    equipmentId: 'e1',
    pointId: 'p1',
    from: new Date(2026, 11, 1).toISOString(),
    to: new Date(2026, 11, 3).toISOString(),
  };
  await vi.waitFor(() => expect(last()).toMatchObject(expected));
  const link = screen.getByRole<HTMLAnchorElement>('link', { name: '匯出' });
  expect(Object.fromEntries(new URL(link.href).searchParams)).toEqual({
    ...expected,
    state: 'all',
    format: 'csv',
  });

  // 換子系統時，不屬於它的設備與點位條件一併清除
  choose('子系統', 'fire');
  await vi.waitFor(() => expect(last()).not.toHaveProperty('equipmentId'));
  expect(last()).not.toHaveProperty('pointId');

  fireEvent.click(screen.getByRole('button', { name: '清除條件' }));
  await vi.waitFor(() => expect(last()).not.toHaveProperty('level'));
});

it('超過 100 筆時可以再載入較早的警報', async () => {
  total = 130;
  open();
  await screen.findByText('已列出 100 筆，還有更早的警報');
  fireEvent.click(screen.getByRole('button', { name: '載入更早的警報' }));
  await screen.findByText('共 130 筆');
  expect(last()).toMatchObject({ offset: '100' });
});

it('沒有符合條件的警報時說明，僅供查看時不提供匯出', async () => {
  total = 0;
  open({ viewOnly: true });
  await screen.findByText('沒有符合條件的警報。');
  expect(screen.queryByRole('link', { name: '匯出' })).toBeNull();
});
