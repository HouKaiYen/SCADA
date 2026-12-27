// @vitest-environment jsdom
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { serveAlarms, type ServedAlarm } from '@/shared/test';
import { alarmCountsQuery } from '../api/alarm-queries';
import { AlarmMonitor } from './AlarmMonitor';
import { flashMs } from './AlarmToast';

function fakeHub() {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const hub: HubLike = {
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
    invoke: () => Promise.resolve(),
    on: (event, handler) => void handlers.set(event, handler),
    off: (event) => void handlers.delete(event),
    onreconnecting: () => undefined,
    onreconnected: (handler) =>
      void handlers.set('reconnected', () => handler()),
    onclose: () => undefined,
  };
  return {
    connection: new RealtimeConnection(hub),
    emit: (event: string, ...args: unknown[]) =>
      act(() => handlers.get(event)?.(...args)),
  };
}

function view(connection: RealtimeConnection, element: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <RealtimeProvider connection={connection}>{element}</RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const alarm = {
  id: 'a1',
  change: 'raised',
  level: '重大',
  text: '空調箱故障',
  subsystemId: 'hvac',
  pageName: '3F',
  equipmentName: 'AHU-01',
  raisedAt: '2026-12-24T01:00:00Z',
  href: null,
  acknowledgedBy: null,
  acknowledgedAt: null,
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(serveAlarms([]).fetch));
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('警報事件顯示通知，他人確認後關閉', () => {
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);
  expect(screen.queryByText('空調箱故障')).toBeNull();

  emit('AlarmEvent', alarm);
  expect(screen.getByText('空調箱故障')).toBeTruthy();

  emit('AlarmEvent', { ...alarm, change: 'acknowledged' });
  expect(screen.queryByText('空調箱故障')).toBeNull();
});

it('通知不擋住畫面，點內容跳到警報所在畫面；沒有目標時到即時警報', () => {
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);
  emit('AlarmEvent', { ...alarm, href: '/monitoring/subsystems/hvac?page=p' });
  emit('AlarmEvent', { ...alarm, id: 'a2', text: '沒有位置的警報' });
  expect(screen.queryByRole('dialog')).toBeNull();
  const link = (text: string) =>
    screen.getByText(text).closest('a')!.getAttribute('href');
  expect(link('空調箱故障')).toContain('/monitoring/subsystems/hvac?page=p');
  expect(link('沒有位置的警報')).toBe('/monitoring/alarms');
});

it('通知只顯示級別、警報文字、位置與時刻', () => {
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);
  emit('AlarmEvent', {
    ...alarm,
    pageName: '3F',
    equipmentName: 'AHU-01',
    rule: '高溫排風',
    raisedAt: new Date(2026, 0, 5, 9, 42).toISOString(),
  });
  const card = screen.getByRole('alert');
  expect(card.querySelector('a')!.textContent).toBe(
    '⚠ 重大空調箱故障3F／AHU-01 · 2026/1/5 09:42',
  );
});

it('發生時閃爍四周，播完即移除；閃爍中再發生不重新開始', () => {
  vi.useFakeTimers();
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);
  emit('AlarmEvent', alarm);
  const flash = screen.getByTestId('alarm-flash');
  act(() => vi.advanceTimersByTime(1000));
  emit('AlarmEvent', { ...alarm, id: 'a2' });
  expect(screen.getByTestId('alarm-flash')).toBe(flash);
  act(() => vi.advanceTimersByTime(flashMs - 1000));
  expect(screen.queryByTestId('alarm-flash')).toBeNull();
  emit('AlarmEvent', { ...alarm, change: 'recovered' });
  expect(screen.queryByTestId('alarm-flash')).toBeNull();
});

it('大量警報只列三則，其餘顯示則數', () => {
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);
  for (let i = 0; i < 5; i++) emit('AlarmEvent', { ...alarm, id: `a${i}` });
  expect(screen.getAllByRole('alert')).toHaveLength(3);
  expect(screen.getByText('另有 2 則，查看即時警報')).toBeTruthy();
});

/** 以替身代替瀏覽器發聲，回傳停止發聲的紀錄 */
function fakeSound() {
  const close = vi.fn(() => Promise.resolve());
  const oscillator = () => ({
    frequency: { value: 0 },
    connect: (next: { connect: () => object }) => next,
    start: vi.fn(),
    stop: vi.fn(),
  });
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function () {
      return {
        currentTime: 0,
        state: 'running',
        destination: {},
        close,
        createOscillator: oscillator,
        createGain: () => ({
          gain: {
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
        }),
      };
    }),
  );
  return close;
}

