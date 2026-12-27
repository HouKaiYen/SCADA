// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EquipmentData } from '@/features/equipment';
import {
  permittedDimmers,
  permittedSwitches,
  type LightingDimmer,
} from '../model/lighting-controls';
import { type LightingSwitch } from '../model/lighting';
import { LightingEquipmentCards } from './LightingEquipmentCards';

afterEach(cleanup);

const place = { equipmentId: 'l1', equipment: '走廊燈', online: true };
const switches: LightingSwitch[] = [
  {
    ...place,
    id: 'sw',
    name: '開關',
    on: true,
    controllable: true,
    statusOnly: false,
    separateStatus: false,
  },
];
const dimmer: LightingDimmer = {
  ...place,
  id: 'dim',
  name: '亮度',
  kind: 'stepless',
  value: 40,
  unit: '%',
  min: 0,
  max: 100,
  steps: [],
};
const steps: LightingDimmer = {
  ...dimmer,
  id: 'steps',
  name: '段數',
  kind: 'steps',
  value: 2,
  steps: [
    { code: 1, text: '弱' },
    { code: 2, text: '強' },
  ],
};
const data = {
  equipment: [{ id: 'l1', subsystemId: 'lighting' }],
  points: ['sw', 'dim', 'steps'].map((id) => ({ id, equipmentId: 'l1' })),
} as unknown as EquipmentData;

const open = (allowed: (id: string) => boolean) => {
  const permission = {
    point: (_: unknown, { id }: { id: string }) => allowed(id),
    arming: () => false,
  };
  return render(
    <LightingEquipmentCards
      switches={permittedSwitches(switches, data, permission)}
      dimmers={permittedDimmers([dimmer, steps], data, permission)}
      onToggle={vi.fn()}
      onDim={vi.fn()}
    />,
  );
};

describe('照明卡片依權限顯示控制', () => {
  it('沒有控制權限時開關、亮度與檔位反灰，仍看得到目前的值', () => {
    const { container } = open(() => false);
    const locked = [
      screen.getByRole('switch'),
      screen.getByRole('slider'),
      screen.getByRole('button', { name: '強' }),
    ];
    for (const item of locked) expect(item.matches(':disabled')).toBe(true);
    expect(locked[0]!.textContent).toBe('開啟');
    expect(container.textContent).toMatch(/亮度40%/);
    expect(locked[2]!.getAttribute('aria-pressed')).toBe('true');
  });

  it('有開關權但不能調整設定值時，只有開關可操作', () => {
    open((id) => id === 'sw');
    expect(screen.getByRole('switch').matches(':disabled')).toBe(false);
    expect(screen.getByRole('slider').matches(':disabled')).toBe(true);
  });
});
