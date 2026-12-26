// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Light } from '../model/lighting';
import { LightingEditor } from './LightingEditor';

// 規格 lighting-graphics「跨開關選取」「復原與重做」：以真正的圖面操作驗證。
const store = vi.hoisted(() => ({
  lights: [] as unknown[],
  save: vi.fn(),
}));
vi.mock('../api/lighting-store', () => ({
  loadLights: () => store.lights,
  saveLights: store.save,
}));
vi.mock('@/features/equipment', async (original) => ({
  ...(await original<object>()),
  loadEquipmentData: () => ({}),
}));
vi.mock('../model/lighting', async (original) => ({
  ...(await original<object>()),
  lightingSwitches: () => [
    { id: 's1', name: '大廳開關', equipment: '照明盤' },
    { id: 's2', name: '走道開關', equipment: '照明盤' },
  ],
}));

const point = (id: string, switchId: string, x: number, y: number): Light => ({
  id,
  switchId,
  name: `${id}燈`,
  kind: 'point',
  x,
  y,
});
const area: Light = {
  id: 'L3',
  switchId: 's2',
  name: '走道',
  kind: 'area',
  points: [
    { x: 500, y: 100 },
    { x: 700, y: 100 },
    { x: 700, y: 200 },
    { x: 500, y: 200 },
  ],
};

const onDirtyChange = vi.fn();
beforeEach(() => {
  store.lights = [
    point('L1', 's1', 100, 100),
    point('L2', 's2', 300, 100),
    area,
  ];
  store.save.mockReset().mockResolvedValue(undefined);
  onDirtyChange.mockReset();
  // 畫面像素與圖面座標相同
  const matrix = { a: 1, d: 1, e: 0, f: 0 };
  Object.assign(SVGElement.prototype, { getScreenCTM: () => matrix });
  render(
    <MemoryRouter>
      <LightingEditor
        floor={{ id: 'f1', name: '1F' } as never}
        image={{ src: '', width: 1000, height: 800, alt: '' }}
        dirty
        onDirtyChange={onDirtyChange}
      />
    </MemoryRouter>,
  );
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(SVGElement.prototype, 'getScreenCTM');
});

const plan = () => screen.getByLabelText('1F 照明編輯圖面');
const shape = (id: string) =>
  screen.getByRole('button', { name: new RegExp(` ${id}，方向鍵移動`) });
const selected = () =>
  ['L1', 'L2', 'L3'].filter(
    (id) =>
      screen
        .queryByRole('button', { name: new RegExp(` ${id}，方向鍵移動`) })
        ?.getAttribute('aria-pressed') === 'true',
  );
const at = (id: string) => {
  const circle = shape(id).querySelector('circle');
  return [
    Number(circle?.getAttribute('cx')),
    Number(circle?.getAttribute('cy')),
  ];
};
type Keys = { shiftKey?: boolean; ctrlKey?: boolean };
function drag(
  target: Element,
  [x1, y1]: readonly [number, number],
  [x2, y2]: readonly [number, number],
  keys: Keys = {},
) {
  fireEvent.pointerDown(target, {
    button: 0,
    clientX: x1,
    clientY: y1,
    ...keys,
  });
  if (x1 !== x2 || y1 !== y2)
    fireEvent.pointerMove(window, { clientX: x2, clientY: y2, ...keys });
  fireEvent.pointerUp(window, { clientX: x2, clientY: y2, ...keys });
}
const click = (id: string, keys: Keys = {}) =>
  drag(shape(id), [0, 0], [0, 0], keys);
const press = (code: string, keys: Keys & { repeat?: boolean } = {}) =>
  fireEvent.keyDown(document.body, { key: 'Process', code, ...keys });
const undo = () => press('KeyZ', { ctrlKey: true });
const redo = () => press('KeyY', { ctrlKey: true });

it('從空白處拖曳框選不同開關的燈具，只選到完全框住的', () => {
  drag(plan(), [50, 50], [600, 300]);
  expect(selected()).toEqual(['L1', 'L2']);
  expect(screen.getByText('已選取 2 個燈具，分屬 2 個開關')).toBeTruthy();

  drag(plan(), [450, 50], [750, 300]);
  expect(selected()).toEqual(['L3']);
  drag(plan(), [250, 50], [350, 150], { shiftKey: true });
  expect(selected()).toEqual(['L2', 'L3']);
});