it('重大警報重複發聲，他人確認後停止', () => {
  const close = fakeSound();
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);

  emit('AlarmEvent', alarm);
  expect(AudioContext).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();

  emit('AlarmEvent', { ...alarm, change: 'acknowledged' });
  expect(close).toHaveBeenCalledOnce();
});

const unacknowledged = {
  id: 'a1',
  name: '故障',
  category: 'hvac',
  level: '重大',
  alarmText: '空調箱故障',
  subsystemId: 'hvac',
  subsystemName: '空調',
  pageName: '3F',
  equipmentName: 'AHU-01',
  raisedAt: '2026-12-24T01:00:00Z',
  recoveredAt: null,
  acknowledgedAt: null,
  acknowledgedBy: null,
  href: null,
};

const serve = (...alarms: ServedAlarm[]) => {
  const server = serveAlarms(alarms);
  vi.stubGlobal('fetch', vi.fn(server.fetch));
  return server;
};

it('警報發生後才開啟頁面，仍閃爍並通知尚未確認的警報', async () => {
  serve(unacknowledged, {
    ...unacknowledged,
    id: 'a2',
    alarmText: '已有人確認',
    acknowledgedAt: '2026-12-24T01:01:00Z',
  });
  view(fakeHub().connection, <AlarmMonitor />);
  expect(await screen.findByText('空調箱故障')).toBeTruthy();
  expect(screen.getByTestId('alarm-flash')).toBeTruthy();
  expect(screen.queryByText('已有人確認')).toBeNull();
});

it('關閉過的通知，重新開啟頁面不再出現', async () => {
  serve(unacknowledged, { ...unacknowledged, id: 'a2', alarmText: '另一則' });
  view(fakeHub().connection, <AlarmMonitor />);
  await screen.findByText('空調箱故障');
  fireEvent.click(screen.getByLabelText('關閉通知：空調箱故障'));
  cleanup();
  view(fakeHub().connection, <AlarmMonitor />);
  expect(await screen.findByText('另一則')).toBeTruthy();
  expect(screen.queryByText('空調箱故障')).toBeNull();
});

it('讀取清單途中他人已確認的警報不再通知', async () => {
  const server = serveAlarms([
    unacknowledged,
    { ...unacknowledged, id: 'a2', alarmText: '另一則' } as ServedAlarm,
  ]);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const response = await server.fetch(request);
      if (request.url.includes('/api/alarms?')) await held;
      return response;
    }),
  );
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);
  await vi.waitFor(() =>
    expect(server.paths().join()).toContain('/api/alarms?'),
  );
  emit('AlarmEvent', { ...alarm, change: 'acknowledged' });
  await act(async () => release());
  expect(await screen.findByText('另一則')).toBeTruthy();
  expect(screen.queryByText('空調箱故障')).toBeNull();
});

/** 畫面上另有顯示警報則數的區塊 */
function ActiveList() {
  return <p>則數 {useQuery(alarmCountsQuery()).data?.levels.length}</p>;
}
const listReads = () =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([request]) =>
      (request as Request).url.includes('/api/alarm-counts'),
    ).length;

it('一輪多則警報立即通知，清單合併成一次重讀', async () => {
  vi.useFakeTimers();
  const { connection, emit } = fakeHub();
  view(
    connection,
    <>
      <AlarmMonitor />
      <ActiveList />
    </>,
  );
  await act(() => vi.advanceTimersByTimeAsync(1000));
  const before = listReads();

  for (let i = 0; i < 5; i++) emit('AlarmEvent', { ...alarm, id: `a${i}` });
  emit('AlarmsChanged');
  expect(screen.getAllByRole('alert')).toHaveLength(3);
  expect(screen.getByText('另有 2 則，查看即時警報')).toBeTruthy();

  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(listReads()).toBe(before + 1);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(listReads()).toBe(before + 1);
});

