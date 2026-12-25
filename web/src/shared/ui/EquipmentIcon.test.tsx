// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { EquipmentIcon, isEquipmentAlarmState } from './EquipmentIcon';

afterEach(cleanup);

it('依種類畫出圖形並標示狀態', () => {
  const { container } = render(<EquipmentIcon kind="power" state="running" />);

  const svg = container.querySelector('svg.equipment-icon')!;
  expect(svg.getAttribute('data-state')).toBe('running');
  expect(svg.getAttribute('aria-hidden')).toBe('true');
  expect(svg.querySelector('path')?.getAttribute('d')).toBe(
    'M27 5 10 27h12l-1 16 17-22H26z',
  );
});

it('故障、鳴動與水位異常屬於警報狀態', () => {
  expect(isEquipmentAlarmState('fault')).toBe(true);
  expect(isEquipmentAlarmState('water-low')).toBe(true);
  expect(isEquipmentAlarmState('running')).toBe(false);
});
