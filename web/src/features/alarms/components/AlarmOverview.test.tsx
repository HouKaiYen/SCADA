// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AlarmGroup } from '../model/alarm-groups';
import type { AlarmRow } from '../model/alarm-rows';
import { AlarmOverview } from './AlarmOverview';

vi.mock('@/features/subsystems', () => ({
  SubsystemSelect: () => null,
}));
afterEach(cleanup);

const row = (key: string, extra: object = {}) =>
  ({
    key,
    point: { id: key, pointName: `點${key}` },
    equipment: { id: 'e', name: '設備', subsystemId: 'fire', pageId: 'f1' },
    level: '一般',
    condition: '觸發時',
    text: `文字${key}`,
    ...extra,
  }) as unknown as AlarmRow;
const rows = [
  row('a'),
  row('b'),
  row('c', { level: undefined }),
  row('d', { problem: '缺條件' }),
];
const groups = [
  { id: 'g', name: '群組一', level: '重大', members: [] },
] as unknown as AlarmGroup[];
const site = {
  enabledSubsystems: [],
  homePages: [{ id: 'f1', name: '1F' }],
  subsystemName: () => '消防',
  pageName: () => '1F',
} as never;

function open() {
  const actions = {
    onOpenPoint: vi.fn(),
    onSetLevel: vi.fn(),
    onGroup: vi.fn(),
    onFloorGroups: vi.fn(),
    onJoin: vi.fn(),
  };
  render(
    <AlarmOverview
      rows={rows}
      groups={groups}
      site={site}
      pointHref={(equipmentId, pointId) => `#${equipmentId}/${pointId}`}
      {...actions}
    />,
  );
  return actions;
}
const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>('button', { name });
const all = () => screen.getByRole('checkbox', { name: '選取目前列出的警報' });

it('選取後批次改等級、建立群組或加入群組，操作後清除選取', () => {
  const actions = open();
  expect(screen.getByText('已選 0 則')).toBeTruthy();
  expect(button('套用').disabled).toBe(true);

  fireEvent.click(all());
  expect(screen.getByText('已選 2 則')).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: '等級改為' }), {
    target: { value: '提示' },
  });
  fireEvent.click(button('套用'));
  expect(actions.onSetLevel).toHaveBeenCalledWith(rows.slice(0, 2), '提示');
  expect(screen.getByText('已選 0 則')).toBeTruthy();

  fireEvent.click(all());
  fireEvent.click(button('建立為一個群組'));
  expect(actions.onGroup).toHaveBeenCalledWith(rows.slice(0, 2));
  fireEvent.click(all());
  fireEvent.click(button('依樓層批次建立群組'));
  expect(actions.onFloorGroups).toHaveBeenCalledWith(rows.slice(0, 2));
  fireEvent.click(all());
  fireEvent.change(
    screen.getByRole('combobox', { name: '將選取的警報加入既有群組' }),
    { target: { value: 'g' } },
  );
  expect(actions.onJoin).toHaveBeenCalledWith(rows.slice(0, 2), 'g');
  expect(screen.getByText('已選 0 則')).toBeTruthy();
});

it('切換顯示分類並開啟點位', () => {
  const actions = open();
  fireEvent.click(screen.getByRole('link', { name: '點a' }));
  expect(actions.onOpenPoint).toHaveBeenCalledWith('e', 'a');

  fireEvent.click(button(/^設定不完整（1/));
  expect(screen.getByText('缺條件')).toBeTruthy();
  expect(screen.queryByText(/已選/)).toBeNull();
  fireEvent.click(button(/^未設警報（1/));
  expect(screen.getByRole('link', { name: '點c' })).toBeTruthy();
});
