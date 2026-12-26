// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { sessionQuery } from '@/features/auth';
import { pageScreensQuery } from '@/features/equipment';
import { PinnedEquipment } from './PinnedCards';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

const point = (id: string, name: string) => ({
  id,
  name,
  decode: { mode: 'direct' },
  offText: '正常',
  onText: '偵測',
  alarm: {
    enabled: true,
    condition: 'on',
    text: `${name}偵測`,
    level: 1,
    armingSwitch: true,
  },
});

type Reading = { value?: number; quality?: string; armed?: boolean };

const snapshot = ({
  value = 0,
  quality = 'good',
  armed = true,
}: Reading = {}) => ({
  screen: 'page:safety:p',
  equipment: [
    {
      id: 'zone',
      name: '3F 保全區',
      subsystemId: 'safety',
      pageId: 'p',
      showBesidePlan: true,
      points: [point('ir', '紅外線')],
    },
    {
      id: 'elsewhere',
      name: '其他頁的設備',
      subsystemId: 'safety',
      pageId: 'q',
      points: [point('other', '門磁')],
    },
  ],
  samples: [{ pointId: 'ir', value, quality }],
  arming: [{ pointId: 'ir', armed }],
});

const event = (id: string, extra: object = {}) => ({
  id,
  name: '紅外線偵測',
  category: 'safety',
  level: '重大',
  alarmText: '紅外線偵測',
  subsystemId: 'safety',
  raisedAt: '2026-12-24T01:00:00Z',
  recoveredAt: null,
  acknowledgedAt: null as string | null,
  acknowledgedBy: null,
  triggeredPointIds: ['ir'],
  ...extra,
});

const acknowledged = { acknowledgedAt: '2026-12-24T01:01:00Z' };

/** 伺服器的警報清單；確認請求改變清單，其他畫面重新讀取即看到。 */
async function view({
  events = [event('a1')],
  reading,
  canControl = true,
  status = 204,
}: {
  events?: ReturnType<typeof event>[];
  reading?: Reading;
  canControl?: boolean;
  status?: number;
} = {}) {
  const state = {
    events,
    acknowledged: [] as string[],
    /** 最近一次查詢警報的點位 */
    asked: [] as string[],
  };
  server.use(
    http.get('*/api/screens/:screen/snapshot', () =>
      HttpResponse.json(snapshot(reading)),
    ),
    http.get('*/api/alarms', ({ request }) => {
      state.asked = new URL(request.url).searchParams.getAll('pointId');
      return HttpResponse.json(state.events);
    }),
    http.put('*/api/alarms/:id/acknowledgement', async ({ params }) => {
      await delay(30);
      if (status !== 204) return new HttpResponse(null, { status });
      state.acknowledged.push(String(params.id));
      state.events = state.events.map((item) =>
        item.id === params.id ? { ...item, ...acknowledged } : item,
      );
      return new HttpResponse(null, { status });
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(sessionQuery.queryKey, {
    username: 'operator',
    canControl,
  } as never);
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
  await waitFor(() =>
    expect(
      client
        .getQueryCache()
        .find({ queryKey: ['alarms', 'points'], exact: false })?.state.status,
    ).toBe('success'),
  );
  const card = screen.getByRole('article', { name: '3F 保全區' });
  return { client, card, state };
}

it('只查詢畫面上設備的點位，不含其他頁的', async () => {
  const { state } = await view();
  expect(state.asked).toEqual(['ir']);
});

const button = () => screen.queryByRole('button', { name: '確認紅外線警報' });

it('伺服器有未確認警報時卡片標示警報，不依瀏覽器讀值判斷', async () => {
  const { card } = await view({ reading: { value: 0 } });
  await waitFor(() => expect(card.textContent).toContain('未確認'));
  expect(card.getAttribute('data-alarm')).toBe('unacknowledged');
});

it.each([
  ['沒有警報事件', []],
  ['事件已復歸', [event('a1', { recoveredAt: '2026-12-24T01:02:00Z' })]],
])('讀值觸發但%s時不標示警報', async (_, events) => {
  const { card } = await view({ events, reading: { value: 1 } });
  expect(card.getAttribute('data-alarm')).toBeNull();
  expect(button()).toBeNull();
});

it('其他畫面已確認的警報，卡片顯示已確認', async () => {
  const { card, client, state } = await view();
  await waitFor(() => expect(button()).not.toBeNull());
  state.events = [event('a1', acknowledged)];
  await act(() => client.invalidateQueries({ queryKey: ['alarms'] }));
  await waitFor(() => expect(card.textContent).toContain('已確認・未復歸'));
  expect(button()).toBeNull();
});

it('按確認送出該點位所有未確認事件，伺服器接受後才顯示已確認', async () => {
  const { card, state } = await view({
    events: [event('a1'), event('a2'), event('a3', acknowledged)],
  });
  await waitFor(() => expect(button()).not.toBeNull());
  fireEvent.click(button()!);
  await waitFor(() => expect(button()!.hasAttribute('disabled')).toBe(true));
  expect(card.textContent).not.toContain('已確認');
  await waitFor(() => expect(card.textContent).toContain('已確認・未復歸'));
  expect(state.acknowledged.sort()).toEqual(['a1', 'a2']);
});

it('確認失敗時顯示錯誤，仍為未確認', async () => {
  const { card } = await view({ status: 500 });
  await waitFor(() => expect(button()).not.toBeNull());
  fireEvent.click(button()!);
  expect((await screen.findByRole('alert')).textContent).toContain('確認失敗');
  expect(card.textContent).toContain('未確認');
  expect(button()!.hasAttribute('disabled')).toBe(false);
});

it('沒有確認權限時顯示警報但沒有確認按鈕', async () => {
  const { card } = await view({ canControl: false });
  await waitFor(() => expect(card.textContent).toContain('未確認'));
  expect(button()).toBeNull();
});

it.each([
  ['警報開關關閉', { armed: false }],
  ['離線', { quality: 'bad' }],
  ['通訊停用', { quality: 'disabled' }],
])('%s的點位照原樣呈現，不標示警報', async (_, reading) => {
  const { card } = await view({ reading });
  expect(card.getAttribute('data-alarm')).toBeNull();
  expect(button()).toBeNull();
});
