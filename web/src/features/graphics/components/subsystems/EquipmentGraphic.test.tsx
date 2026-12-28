// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { grantsQuery, sessionQuery } from '@/features/auth';
import { pageScreensQuery } from '@/features/equipment';
import { subsystems } from '@/features/subsystems';
import { EquipmentGraphic } from './EquipmentGraphic';

const server = setupServer(
  http.get('*/api/alarms', () => HttpResponse.json([])),
  http.get('*/api/screens/:screen/snapshot', () =>
    HttpResponse.json({
      screen: 'page:hvac:p',
      equipment: [
        {
          id: 'fan',
          name: '風機',
          subsystemId: 'hvac',
          pageId: 'p',
          points: [],
        },
        {
          id: 'ahu',
          name: 'AHU-01',
          subsystemId: 'hvac',
          pageId: 'p',
          showBesidePlan: true,
          points: [
            {
              id: 'temp',
              name: '回風溫度',
              unit: '°C',
              decode: { mode: 'registers', format: 'int16' },
            },
            {
              id: 'run',
              name: '啟停',
              decode: { mode: 'direct' },
              offText: '關',
              onText: '開',
              writable: true,
            },
          ],
        },
      ],
      samples: [
        { pointId: 'temp', value: 28, quality: 'good' },
        { pointId: 'run', value: 0, quality: 'good' },
      ],
      arming: [],
    }),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(cleanup);
afterAll(() => server.close());

async function show(editing = false, custom = false, swapCards = false) {
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, {
    username: 'admin',
    canControl: true,
    canEngineer: true,
  } as never);
  client.setQueryData(grantsQuery.queryKey, {
    fullAccess: true,
    subsystems: [],
    devices: [],
  });
  await client.fetchQuery(pageScreensQuery('hvac', ['p'], true));
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <EquipmentGraphic
          subsystem={subsystems.find(({ id }) => id === 'hvac')!}
          floor={{ id: 'p', name: '空調機房' } as never}
          editing={editing}
          image={
            custom
              ? { src: 'plan.png', width: 100, height: 100, alt: '圖面' }
              : undefined
          }
          equipmentDisplay={
            custom
              ? [
                  {
                    equipmentId: 'ahu',
                    showMarkerName: false,
                    showBesidePlan: !swapCards,
                  },
                  {
                    equipmentId: 'fan',
                    showMarkerName: true,
                    showBesidePlan: swapCards,
                  },
                ]
              : undefined
          }
          positions={{}}
          markerBaseSize={24}
          showLabels
          controlSummary={() => null}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('空調頁只有設備的讀值與控制，連動統一在「排程與連動」設定', async () => {
  await show();
  expect(screen.getByRole('article', { name: 'AHU-01' }).textContent).toContain(
    '28',
  );
  expect(
    screen.getByRole<HTMLButtonElement>('switch', { name: /啟停/ }).disabled,
  ).toBe(false);
  expect(screen.queryByText('溫濕度自動連動')).toBeNull();
});

it.each([
  [false, false],
  [true, false],
  [false, true],
  [true, true],
])(
  '設備名稱與卡片可分別設定，編輯模式 %s，交換卡片 %s',
  async (editing, swapCards) => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    try {
      const { container } = await show(editing, true, swapCards);
      expect(
        Array.from(
          container.querySelectorAll('.floor-marker__label'),
          (el) => el.textContent,
        ),
      ).toEqual(['風機']);
      expect(
        screen.getByRole('article', { name: swapCards ? '風機' : 'AHU-01' }),
      ).toBeTruthy();
      expect(
        screen.queryByRole('article', { name: swapCards ? 'AHU-01' : '風機' }),
      ).toBeNull();
      expect(Boolean(screen.queryByRole('switch', { name: /啟停/ }))).toBe(
        !editing && !swapCards,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  },
);
