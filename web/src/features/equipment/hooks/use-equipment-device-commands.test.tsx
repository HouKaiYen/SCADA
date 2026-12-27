// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DeviceCard } from '@/shared/floor-plan';
import { applyReadingChanges, applyReadings } from '../api/equipment-store';
import { emptyAlarm } from '../model/point-draft';
import { type EquipmentData } from '../model/equipment';
import { previewPermission } from '../model/control-permission';
import { useEquipmentDevice } from './use-equipment-device';
import { settleTime } from './use-sent-values';

const commands: unknown[] = [];
const server = setupServer(
  http.post(
    new URL('/api/points/run/commands', window.location.href).href,
    async ({ request }) => {
      commands.push(await request.json());
      return HttpResponse.json({ outcome: 'written' });
    },
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  applyReadings({}, []);
  commands.length = 0;
});

const data = {
  modules: [],
  addresses: [{ id: 'a1', moduleId: 'm1', area: 'coil', offset: 0 }],
  equipment: [{ id: 'ahu', name: 'AHU-01', subsystemId: 'hvac', pageId: 'p' }],
  points: [
    {
      id: 'run',
      addressId: 'a1',
      equipmentId: 'ahu',
      pointName: '啟停',
      writable: true,
      decode: { kind: 'bit' },
      offText: '關',
      onText: '開',
      unit: '',
      alarm: emptyAlarm,
    },
  ],
} as unknown as EquipmentData;

function Card() {
  const device = useEquipmentDevice({
    data,
    equipment: data.equipment[0]!,
    permission: previewPermission,
    controlSummary: () => null,
  });
  return <DeviceCard device={device} />;
}

const at = (second: number) =>
  `2026-12-24T00:00:${String(second).padStart(2, '0')}.000000Z`;
const isOn = () =>
  screen.getByRole('switch').getAttribute('aria-checked') === 'true';

describe('送出控制後的開關狀態', () => {
  it('先顯示送出的值，設備有較新的讀值後以讀值為準', async () => {
    applyReadings({ run: 1 }, [], { run: at(1) });
    const { rerender } = render(<Card />);
    expect(isOn()).toBe(true);

    act(() => screen.getByRole('switch').click());
    await waitFor(() => expect(commands).toEqual([{ value: 0 }]));
    expect(isOn()).toBe(false);

    // 設備回報已關，之後由排程或其他電腦開啟
    for (const [second, value] of [
      [2, 0],
      [3, 1],
    ] as const) {
      applyReadingChanges([
        { pointId: 'run', value, online: true, version: at(second) },
      ]);
      rerender(<Card />);
      expect(isOn()).toBe(value === 1);
    }
  });

  it('送出成功但設備遲遲沒有變化時，回到實際讀值', async () => {
    applyReadings({ run: 1 }, [], { run: at(1) });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    render(<Card />);
    act(() => screen.getByRole('switch').click());
    expect(isOn()).toBe(false);
    await vi.waitFor(() => expect(commands).toHaveLength(1));
    await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0));
    act(() => vi.advanceTimersByTime(settleTime));
    expect(isOn()).toBe(true);
  });
});
