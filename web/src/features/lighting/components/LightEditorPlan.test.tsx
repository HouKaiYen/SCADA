// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Light } from '../model/lighting';
import { LightEditorPlan } from './LightEditorPlan';

const light = {
  id: 'L1',
  switchId: 's1',
  name: '大廳',
  kind: 'area',
  points: [
    { x: 400, y: 300 },
    { x: 600, y: 300 },
    { x: 600, y: 500 },
  ],
} as Light;

function open() {
  const onChange = vi.fn();
  const onSelect = vi.fn();
  render(
    <LightEditorPlan
      pageName="1F"
      image={{ src: '', width: 1000, height: 800, alt: '' }}
      lights={[light]}
      selectedIds={['L1']}
      isHighlighted={() => false}
      onSelect={onSelect}
      onPreview={() => {}}
      onMoved={() => {}}
      onChange={onChange}
    />,
  );
  return { onChange, onSelect };
}

/** 注音輸入法開啟時，瀏覽器送出的 key 是 Process，只有 code 是實體按鍵。 */
const zhuyin = (code: string) =>
  fireEvent.keyDown(document.body, { key: 'Process', keyCode: 229, code });

// 測試環境沒有版面，畫面像素與圖面座標相同
beforeEach(() => {
  const matrix = { a: 1, d: 1, e: 0, f: 0 };
  Object.assign(SVGElement.prototype, { getScreenCTM: () => matrix });
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(SVGElement.prototype, 'getScreenCTM');
});

it('注音輸入法開啟時快捷鍵仍可切換模式與移動', () => {
  const { onChange, onSelect } = open();
  const pressed = (name: RegExp) =>
    screen.getByRole('button', { name }).getAttribute('aria-pressed');

  zhuyin('Digit2');
  expect(pressed(/^線/)).toBe('true');
  zhuyin('Digit3');
  expect(pressed(/^面/)).toBe('true');

  zhuyin('KeyA');
  zhuyin('ArrowRight');
  expect(onChange).toHaveBeenCalledOnce();
  zhuyin('KeyG');
  zhuyin('KeyX');
  expect(screen.getByText(/沿 X 軸移動/)).toBeTruthy();
  zhuyin('Escape');
  expect(screen.queryByText(/沿 X 軸移動/)).toBeNull();
  zhuyin('Tab');
  expect(pressed(/^物件/)).toBe('true');
  zhuyin('Escape');
  expect(onSelect).toHaveBeenCalledWith([]);
});
