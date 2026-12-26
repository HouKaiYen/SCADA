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
import { activeAlarmsQuery } from '../api/alarm-queries';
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
    onreconnected: () => undefined,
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
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json([]))),
  );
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

it('重大警報重複發聲，他人確認後停止', () => {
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

const serve = (...alarms: object[]) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json(alarms))),
  );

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
  let respond: (response: Response) => void = () => {};
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => (respond = resolve))),
  );
  const { connection, emit } = fakeHub();
  view(connection, <AlarmMonitor />);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  emit('AlarmEvent', { ...alarm, change: 'acknowledged' });
  await act(async () => {
    respond(
      Response.json([
        unacknowledged,
        { ...unacknowledged, id: 'a2', alarmText: '另一則' },
      ]),
    );
    await Promise.resolve();
  });
  expect(await screen.findByText('另一則')).toBeTruthy();
  expect(screen.queryByText('空調箱故障')).toBeNull();
});

/** 畫面上另有顯示即時警報清單的區塊 */
function ActiveList() {
  return <p>清單 {useQuery(activeAlarmsQuery).data?.length}</p>;
}
const listReads = () =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([request]) =>
      (request as Request).url.includes('/api/alarms'),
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
