// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { grantsQuery, sessionQuery } from '@/features/auth';
import { pageScreensQuery } from '@/features/equipment';
import { PinnedEquipment } from './PinnedCards';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(cleanup);
afterAll(() => server.close());

const snapshot = {
  screen: 'page:safety:p',
  equipment: [
    {
      id: 'zone',
      name: '3F 保全區',
      subsystemId: 'safety',
      pageId: 'p',
      showBesidePlan: true,
      points: [
        {
          id: 'ir',
          name: '紅外線 A',
          decode: { mode: 'direct' },
          offText: '正常',
          onText: '偵測',
          alarm: {
            enabled: true,
            condition: 'on',
            text: '紅外線 A 偵測',
            level: 1,
            armingSwitch: true,
          },
        },
      ],
    },
  ],
  samples: [{ pointId: 'ir', value: 0, quality: 'good' }],
  arming: [
    {
      pointId: 'ir',
      armed: true,
      source: 'manual',
      changedAt: '2026-12-24T07:30:00',
      next: { armed: false, at: '2026-12-25T08:00:00' },
    },
  ],
};

it('顯示在平面圖旁的保全設備固定列出開關、最後變更來源與下次排程', async () => {
  server.use(
    http.get('*/api/screens/:screen/snapshot', () =>
      HttpResponse.json(snapshot),
    ),
    http.get('*/api/alarms', () => HttpResponse.json([])),
  );
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, {
    username: 'operator',
    canControl: true,
  } as never);
  client.setQueryData(grantsQuery.queryKey, {
    fullAccess: false,
    subsystems: [
      { id: 'safety', actions: ['view', 'controlStart', 'controlStop'] },
    ],
    devices: [],
  });
  await client.fetchQuery(pageScreensQuery('safety', ['p'], true));
  render(
    <QueryClientProvider client={client}>
      <PinnedEquipment
        subsystemId="safety"
        pageId="p"
        controlSummary={() => null}
      />
    </QueryClientProvider>,
  );
  const card = screen.getByRole('article', { name: '3F 保全區' });
  expect(card.textContent).toMatch(/最後變更：手動 12\/24\s07:30/);
  expect(card.textContent).toMatch(/下次：12\/25\s08:00 警報關閉/);
  expect(
    screen
      .getByRole('switch', { name: /紅外線 A.*警報開關/ })
      .getAttribute('aria-checked'),
  ).toBe('true');
});
