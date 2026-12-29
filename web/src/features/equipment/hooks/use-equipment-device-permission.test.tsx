// @vitest-environment jsdom
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DeviceCard, summarizeDevice } from '@/shared/floor-plan';
import { applyArming, applyReadings } from '../api/equipment-store';
import { defaultNumber, emptyAlarm } from '../model/point-draft';
import { type EquipmentData } from '../model/equipment';
import type { ControlPermission } from '../model/control-permission';
import { useEquipmentDevice } from './use-equipment-device';

afterEach(() => {
  cleanup();
  applyReadings({}, []);
  applyArming({});
});

const point = (id: string, pointName: string, rest: object) => ({
  id,
  addressId: id,
  equipmentId: 'ahu',
  pointName,
  offText: '關',
  onText: '開',
  unit: '',
  alarm: emptyAlarm,
  ...rest,
});
const data = {
  modules: [],
  addresses: [
    { id: 'run', moduleId: 'm', area: 'coil', offset: 0 },
    { id: 'set', moduleId: 'm', area: 'holdingRegister', offset: 0 },
    { id: 'ir', moduleId: 'm', area: 'discreteInput', offset: 0 },
  ],
  equipment: [{ id: 'ahu', name: 'AHU', subsystemId: 'hvac', pageId: 'p' }],
  points: [
    point('run', '啟停', { writable: true, decode: { kind: 'bit' } }),
    point('set', '溫度設定', {
      writable: true,
      unit: '°C',
      decode: { ...defaultNumber, decimals: 0 },
    }),
    point('ir', '紅外線', {
      writable: false,
      decode: { kind: 'bit' },
      alarm: {
        ...emptyAlarm,
        enabled: true,
        condition: 'on',
        armingSwitch: true,
      },
    }),
  ],
} as unknown as EquipmentData;

function Card({ permission }: { permission: ControlPermission }) {
  return (
    <DeviceCard
      device={useEquipmentDevice({
        equipment: data.equipment[0]!,
        data,
        permission,
        controlSummary: () => null,
        armingControl: true,
      })}
    />
  );
}

it.each([true, false])(
  '可控制的點位離線時設備標示離線，與帳號有沒有控制權限無關（%s）',
  (allowed) => {
    applyReadings({ run: 1, ir: 0 }, ['set']);
    const { result } = renderHook(() =>
      useEquipmentDevice({
        equipment: data.equipment[0]!,
        data,
        permission: { point: () => allowed, arming: () => allowed },
        controlSummary: () => null,
        armingControl: true,
      }),
    );
    const { offline, badge } = summarizeDevice(result.current);
    expect(offline).toBe(1);
    expect(badge).toEqual({ type: 'offline' });
  },
);

describe('設備卡片依權限顯示控制', () => {
  it('沒有控制權限時控制項反灰不能操作，仍顯示目前的值', () => {
    applyReadings({ run: 1, set: 24, ir: 0 }, []);
    const { container } = render(
      <Card permission={{ point: () => false, arming: () => false }} />,
    );
    const controls = container.querySelectorAll(
      '[role="switch"], input, .device-control button',
    );
    expect(controls.length).toBeGreaterThan(2);
    for (const item of controls) expect(item.matches(':disabled')).toBe(true);
    expect(container.textContent).toMatch(/啟停/);
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: '溫度設定設定值' })
        .value,
    ).toBe('24');
  });

  it('沒有切換權限時仍顯示警報開關的狀態與下次變更', () => {
    applyReadings({ run: 1, set: 24, ir: 0 }, []);
    applyArming({
      ir: {
        armed: false,
        source: 'schedule',
        changedAt: '2026-12-24T08:00:00',
        next: { armed: true, at: '2026-12-24T18:00:00' },
      },
    });
    const { container } = render(
      <Card permission={{ point: () => false, arming: () => false }} />,
    );
    const arming = screen.getByRole('switch', { name: /警報開關/ });
    expect(arming.matches(':disabled')).toBe(true);
    expect(container.textContent).toMatch(/警報關閉紅外線/);
    expect(container.textContent).toMatch(/下次：12\/24\s18:00 警報開啟/);
  });

  it('只有具備權限的那一種控制可以操作', () => {
    applyReadings({ run: 1, set: 24, ir: 0 }, []);
    render(
      <Card
        permission={{
          point: (_, { id }) => id === 'run',
          arming: () => false,
        }}
      />,
    );
    const usable = screen
      .getAllByRole('switch')
      .filter((item) => !item.matches(':disabled'));
    expect(usable).toHaveLength(1);
    expect(screen.getByRole('textbox').matches(':disabled')).toBe(true);
  });
});
