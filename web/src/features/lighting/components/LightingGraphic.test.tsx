// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LightingGraphic } from './LightingGraphic';

const clearControlError = vi.hoisted(() => vi.fn());
const switches = vi.hoisted(() => [
  {
    id: 's1',
    equipmentId: 'e1',
    equipment: '走廊燈',
    on: false,
    online: false,
  },
  { id: 's2', equipmentId: 'e2', equipment: '大廳燈', on: false, online: true },
]);
vi.mock('../hooks/use-lighting-controls', () => ({
  useLightingControls: () => ({
    switches,
    dimmers: [],
    colorTemps: [],
    toggle: vi.fn(),
    dim: vi.fn(),
    controlError: '設備未回應',
    clearControlError,
  }),
}));
vi.mock('../api/lighting-store', () => ({
  loadLights: () =>
    ['s1', 's2'].map((switchId, index) => ({
      id: `L${index}`,
      name: `燈${index}`,
      switchId,
      kind: 'point',
      x: 10,
      y: 10,
    })),
}));
vi.mock('./LightingEquipmentCards', () => ({
  LightingEquipmentCards: () => null,
  cardId: (id: string) => id,
}));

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

it('圖例在平面圖上方，說明開啟、關閉、離線與控制範圍', () => {
  render(
    <LightingGraphic
      floor={{ id: 'f1', name: '1F' } as never}
      image={{ src: '', width: 100, height: 100, alt: '' } as never}
    />,
  );
  const legend = screen.getByRole('list', { name: '本頁圖例' });
  for (const text of ['已開啟', '已關閉', '離線', '控制範圍'])
    expect(legend.textContent).toContain(text);
  expect(
    legend.compareDocumentPosition(
      screen.getByRole('img', { name: /1F 照明/ }),
    ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

it('離線的燈具與已關閉的燈具外觀不同', () => {
  const { container } = render(
    <LightingGraphic
      floor={{ id: 'f1', name: '1F' } as never}
      image={{ src: '', width: 100, height: 100, alt: '' } as never}
    />,
  );
  const [offline, off] = container.querySelectorAll(
    '.lighting-preview__circuit',
  );
  expect(offline.getAttribute('data-offline')).toBe('true');
  expect(off.getAttribute('data-offline')).toBeNull();
});
