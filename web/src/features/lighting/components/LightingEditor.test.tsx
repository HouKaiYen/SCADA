// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { answerConfirm } from '@/shared/test';
import { ConflictError } from '@/shared/api';
import type { Light } from '../model/lighting';
import { LightingEditor } from './LightingEditor';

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
vi.mock('./LightEditorPlan', () => ({
  LightEditorPlan: ({ onSelect }: { onSelect: (ids: string[]) => void }) => (
    <button type="button" onClick={() => onSelect(['L1'])}>
      圖面選取
    </button>
  ),
}));

const light = (id: string, switchId: string): Light =>
  ({ id, switchId, name: '', kind: 'point', x: 1, y: 1 }) as Light;

beforeEach(() => {
  store.lights = [light('L1', 's1'), light('L9', 'gone')];
  store.save.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function open() {
  const onDirtyChange = vi.fn();
  const view = (dirty: boolean) => (
    <MemoryRouter>
      <LightingEditor
        floor={{ id: 'f1', name: '1F' } as never}
        image={{ src: '', width: 1515, height: 1080, alt: '' }}
        dirty={dirty}
        onDirtyChange={(next) => {
          onDirtyChange(next);
          result.rerender(view(next));
        }}
      />
    </MemoryRouter>
  );
  const result = render(view(false));
  return onDirtyChange;
}
const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>('button', { name });

it('在開關下新增燈具、改名後儲存', async () => {
  const onDirtyChange = open();
  expect(button('儲存').disabled).toBe(true);

  fireEvent.click(screen.getAllByRole('button', { name: '＋ 點燈' })[1]);
  const name = screen.getByRole('textbox', { name: /點燈名稱/ });
  fireEvent.change(name, { target: { value: '門口燈' } });
  expect(name).toHaveProperty('value', '門口燈');
  expect(screen.getByText('有未儲存的變更。')).toBeTruthy();

  fireEvent.click(button('儲存'));
  expect(
    await screen.findByText('已儲存，監控圖控重新載入後更新。'),
  ).toBeTruthy();
  expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  expect(store.save.mock.lastCall![1]).toHaveLength(3);
});

it('儲存途中又新增燈具時仍標示未儲存', async () => {
  let finish: () => void = () => undefined;
  store.save.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const onDirtyChange = open();
  const add = () =>
    fireEvent.click(screen.getAllByRole('button', { name: '＋ 點燈' })[1]);
  add();
  fireEvent.click(button('儲存'));
  add();
  await act(async () => {
    finish();
    await Promise.resolve();
  });
  expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  expect(screen.getByText('有未儲存的變更。')).toBeTruthy();
  expect(screen.queryByText('已儲存，監控圖控重新載入後更新。')).toBeNull();
});

it('儲存被他人更新擋下時顯示原因', async () => {
  store.save.mockRejectedValue(new ConflictError(undefined as never));
  open();
  fireEvent.click(screen.getAllByRole('button', { name: '＋ 區域' })[0]);
  fireEvent.click(button('儲存'));

  expect((await screen.findByRole('alert')).textContent).toBe(
    '這個頁面已被其他人更新，請重新讀取後再修改。',
  );
});

it('版面引用的項目已刪除時顯示伺服器訊息', async () => {
  const message = '有設備或點位已不存在，請重新讀取圖控版面。';
  store.save.mockRejectedValue(new ConflictError('missingReference', message));
  open();
  fireEvent.click(screen.getAllByRole('button', { name: '＋ 區域' })[0]);
  fireEvent.click(button('儲存'));

  expect((await screen.findByRole('alert')).textContent).toBe(message);
});

it('收合開關會取消選取，從圖面選取時展開', () => {
  open();
  // 設定區在清單之外且一直保留，選取時清單不移動
  const settings = () => document.querySelector('.light-selection');
  expect(settings()).toBeTruthy();
  fireEvent.click(button(/^L1/));
  expect(settings()?.contains(button('刪除 L1'))).toBe(true);
  expect(settings()?.contains(button(/^L1/))).toBe(false);

  fireEvent.click(button('全部收合'));
  expect(screen.queryByRole('button', { name: '刪除 L1' })).toBeNull();
  expect(button('全部展開')).toBeTruthy();
  fireEvent.click(button('圖面選取'));
  expect(button('刪除 L1')).toBeTruthy();

  fireEvent.click(button(/大廳開關/));
  expect(screen.queryByRole('button', { name: '刪除 L1' })).toBeNull();
});

it('開關已移除的燈具可改放，恢復預設先確認', async () => {
  open();
  fireEvent.click(button(/^L9/));
  fireEvent.change(screen.getByRole('combobox', { name: '移到開關' }), {
    target: { value: 's2' },
  });
  expect(screen.queryByRole('region', { name: '開關已移除' })).toBeNull();

  fireEvent.click(button('刪除 L9'));
  expect(screen.queryByRole('button', { name: /^L9/ })).toBeNull();
  fireEvent.click(button('恢復本頁預設'));
  expect(await answerConfirm(false)).toContain('儲存後才會生效');
});
