// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { LightingDimmer } from '../model/lighting-controls';
import { LightingEquipmentCards } from './LightingEquipmentCards';

afterEach(cleanup);

const temp: LightingDimmer = {
  id: 'temp',
  name: '色溫',
  equipmentId: 'lamp',
  equipment: '走廊燈',
  kind: 'stepless',
  value: 0,
  unit: 'K',
  min: 0,
  max: 100,
  kelvin: { min: 2700, max: 6500 },
  steps: [],
  online: true,
};

function open(
  colorTemps: readonly LightingDimmer[],
  dimmers: readonly LightingDimmer[] = [],
) {
  const onDim = vi.fn();
  render(
    <LightingEquipmentCards
      switches={[]}
      dimmers={dimmers}
      colorTemps={colorTemps}
      onToggle={vi.fn()}
      onDim={onDim}
    />,
  );
  return onDim;
}

it('只綁色溫的燈也有卡片；滑桿拉到中間顯示 4600K 並寫入 50', () => {
  const onDim = open([temp]);
  const slider = screen.getByRole('slider', { name: '走廊燈 色溫' });
  fireEvent.change(slider, { target: { value: '50' } });
  expect(screen.getByText('4600K')).toBeTruthy();
  fireEvent.blur(slider);
  expect(onDim).toHaveBeenCalledExactlyOnceWith('temp', 50);
});

it('按鍵色溫每檔一個按鈕，按下寫入該檔的值', () => {
  const onDim = open([
    {
      ...temp,
      kind: 'steps',
      kelvin: undefined,
      steps: [
        { code: 0, text: '暖光', kelvin: 2700 },
        { code: 50, text: '自然', kelvin: 4000 },
        { code: 100, text: '冷光', kelvin: 6500 },
      ],
    },
  ]);
  expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
    '暖光',
    '自然',
    '冷光',
  ]);
  fireEvent.click(screen.getByRole('button', { name: '自然' }));
  expect(onDim).toHaveBeenCalledExactlyOnceWith('temp', 50);
});

it('沒有設定色溫的燈不顯示色溫控制', () => {
  open([], [{ ...temp, id: 'dim', name: '調光', kelvin: undefined }]);
  expect(screen.getAllByRole('slider')).toHaveLength(1);
  expect(screen.queryByText('色溫')).toBeNull();
});