it('框選中即時標示，按 Esc 取消並保留原本的選取', () => {
  click('L3');
  fireEvent.pointerDown(plan(), { button: 0, clientX: 50, clientY: 50 });
  fireEvent.pointerMove(window, { clientX: 350, clientY: 150 });
  expect(selected()).toEqual(['L1', 'L2']);
  press('Escape');
  fireEvent.pointerUp(window, { clientX: 350, clientY: 150 });
  expect(selected()).toEqual(['L3']);
});

it('Shift 點選加入或移除，點空白處取消選取', () => {
  click('L1');
  click('L3', { shiftKey: true });
  expect(selected()).toEqual(['L1', 'L3']);
  click('L1', { shiftKey: true });
  expect(selected()).toEqual(['L3']);
  drag(plan(), [900, 700], [900, 700]);
  expect(selected()).toEqual([]);
});

it('按住 Shift 可從區域上開始框選', () => {
  drag(shape('L3'), [650, 50], [50, 150], { shiftKey: true });
  expect(selected()).toEqual(['L1', 'L2']);
});

it('一起拖曳時保持相對位置，任何一個都不超出圖面', () => {
  drag(plan(), [50, 50], [400, 300]);
  drag(shape('L2'), [300, 100], [320, 130]);
  expect([at('L1'), at('L2')]).toEqual([
    [120, 130],
    [320, 130],
  ]);
  drag(shape('L2'), [320, 130], [0, 130]);
  expect([at('L1'), at('L2')]).toEqual([
    [21, 130],
    [221, 130],
  ]);
});

it('點一下多選中的燈具會改為只選它', () => {
  press('KeyA');
  expect(selected()).toEqual(['L1', 'L2', 'L3']);
  click('L2');
  expect(selected()).toEqual(['L2']);
});

it('Ctrl+Z 逐步復原拖曳與刪除，Ctrl+Y 重做', () => {
  drag(plan(), [50, 50], [400, 300]);
  fireEvent.pointerDown(shape('L1'), { button: 0, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(window, { clientX: 110, clientY: 100 });
  fireEvent.pointerMove(window, { clientX: 150, clientY: 100 });
  fireEvent.pointerUp(window, { clientX: 150, clientY: 100 });
  expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  press('Delete');
  expect(screen.queryByRole('button', { name: / L1，/ })).toBeNull();

  undo();
  expect([at('L1'), at('L2')]).toEqual([
    [150, 100],
    [350, 100],
  ]);
  undo();
  expect(at('L1')).toEqual([100, 100]);
  // 回到已儲存的內容就沒有未儲存的變更
  expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  redo();
  expect(at('L1')).toEqual([150, 100]);
});

it('取消的移動不留下復原步驟，按住方向鍵算一步', () => {
  click('L1');
  press('ArrowRight');
  press('KeyG');
  fireEvent.pointerMove(window, { clientX: 40, clientY: 0 });
  press('Escape');
  expect(at('L1')).toEqual([102, 100]);
  press('ArrowDown');
  press('ArrowDown', { repeat: true });
  press('ArrowDown', { repeat: true });
  expect(at('L1')).toEqual([102, 106]);
  undo();
  expect(at('L1')).toEqual([102, 100]);
  undo();
  expect(at('L1')).toEqual([100, 100]);
});

it('改名連續輸入算一步，側邊也可多選並一次刪除', () => {
  click('L1');
  const name = () => screen.getByRole('textbox', { name: /名稱/ });
  fireEvent.change(name(), { target: { value: '門' } });
  fireEvent.change(name(), { target: { value: '門口' } });
  undo();
  expect(name()).toHaveProperty('value', 'L1燈');

  fireEvent.click(screen.getByRole('button', { name: /^L2 L2燈/ }), {
    ctrlKey: true,
  });
  expect(selected()).toEqual(['L1', 'L2']);
  fireEvent.click(screen.getByRole('button', { name: '刪除 2 個燈具' }));
  expect(screen.getAllByRole('button', { name: /方向鍵移動/ })).toHaveLength(1);
  undo();
  expect(screen.getAllByRole('button', { name: /方向鍵移動/ })).toHaveLength(3);
});
