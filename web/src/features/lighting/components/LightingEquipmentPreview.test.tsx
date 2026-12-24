// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  emptyAlarm,
  type Equipment,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import { LightingEquipmentPreview } from './LightingEquipmentPreview';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const lamp: Equipment = {
  id: 'lamp',
  name: '走廊燈',
  subsystemId: 'lighting',
  pageId: '1F',
};
const warmth: Point = {
  id: 'temp',
  equipmentId: 'lamp',
  addressId: '',
  pointName: '色溫',
  decode: { kind: 'number' } as Point['decode'],
  writable: true,
  unit: 'K',
  offText: '',
  onText: '',
  alarm: emptyAlarm,
};
const data: EquipmentData = {
  modules: [],
  addresses: [],
  equipment: [lamp],
  points: [warmth],
};

it('綁定色溫後預覽出現與監控相同的色溫滑桿，拖動只在預覽內生效', () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const view = render(
    <LightingEquipmentPreview equipment={lamp} data={data} />,
  );
  expect(screen.queryByRole('slider')).toBeNull();

  const bound: Equipment = {
    ...lamp,
    lighting: {
      colorTemp: {
        mode: 'stepless',
        pointId: 'temp',
        min: 0,
        max: 100,
        kelvinMin: 2700,
        kelvinMax: 6500,
        steps: [],
      },
    } as Equipment['lighting'],
  };
  view.rerender(<LightingEquipmentPreview equipment={bound} data={data} />);
  const slider = screen.getByRole('slider', { name: '走廊燈 色溫' });
  fireEvent.change(slider, { target: { value: '50' } });
  fireEvent.blur(slider);
  expect(screen.getByText('4600K')).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
});
