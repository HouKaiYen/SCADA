// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { EquipmentData } from '../model/equipment';
import type { PointProblem } from '../api/equipment-source';
import { PointRecordingSection } from './PointRecordingSection';

let problems: PointProblem[] = [];
let conflict = false;
let pending = 0;
const release = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../api/edit-locks-source', () => ({ releaseEditLock: release }));
vi.mock('../api/use-sync-status', async (importActual) => ({
  ...(await importActual<typeof import('../api/use-sync-status')>()),
  useSyncStatus: () => ({ problems, conflict, pending }),
}));
afterEach(() => {
  cleanup();
  problems = [];
  conflict = false;
  pending = 0;
  release.mockClear();
});

const analog = { kind: 'analog', decimals: 1 };
const initial = {
  modules: [],
  addresses: [],
  equipment: [
    { id: 'ahu', name: 'AHU-01', subsystemId: 'hvac' },
    { id: 'pump', name: '揚水泵', subsystemId: 'plumbing' },
  ],
  points: [
    { id: 't1', equipmentId: 'ahu', pointName: '送風溫度', decode: analog },
    { id: 't2', equipmentId: 'ahu', pointName: '回風溫度', decode: analog },
    {
      id: 'run',
      equipmentId: 'ahu',
      pointName: '運轉',
      decode: { kind: 'bit' },
    },
    { id: 'p1', equipmentId: 'pump', pointName: '壓力', decode: analog },
  ].map((point) => ({ ...point, unit: '' })),
} as unknown as EquipmentData;

function show() {
  const saved: EquipmentData[] = [];
  function Host() {
    const [data, setData] = useState(initial);
    return (
      <PointRecordingSection
        data={data}
        onChange={(next) => {
          saved.push(next);
          setData(next);
        }}
      />
    );
  }
  const { rerender } = render(<Host />);
  return {
    refresh: () => rerender(<Host />),
    saved,
    histories: () =>
      Object.fromEntries(
        saved.at(-1)!.points.map(({ id, history }) => [id, history]),
      ),
  };
}
const set = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const check = (label: string) => fireEvent.click(screen.getByLabelText(label));
const applyButton = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: /^套用到勾選的/ });

it('篩選後全選，只改篩選結果中的數值點位', () => {
  const { histories } = show();
  expect(screen.queryByLabelText('AHU-01 運轉')).toBeNull();
  set('子系統', 'hvac');
  check('全選篩選結果');
  set('記錄間隔（秒）', '300');
  fireEvent.click(applyButton());
  expect(histories()).toEqual({
    t1: { periodSec: 300 },
    t2: { periodSec: 300 },
    run: undefined,
    p1: undefined,
  });
  expect(screen.getAllByText('每 5 分鐘')).toHaveLength(2);
  expect(screen.getByText(/已套用到 2 個點位/)).toBeTruthy();
  expect(screen.getByText(/每日約 576 筆/)).toBeTruthy();
});

it('勾選後被篩選掉的點位不受影響', () => {
  const { histories } = show();
  check('AHU-01 送風溫度');
  check('揚水泵 壓力');
  set('搜尋設備或點位', '揚水');
  set('記錄方式', 'change');
  expect(applyButton().textContent).toContain('1 個');
  fireEvent.click(applyButton());
  expect(histories()).toMatchObject({ t1: undefined, p1: { changeBy: 0 } });
});

it('沒有勾選或時間太短時不能套用', () => {
  show();
  expect(applyButton().disabled).toBe(true);
  check('揚水泵 壓力');
  expect(applyButton().disabled).toBe(false);
  set('記錄間隔（秒）', '3');
  expect(applyButton().disabled).toBe(true);
  expect(screen.getByRole('alert').textContent).toContain('5 秒');
});

it('設備正由他人編輯而沒存入時，不顯示已套用', () => {
  conflict = true;
  show();
  check('揚水泵 壓力');
  fireEvent.click(applyButton());
  expect(screen.queryByText(/已套用到/)).toBeNull();
});

it('存完後釋放設備的編輯登記，其他人與重新整理後都能立即編輯', () => {
  const { refresh } = show();
  check('全選篩選結果');
  fireEvent.click(applyButton());
  expect(release).not.toHaveBeenCalled();
  pending = 1;
  refresh();
  expect(release).not.toHaveBeenCalled();
  pending = 0;
  refresh();
  expect(release.mock.calls).toEqual([['ahu'], ['pump']]);
});

it('伺服器不接受時說明是哪個點位', () => {
  problems = [{ equipmentId: 'pump', pointId: 'p1', message: '名稱重複' }];
  show();
  expect(screen.getByRole('alert').textContent).toContain('壓力（名稱重複）');
});