it('警報持續不斷時清單仍定期重讀，不會一直延後', async () => {
  vi.useFakeTimers();
  const { connection, emit } = fakeHub();
  view(
    connection,
    <>
      <AlarmMonitor />
      <ActiveList />
    </>,
  );
  await act(() => vi.advanceTimersByTimeAsync(1000));
  const before = listReads();

  for (let i = 0; i < 12; i++) {
    emit('AlarmEvent', { ...alarm, id: `a${i}` });
    await act(() => vi.advanceTimersByTimeAsync(100));
  }
  expect(listReads() - before).toBeGreaterThanOrEqual(3);
  expect(listReads() - before).toBeLessThanOrEqual(4);
});

it('等待合併時離開頁面，仍會重新讀取清單', async () => {
  vi.useFakeTimers();
  const { connection, emit } = fakeHub();
  const client = new QueryClient();
  const show = (monitoring: boolean) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RealtimeProvider connection={connection}>
          {monitoring && <AlarmMonitor />}
          <ActiveList />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const { rerender } = render(show(true));
  await act(() => vi.advanceTimersByTimeAsync(1000));
  const before = listReads();

  emit('AlarmsChanged');
  rerender(show(false));
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(listReads()).toBe(before + 1);
});

it('大量警報只推送部分內容時，其餘以則數呈現', async () => {
  const rows = Array.from({ length: 500 }, (_, index) => ({
    ...unacknowledged,
    id: `a${index}`,
  }));
  serve(...rows);
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);
  for (let i = 0; i < 20; i++) emit('AlarmEvent', { ...alarm, id: `a${i}` });
  expect(await screen.findByText('另有 497 則，查看即時警報')).toBeTruthy();
});

it('仍有未確認的重大警報不在推送內容中時持續發聲，全部確認後停止', async () => {
  const close = fakeSound();
  const rows: ServedAlarm[] = [
    { ...unacknowledged },
    { ...unacknowledged, id: 'a2' },
  ];
  serve(...rows);
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);
  await screen.findAllByText('空調箱故障');
  rows[0].acknowledgedAt = 'now';
  emit('AlarmEvent', { ...alarm, change: 'acknowledged' });
  await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
  expect(close).not.toHaveBeenCalled();

  rows[1].acknowledgedAt = 'now';
  emit('AlarmsAcknowledged');
  await vi.waitFor(() => expect(close).toHaveBeenCalled());
  expect(screen.queryByText('空調箱故障')).toBeNull();
});

it('重新連線後補齊錯過的警報，移除斷線期間已確認的通知', async () => {
  const close = fakeSound();
  const rows: ServedAlarm[] = [{ ...unacknowledged }];
  serve(...rows);
  const { connection, emit } = fakeHub();
  await connection.start();
  view(connection, <AlarmMonitor />);
  await screen.findByText('空調箱故障');

  rows[0].acknowledgedAt = 'now';
  serve(rows[0], { ...unacknowledged, id: 'a2', alarmText: '冰水主機跳脫' });
  emit('reconnected');

  await screen.findByText('冰水主機跳脫');
  expect(screen.queryByText('空調箱故障')).toBeNull();
  // 仍有未確認的重大警報，聲音不中斷
  expect(close).not.toHaveBeenCalled();
});

it('關閉通知後不再為該警報發聲', async () => {
  const close = fakeSound();
  serve(unacknowledged);
  view(fakeHub().connection, <AlarmMonitor />);
  fireEvent.click(await screen.findByLabelText('關閉通知：空調箱故障'));
  await vi.waitFor(() => expect(close).toHaveBeenCalled());
  expect(AudioContext).toHaveBeenCalledOnce();
});

it('補齊通知時只讀取需要提醒的等級中未確認的警報', async () => {
  const { paths } = serve(unacknowledged);
  view(fakeHub().connection, <AlarmMonitor />);
  await screen.findByText('空調箱故障');
  expect(paths().filter((path) => path.includes('/api/alarms'))).toEqual([
    'GET /api/alarms?state=active&level=重大&acknowledged=false&order=newest',
    'GET /api/alarms?state=active&level=一般&acknowledged=false&order=newest',
  ]);
});

it('未確認警報超過一批時，補齊的通知仍先列最新的', async () => {
  serve(
    ...Array.from({ length: 150 }, (_, index) => ({
      ...unacknowledged,
      id: `a${index}`,
      alarmText: `警報 ${index}`,
      raisedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    })),
  );
  view(fakeHub().connection, <AlarmMonitor />);
  expect(await screen.findByText('警報 149')).toBeTruthy();
  expect(screen.getByText('另有 147 則，查看即時警報')).toBeTruthy();
});
