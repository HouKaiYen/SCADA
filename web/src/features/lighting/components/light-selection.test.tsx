// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Light } from '../model/lighting';
import { LightingEditor } from './LightingEditor';

// 規格 lighting-graphics 的選取、形狀編輯、變形與復原：以真正的圖面操作驗證。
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
vi.mock('../model/lighting-controls', async (original) => ({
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
const areaShape = '500,100 700,100 700,200 500,200';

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
const shapes = () => screen.getAllByRole('button', { name: /，方向鍵移動$/ });
const idOf = (item: Element) =>
  /(\S+)，/.exec(item.getAttribute('aria-label')!)![1];
const shape = (id: string) => shapes().find((item) => idOf(item) === id)!;
const pressed = (items: Element[]) =>
  items.filter((item) => item.getAttribute('aria-pressed') === 'true');
const selected = () => pressed(shapes()).map(idOf);
const handles = (kind: '點' | '線' | '面') =>
  pressed(
    screen.queryAllByRole('button', { name: new RegExp(`^走道${kind}`) }),
  ).map((item) => item.getAttribute('aria-label'));
const at = (id: string) => {
  const circle = shape(id).querySelector('circle');
  return ['cx', 'cy'].map((name) => Number(circle?.getAttribute(name)));
};
const corners = (id = 'L3') =>
  shape(id).querySelector('polygon')?.getAttribute('points');

type Keys = {
  shiftKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
};
type At = readonly [number, number];
const pointerTo = ([clientX, clientY]: At) =>
  fireEvent.pointerMove(window, { clientX, clientY });
const down = (target: Element, [clientX, clientY]: At, keys: Keys = {}) =>
  fireEvent.pointerDown(target, { button: 0, clientX, clientY, ...keys });
function drag(target: Element, from: At, to: At, keys: Keys = {}) {
  down(target, from, keys);
  if (from !== to) pointerTo(to);
  fireEvent.pointerUp(window);
}
const origin: At = [0, 0];
const click = (id: string, keys: Keys = {}) =>
  drag(shape(id), origin, origin, keys);
/** 注音輸入法開啟時，瀏覽器送出的 key 是 Process，只有 code 是實體按鍵。 */
const press = (code: string, keys: Keys = {}) =>
  fireEvent.keyDown(document.body, { key: 'Process', code, ...keys });
const type = (...codes: string[]) => codes.forEach((code) => press(code));
const undo = () => press('KeyZ', { ctrlKey: true });
const redo = () => press('KeyY', { ctrlKey: true });

it('物件模式框選碰到的燈具，不論屬於哪個開關', () => {
  drag(plan(), [50, 50], [550, 300]);
  expect(selected()).toEqual(['L1', 'L2', 'L3']);
  expect(screen.getByText('已選取 3 個燈具，分屬 2 個開關')).toBeTruthy();
  drag(plan(), [250, 50], [350, 150]);
  expect(selected()).toEqual(['L2']);
});

it('Shift 框選加入、Ctrl 框選移出，可從燈具上開始', () => {
  click('L1');
  drag(shape('L3'), [650, 150], [600, 160], { shiftKey: true });
  expect(selected()).toEqual(['L1', 'L3']);
  drag(plan(), [50, 50], [150, 150], { ctrlKey: true });
  expect(selected()).toEqual(['L3']);
});

it('按 B 後可從區域上開始框選，框選中即時標示，Esc 與右鍵取消', () => {
  click('L1');
  press('KeyB');
  expect(screen.getByText('框選：在圖面上拖曳範圍')).toBeTruthy();
  down(shape('L3'), [650, 150]);
  pointerTo([280, 90]);
  expect(selected()).toEqual(['L2', 'L3']);
  press('Escape');
  fireEvent.pointerUp(window);
  expect(selected()).toEqual(['L1']);

  press('KeyB');
  down(plan(), [250, 50]);
  pointerTo([350, 150]);
  fireEvent.pointerDown(plan(), { button: 2 });
  fireEvent.pointerUp(window);
  expect(selected()).toEqual(['L1']);
  expect(screen.queryByText('框選：在圖面上拖曳範圍')).toBeNull();
});

it('點選、Shift 點選、全選、反選與取消選取', () => {
  click('L1');
  click('L3', { shiftKey: true });
  expect(selected()).toEqual(['L1', 'L3']);
  press('KeyI', { ctrlKey: true });
  expect(selected()).toEqual(['L2']);
  press('KeyA');
  expect(selected()).toEqual(['L1', 'L2', 'L3']);
  click('L2');
  expect(selected()).toEqual(['L2']);
  press('KeyA');
  press('KeyA', { altKey: true });
  expect(selected()).toEqual([]);
  click('L1');
  drag(plan(), [900, 700], [900, 700]);
  expect(selected()).toEqual([]);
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

it('編輯模式框住兩個角點，按 G 只移動它們，不影響其他燈具', () => {
  click('L3');
  press('Tab');
  drag(plan(), [650, 50], [750, 300]);
  expect(handles('點')).toEqual(['走道點 2', '走道點 3']);
  pointerTo([750, 300]);
  press('KeyG');
  pointerTo([790, 300]);
  down(plan(), [790, 300]);
  expect(corners()).toBe('500,100 740,100 740,200 500,200');
  expect(handles('點')).toEqual(['走道點 2', '走道點 3']);

  drag(plan(), [50, 50], [550, 150], { shiftKey: true });
  expect(handles('點')).toEqual(['走道點 1', '走道點 2', '走道點 3']);
  press('ArrowUp');
  expect([at('L1'), at('L2')]).toEqual([
    [100, 100],
    [300, 100],
  ]);
  press('Tab');
  expect(selected()).toEqual(['L3']);
  undo();
  undo();
  expect(corners()).toBe(areaShape);
});

it('沒有選取區域時編輯全部區域，Tab 只在圖面與沒有焦點時切換', () => {
  press('Digit1');
  drag(plan(), [450, 50], [550, 150]);
  expect(handles('點')).toEqual(['走道點 1']);
  press('Tab');
  expect(screen.queryAllByRole('button', { name: /^走道點/ })).toEqual([]);

  const list = screen.getByRole('button', { name: /^L1 L1燈/ });
  expect(fireEvent.keyDown(list, { code: 'Tab' })).toBe(true);
  expect(fireEvent.keyDown(plan(), { code: 'Tab' })).toBe(false);
  // 由側邊清單改選時回到物件模式
  fireEvent.click(list);
  expect(selected()).toEqual(['L1']);
});

it('線模式選整條線，面模式碰到就選取，切換時保留完整的元素', () => {
  press('Digit2');
  drag(plan(), [650, 50], [750, 300]);
  expect(handles('線')).toEqual(['走道線 2']);
  // 沒有整條在框內的線時取碰到的線
  drag(plan(), [550, 50], [600, 150]);
  expect(handles('線')).toEqual(['走道線 1']);
  press('Digit1');
  expect(handles('點')).toEqual(['走道點 1', '走道點 2']);
  press('Digit3');
  expect(handles('面')).toEqual([]);
  drag(plan(), [450, 50], [510, 110]);
  expect(handles('面')).toEqual(['走道面']);
});

it('輸入數值精確移動、旋轉與縮放，沿軸縮放只改一個方向', () => {
  click('L3');
  type('KeyG', 'KeyX', 'Digit5', 'Digit0');
  expect(screen.getByText('輸入 50')).toBeTruthy();
  press('Enter');
  expect(corners()).toBe('550,100 750,100 750,200 550,200');
  type('KeyG', 'KeyY', 'Minus', 'Numpad3', 'Digit0', 'Backspace', 'Enter');
  expect(corners()).toBe('550,103 750,103 750,203 550,203');
  undo();
  undo();

  type('KeyR', 'Digit9', 'Digit0', 'Enter');
  expect(corners()).toBe('550,250 550,50 650,50 650,250');
  undo();
  type('KeyS', 'KeyX', 'Digit2', 'Enter');
  expect(corners()).toBe('400,100 800,100 800,200 400,200');
  undo();
  type('KeyS', 'Period', 'Digit5', 'Enter');
  expect(corners()).toBe('550,125 650,125 650,175 550,175');
});

it('以指標旋轉與縮放，結果不超出圖面', () => {
  click('L3');
  pointerTo([700, 150]);
  press('KeyR');
  pointerTo([600, 50]);
  down(plan(), [600, 50]);
  expect(corners()).toBe('550,250 550,50 650,50 650,250');
  undo();

  pointerTo([700, 150]);
  press('KeyS');
  pointerTo([800, 150]);
  expect(corners()).toBe('400,50 800,50 800,250 400,250');
  // 放大到放不下時維持前一個結果
  pointerTo([9000, 150]);
  expect(corners()).toBe('400,50 800,50 800,250 400,250');
  fireEvent.pointerDown(plan(), { button: 2 });
  expect(corners()).toBe(areaShape);
});

it('Shift+D 複製後跟著指標移動，取消時不留下複本', () => {
  click('L1');
  pointerTo([100, 100]);
  press('KeyD', { shiftKey: true });
  pointerTo([150, 180]);
  expect(shapes()).toHaveLength(4);
  press('Escape');
  expect(shapes()).toHaveLength(3);
  expect(selected()).toEqual(['L1']);

  pointerTo([100, 100]);
  press('KeyD', { shiftKey: true });
  pointerTo([150, 180]);
  down(plan(), [150, 180]);
  expect(selected()).toEqual(['L-01']);
  expect(at('L-01')).toEqual([150, 180]);
  expect(at('L1')).toEqual([100, 100]);
  undo();
  expect(shapes()).toHaveLength(3);
});

it('X 或 Delete 刪除燈具或角點，輪廓至少保留三點', () => {
  click('L3');
  press('Digit1');
  drag(plan(), [450, 50], [550, 150]);
  press('KeyX');
  expect(corners()).toBe('700,100 700,200 500,200');
  drag(plan(), [650, 50], [750, 150]);
  press('Delete');
  expect(corners()).toBe('700,100 700,200 500,200');
  press('KeyA');
  press('KeyX');
  expect(shapes().map(idOf)).toEqual(['L1', 'L2']);
});

it('Ctrl+Z 逐步復原拖曳與刪除，Ctrl+Y 重做', () => {
  drag(plan(), [50, 50], [400, 300]);
  down(shape('L1'), [100, 100]);
  pointerTo([110, 100]);
  pointerTo([150, 100]);
  fireEvent.pointerUp(window);
  expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  press('Delete');
  expect(shapes().map(idOf)).toEqual(['L3']);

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
  pointerTo([40, 0]);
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
  // 在名稱欄位打字不觸發快捷鍵
  fireEvent.keyDown(name(), { code: 'KeyX' });
  expect(shapes()).toHaveLength(3);

  fireEvent.click(screen.getByRole('button', { name: /^L2 L2燈/ }), {
    ctrlKey: true,
  });
  expect(selected()).toEqual(['L1', 'L2']);
  fireEvent.click(screen.getByRole('button', { name: '刪除 2 個燈具' }));
  expect(shapes()).toHaveLength(1);
  undo();
  expect(shapes()).toHaveLength(3);
});

it('切換說明文字時仍保留位置，圖面不跳動', () => {
  const hints = () =>
    screen.getAllByText('框選').map((item) => item.closest('p')!);
  const visible = () => hints().map((item) => item.dataset.hidden === 'false');
  expect(visible()).toEqual([true, false]);
  click('L3');
  press('KeyG');
  expect(screen.getByText(/移動中/)).toBeTruthy();
  expect(visible()).toEqual([false, false]);
  press('Escape');
  press('Tab');
  expect(visible()).toEqual([false, true]);
});

it('拖曳軸向箭頭只沿該軸移動', () => {
  click('L1');
  drag(screen.getByLabelText('沿 X 軸移動'), [150, 100], [190, 160]);
  expect(at('L1')).toEqual([140, 100]);
  drag(screen.getByLabelText('沿 Y 軸移動'), [140, 50], [190, 80]);
  expect(at('L1')).toEqual([140, 130]);
});

it('點模式拖曳＋新增角點，只點一下不新增，雙擊角點刪除', () => {
  click('L3');
  press('Digit1');
  const add = () => document.querySelector('.light-handles__add')!;
  drag(add(), [600, 100], [600, 100]);
  expect(corners()).toBe(areaShape);
  drag(add(), [600, 100], [600, 60]);
  expect(corners()).toBe('500,100 600,60 700,100 700,200 500,200');
  expect(handles('點')).toEqual(['走道點 2']);
  fireEvent.doubleClick(screen.getByRole('button', { name: '走道點 2' }));
  expect(corners()).toBe(areaShape);
  undo();
  undo();
  expect(corners()).toBe(areaShape);
});
