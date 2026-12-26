// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LightingGraphic } from './LightingGraphic';

const clearControlError = vi.hoisted(() => vi.fn());
vi.mock('../hooks/use-lighting-controls', () => ({
  useLightingControls: () => ({
    switches: [],
    dimmers: [],
    colorTemps: [],
    toggle: vi.fn(),
    dim: vi.fn(),
    controlError: '設備未回應',
    clearControlError,
  }),
}));
vi.mock('../api/lighting-store', () => ({ loadLights: () => [] }));

afterEach(cleanup);

it('控制失敗的原因顯示在右下角，不插入圖面與卡片之間', () => {
  const { container } = render(
    <LightingGraphic
      floor={{ id: 'f1', name: '1F' } as never}
      image={{ src: '', width: 100, height: 100, alt: '' } as never}
    />,
  );
  const reason = screen.getByText('設備未回應');
  expect(container.contains(reason)).toBe(false);
  expect(reason.closest('.toast-area')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /關閉/ }));
  expect(clearControlError).toHaveBeenCalledOnce();
});
