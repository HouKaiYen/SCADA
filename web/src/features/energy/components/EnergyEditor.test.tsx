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
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { equipmentQuery } from '@/features/equipment';
import { answerConfirm } from '@/shared/test';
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
  http.get('*/api/equipment/points', () =>
    HttpResponse.json([{ equipmentId: 'w', revision: 1, points: [point] }]),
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

it('用箭頭或拖曳調整卡片順序並儲存', async () => {
  const orders: unknown[] = [];
  const second = { ...meter, id: 'w2', name: '支線水表' };
  let savedOrder = { revision: 0, equipmentIds: ['w', 'w2'] };
  server.use(
    http.get('*/api/meter-card-orders/water', () =>
      HttpResponse.json(savedOrder),
    ),
    http.get('*/api/equipment', () =>
      HttpResponse.json([
        { ...meter, revision: 1 },
        { ...second, revision: 1 },
      ]),
    ),
    http.get('*/api/meters', () =>
      HttpResponse.json(
        ['w', 'w2'].map((equipmentId) => ({
          equipmentId,
          revision: 1,
          kind: 'water',
          moduleId: null,
          items: ['flow'],
          display: null,
          points: [],
        })),
      ),
    ),
    http.put('*/api/meter-card-orders/water', async ({ request }) => {
      const body = (await request.json()) as typeof savedOrder;
      orders.push(body);
      savedOrder = { ...body, revision: 1 };
      return HttpResponse.json(savedOrder);
    }),
  );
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
  const names = () =>
    screen
      .getAllByRole('button', { name: /往前移$/ })
      .map((button) => button.getAttribute('aria-label'));
  const save = () =>
    screen.getByRole<HTMLButtonElement>('button', { name: '儲存' });

  fireEvent.click(
    await screen.findByRole('button', { name: '支線水表往前移' }),
  );
  const cardColor = (name: string) =>
    screen
      .getByRole('heading', { name })
      .closest('header')!
      .style.getPropertyValue('--meter-card-color');
  const firstColor = cardColor('總水表');
  expect(firstColor).toBeTruthy();
  expect(cardColor('支線水表')).not.toBe(firstColor);
  expect(names()).toEqual(['支線水表往前移', '總水表往前移']);
  expect(screen.getByText('有未儲存的變更。')).toBeTruthy();

  const cards = document.querySelectorAll<HTMLElement>('[data-card]');
  Object.assign(cards[0], { setPointerCapture: () => {} });
  document.elementFromPoint = () => cards[1];
  const pointer = (type: string) => {
    const event = new MouseEvent(type, { bubbles: true, button: 0 });
    Object.assign(event, { pointerId: 1, pointerType: 'mouse' });
    fireEvent(cards[0], event);
  };
  pointer('pointerdown');
  expect(cards[0].getAttribute('data-dragged')).toBe('true');
  pointer('pointermove');
  expect(cards[1].getAttribute('data-over')).toBe('true');
  pointer('pointerup');
  expect(names()).toEqual(['總水表往前移', '支線水表往前移']);

  fireEvent.click(screen.getByRole('button', { name: '支線水表往前移' }));
  fireEvent.click(save());
  expect(await screen.findByText('已儲存。')).toBeTruthy();
  await waitFor(() => expect(cardColor('支線水表')).toBe(firstColor));
  expect(orders).toEqual([{ revision: 0, equipmentIds: ['w2', 'w'] }]);
});

it('他人先儲存順序時改顯示最新順序，再按儲存不會蓋掉', async () => {
  const orders: { revision: number; equipmentIds: string[] }[] = [];
  let stored = { revision: 0, equipmentIds: ['w', 'w2'] };
  server.use(
    http.get('*/api/equipment', () =>
      HttpResponse.json([
        { ...meter, revision: 1 },
        { ...meter, id: 'w2', name: '支線水表', revision: 1 },
      ]),
    ),
    http.get('*/api/meters', () =>
      HttpResponse.json(
        ['w', 'w2'].map((equipmentId) => ({
          equipmentId,
          revision: 1,
          kind: 'water',
          moduleId: null,
          items: ['flow'],
          display: null,
          points: [],
        })),
      ),
    ),
    http.get('*/api/meter-card-orders/water', () => HttpResponse.json(stored)),
    http.put('*/api/meter-card-orders/water', async ({ request }) => {
      const body = (await request.json()) as (typeof orders)[number];
      if (body.revision !== stored.revision)
        return HttpResponse.json(
          { code: 'revisionConflict', message: '已被其他人更新' },
          { status: 409 },
        );
      orders.push(body);
      return HttpResponse.json(body);
    }),
  );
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
  const names = () =>
    screen
      .getAllByRole('button', { name: /往前移$/ })
      .map((button) => button.getAttribute('aria-label'));
  fireEvent.click(
    await screen.findByRole('button', { name: '支線水表往前移' }),
  );
  // 另一人先儲存（順序與畫面上一次讀到的相同，但修訂號已更新）
  stored = { revision: 1, equipmentIds: ['w', 'w2'] };
  fireEvent.click(screen.getByRole('button', { name: '儲存' }));

  expect((await screen.findByRole('alert')).textContent).toMatch(/其他人/);
  expect(names()).toEqual(['總水表往前移', '支線水表往前移']);
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: '儲存' }).disabled,
  ).toBe(true);
  expect(orders).toEqual([]);
});

it('儲存顯示項目時立即送出，且以伺服器最新的設備資料為準', async () => {
  const sent: string[] = [];
  let name = '總水表';
  server.use(
    http.get('*/api/equipment', () =>
      HttpResponse.json([
        { ...meter, name, revision: name === '總水表' ? 1 : 2 },
      ]),
    ),
    http.put('*/api/meter-card-orders/water', async ({ request }) =>
      HttpResponse.json({ ...((await request.json()) as object), revision: 1 }),
    ),
    http.put('*/api/equipment/:id', () => {
      sent.push('equipment');
      return HttpResponse.json({});
    }),
    http.put('*/api/meters/:id', async ({ request }) => {
      sent.push('meter');
      return HttpResponse.json(await request.json());
    }),
  );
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
  fireEvent.click((await screen.findAllByRole('checkbox'))[0]);
  // 開著畫面時，另一人把設備改名
  name = '改名後的水表';
  await client.refetchQueries({ queryKey: equipmentQuery.queryKey });
  fireEvent.click(screen.getByRole('button', { name: '儲存' }));

  await waitFor(() => expect(sent).toContain('meter'));
  expect(sent).not.toContain('equipment');
});

it('電表的虛擬電表與需量卸載各自一頁；有未儲存的變更時先詢問', async () => {
  server.use(
    http.get('*/api/energy/demand-shedding/settings', () =>
      HttpResponse.json(null, { status: 503 }),
    ),
  );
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
        <EnergyEditor kind="electric" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const tab = (name: string) => screen.getByRole('button', { name });
  await screen.findByRole('button', { name: '虛擬電表' });
  expect(screen.queryByRole('region', { name: '虛擬電表' })).toBeNull();

  fireEvent.click(tab('虛擬電表'));
  const virtual = await screen.findByRole('region', { name: '虛擬電表' });
  fireEvent.click(tab('＋ 新增虛擬電表'));

  fireEvent.click(tab('需量卸載'));
  await answerConfirm(false);
  expect(virtual.isConnected).toBe(true);

  fireEvent.click(tab('需量卸載'));
  await answerConfirm(true);
  expect(await screen.findByText(/無法讀取需量卸載設定/)).toBeTruthy();
  expect(screen.queryByRole('region', { name: '虛擬電表' })).toBeNull();
});
