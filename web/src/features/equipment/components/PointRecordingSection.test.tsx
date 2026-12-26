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
const saveButton = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: /^儲存/ });

it('每個點位各自選擇記錄方式，一次儲存', () => {
  const { saved, histories } = show();
  expect(screen.queryByLabelText('AHU-01 運轉 記錄方式')).toBeNull();
  expect(saveButton().disabled).toBe(true);
  set('AHU-01 送風溫度 記錄方式', 'period');
  set('AHU-01 送風溫度 記錄間隔（秒）', '300');
  set('揚水泵 壓力 記錄方式', 'change');
  expect(saved).toHaveLength(0);
  expect(screen.getAllByText('未儲存')).toHaveLength(2);
  expect(screen.getByText(/每日約 288 筆/)).toBeTruthy();
  fireEvent.click(saveButton());
  expect(saved).toHaveLength(1);
  expect(histories()).toEqual({
    t1: { periodSec: 300 },
    t2: undefined,
    run: undefined,
    p1: { changeBy: 0 },
  });
  expect(screen.queryByText('未儲存')).toBeNull();
  expect(screen.getByText('已儲存 2 個點位')).toBeTruthy();
});

it('改回原本的設定就不算變更，也可以全部取消', () => {
  const { saved } = show();
  set('AHU-01 送風溫度 記錄方式', 'period');
  set('AHU-01 送風溫度 記錄方式', 'none');
  expect(screen.queryByText('未儲存')).toBeNull();
  set('揚水泵 壓力 記錄方式', 'both');
  fireEvent.click(screen.getByRole('button', { name: '取消變更' }));
  expect(
    screen.getByLabelText<HTMLSelectElement>('揚水泵 壓力 記錄方式').value,
  ).toBe('none');
  expect(saved).toHaveLength(0);
});

it('任一列時間太短時不能儲存，並在該列說明', () => {
  show();
  set('AHU-01 送風溫度 記錄方式', 'change');
  set('揚水泵 壓力 記錄方式', 'period');
  set('揚水泵 壓力 記錄間隔（秒）', '3');
  expect(saveButton().disabled).toBe(true);
  const alert = screen.getByRole('alert');
  expect(alert.textContent).toContain('5 秒');
  expect(alert.closest('tr')!.textContent).toContain('壓力');
});

it('勾選後把同一設定填入篩選結果，儲存前仍可逐列調整', () => {
  const { saved, histories } = show();
  expect(screen.queryByRole('group', { name: '一起設成' })).toBeNull();
  check('揚水泵 壓力');
  set('子系統', 'hvac');
  expect(screen.queryByRole('group', { name: '一起設成' })).toBeNull();
  check('全選篩選結果');
  set('一起設成 記錄間隔（秒）', '300');
  fireEvent.click(screen.getByRole('button', { name: '填入勾選的 2 個' }));
  expect(saved).toHaveLength(0);
  set('AHU-01 回風溫度 記錄間隔（秒）', '600');
  fireEvent.click(saveButton());
  expect(histories()).toEqual({
    t1: { periodSec: 300 },
    t2: { periodSec: 600 },
    run: undefined,
    p1: undefined,
  });
});

it('換篩選條件後，先前的修改仍保留並說明', () => {
  const { histories } = show();
  set('AHU-01 送風溫度 記錄方式', 'change');
  set('搜尋設備或點位', '揚水');
  expect(screen.getByText(/1 個不在目前清單中/)).toBeTruthy();
  fireEvent.click(saveButton());
  expect(histories()).toMatchObject({ t1: { changeBy: 0 } });
});

it('設備正由他人編輯而沒存入時，不顯示已儲存', () => {
  conflict = true;
  show();
  set('揚水泵 壓力 記錄方式', 'change');
  fireEvent.click(saveButton());
  expect(screen.queryByText(/已儲存/)).toBeNull();
});

it('存完後釋放設備的編輯登記，其他人與重新整理後都能立即編輯', () => {
  const { refresh } = show();
  set('AHU-01 送風溫度 記錄方式', 'change');
  set('揚水泵 壓力 記錄方式', 'change');
  fireEvent.click(saveButton());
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
