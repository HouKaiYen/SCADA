// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  RealtimeConnection,
  RealtimeProvider,
  type HubLike,
} from '@/shared/realtime';
import { alarmReactionsQuery } from '../api/alarm-reactions';
import { defaultReactions, type AlarmReactions } from '../api/alarm-store';
import { serveAlarms, type ServedAlarm } from '@/shared/test';
import { AlarmMonitor } from './AlarmMonitor';
import { AutoJumpSwitch } from './AutoJumpSwitch';

function fakeHub() {
  const handlers = new Map<string, Set<(...args: unknown[]) => void>>();
  let reconnected = () => {};
  const hub: HubLike = {
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
    invoke: () => Promise.resolve(),
    on: (event, handler) =>
      void handlers.set(event, (handlers.get(event) ?? new Set()).add(handler)),
    off: (event, handler) => void handlers.get(event)?.delete(handler),
    onreconnecting: () => undefined,
    onreconnected: (callback) => (reconnected = () => callback()),
    onclose: () => undefined,
  };
  return {
    connection: new RealtimeConnection(hub),
    emit: (event: string, ...args: unknown[]) =>
      act(() => handlers.get(event)?.forEach((handler) => handler(...args))),
    reconnect: () => act(() => reconnected()),
  };
}

/** 伺服器目前的警報反應與未確認警報；fail 為 true 時讀取反應失敗。 */
let server: {
  reactions: AlarmReactions;
  fail: boolean;
  active: object[];
};
const sounds = { started: 0, stopped: 0 };

beforeEach(() => {
  server = { reactions: defaultReactions, fail: false, active: [] };
  Object.assign(sounds, { started: 0, stopped: 0 });
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) => {
      if (!request.url.includes('/api/alarm-reactions'))
        return serveAlarms(server.active as ServedAlarm[]).fetch(request);
      if (server.fail)
        return Promise.resolve(new Response(null, { status: 500 }));
      const reactions = Object.entries(server.reactions).map(
        ([level, reaction]) => ({ level, ...reaction }),
      );
      return Promise.resolve(Response.json({ revision: 1, reactions }));
    }),
  );
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function () {
      sounds.started++;
      return {
        currentTime: 0,
        state: 'running',
        destination: {},
        close: () => {
          sounds.stopped++;
          return Promise.resolve();
        },
        createOscillator: () => ({
          frequency: { value: 0 },
          connect: (next: object) => next,
          start: vi.fn(),
          stop: vi.fn(),
        }),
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
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function Location() {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
}

async function view(element = <AlarmMonitor />) {
  const hub = fakeHub();
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/monitoring']}>
        <RealtimeProvider connection={hub.connection}>
          {element}
          <Location />
        </RealtimeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await settled();
  const settledReactions = () =>
    client.getQueryState(alarmReactionsQuery.queryKey);
  async function settled() {
    await waitFor(() => expect(client.isFetching()).toBe(0));
  }
  return { ...hub, settled, state: settledReactions };
}

const change = (
  level: keyof AlarmReactions,
  values: Partial<AlarmReactions[keyof AlarmReactions]>,
) => {
  server.reactions = {
    ...server.reactions,
    [level]: { ...server.reactions[level], ...values },
  };
};

const alarm = {
  id: 'a1',
  change: 'raised',
  level: '一般',
  text: '空調箱故障',
  subsystemId: 'hvac',
  pageName: '3F',
  equipmentName: 'AHU-01',
  raisedAt: '2026-12-24T01:00:00Z',
  href: null,
  acknowledgedBy: null,
  acknowledgedAt: null,
};

it('修改後不重新整理，下一則警報依新設定反應', async () => {
  const { emit, settled } = await view();

  change('一般', { popup: false, sound: 'none' });
  emit('AlarmReactionsChanged');
  await settled();
  emit('AlarmEvent', alarm);

  expect(screen.queryByText('空調箱故障')).toBeNull();
  expect(screen.queryByTestId('alarm-flash')).toBeNull();
  expect(sounds.started).toBe(0);
});

it('警報聲響起時改為無聲：停止發聲、保留通知', async () => {
  const { emit, settled } = await view();
  emit('AlarmEvent', { ...alarm, level: '重大' });
  expect(sounds).toEqual({ started: 1, stopped: 0 });

  change('重大', { sound: 'none' });
  emit('AlarmReactionsChanged');
  await settled();

  expect(sounds).toEqual({ started: 1, stopped: 1 });
  expect(screen.getByText('空調箱故障')).toBeTruthy();
});

it('斷線期間修改，恢復連線後套用，錯過的警報也依新設定提醒', async () => {
  const { reconnect, settled } = await view();

  change('一般', { popup: false, sound: 'none' });
  server.active = [
    { id: 'a1', name: '故障', category: 'hvac', level: '一般', raisedAt: '' },
  ];
  reconnect();
  await settled();

  expect(screen.queryByTestId('alarm-flash')).toBeNull();
  expect(sounds.started).toBe(0);
});

it('開啟畫面時已存在的警報依伺服器設定提醒', async () => {
  change('一般', { popup: false, sound: 'none' });
  server.active = [
    { id: 'a1', name: '故障', category: 'hvac', level: '一般', raisedAt: '' },
  ];
  await view();

  expect(screen.queryByTestId('alarm-flash')).toBeNull();
  expect(sounds.started).toBe(0);
});

it('開啟畫面時讀取失敗，依預設值閃爍、通知並重複發聲', async () => {
  server.fail = true;
  const { emit, state } = await view();
  expect(state()?.status).toBe('error');

  emit('AlarmEvent', { ...alarm, level: '重大' });

  expect(screen.getByText('空調箱故障')).toBeTruthy();
  expect(screen.getByTestId('alarm-flash')).toBeTruthy();
  expect(sounds).toEqual({ started: 1, stopped: 0 });
});

it('讀到過設定後讀取失敗，沿用最後一次的內容', async () => {
  change('一般', { popup: false, sound: 'none' });
  const { emit, settled } = await view();

  server.fail = true;
  emit('AlarmReactionsChanged');
  await settled();
  emit('AlarmEvent', alarm);

  expect(screen.queryByText('空調箱故障')).toBeNull();
  expect(sounds.started).toBe(0);
});

it('自動切換依伺服器的設定', async () => {
  localStorage.setItem('scada-preview-auto-jump', 'true');
  change('一般', { jump: true });
  const { emit } = await view(<AutoJumpSwitch onOverview />);

  emit('AlarmEvent', { ...alarm, href: '/monitoring/subsystems/hvac?page=p' });

  expect(screen.getByRole('status').textContent).toBe(
    '/monitoring/subsystems/hvac?page=p&from=alarm',
  );
});
