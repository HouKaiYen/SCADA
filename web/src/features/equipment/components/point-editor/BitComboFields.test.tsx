// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useState } from 'react';
import { emptyAlarm } from '@/features/equipment/model/point-draft';
import {
  type EquipmentData,
  type Point,
} from '@/features/equipment/model/equipment';
import { toBitCombo } from '@/features/equipment/model/bit-combo';
import { ComboDecodeFields } from './BitComboFields';

afterEach(cleanup);

const base: Point = {
  id: 'p',
  addressId: 'di-0',
  equipmentId: 'e',
  pointName: '樓層',
  writable: false,
  decode: { kind: 'bit' },
  offText: '',
  onText: '',
  unit: '',
  alarm: emptyAlarm,
};

const data: EquipmentData = {
  modules: [],
  equipment: [],
  addresses: [0, 1, 2, 3].map((offset) => ({
    id: `di-${offset}`,
    moduleId: 'm',
    area: 'discreteInput',
    offset,
    note: '',
  })),
  points: [],
};

function Editor() {
  const [point, setPoint] = useState(() => toBitCombo(base, data));
  if (point.decode.kind !== 'bitCombo') return null;
  return (
    <ComboDecodeFields
      point={point}
      decode={point.decode}
      data={data}
      onChange={(decode) => setPoint({ ...point, decode })}
    />
  );
}

const value = (name: string) =>
  (screen.getByRole('combobox', { name }) as HTMLSelectElement).value;

it('選 4 個位元時依序帶入位址，組合由工程人員加入', () => {
  render(<Editor />);
  fireEvent.change(screen.getByRole('combobox', { name: '位元數' }), {
    target: { value: '4' },
  });
  expect([value('位元 2'), value('位元 3'), value('位元 4')]).toEqual([
    'di-1',
    'di-2',
    'di-3',
  ]);
  fireEvent.click(screen.getByRole('button', { name: '新增組合' }));
  const codes = () =>
    screen
      .getAllByRole('textbox', { name: '組合位元' })
      .map((item) => (item as HTMLInputElement).value);
  expect(codes()).toEqual(['1000', '0100']);
  expect(screen.getByText('代碼 4')).toBeTruthy();

  // 打到一半或與其他組合重複時不寫入，欄位標示錯誤
  const second = screen.getAllByRole('textbox', { name: '組合位元' })[1];
  fireEvent.change(second, { target: { value: '1000' } });
  expect(second.getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText('代碼 4')).toBeTruthy();
  fireEvent.change(second, { target: { value: '0010' } });
  expect(second.getAttribute('aria-invalid')).toBeNull();
  expect(screen.getByText('代碼 2')).toBeTruthy();
});

it('3 個位元時預列全部組合並並列代碼', () => {
  render(<Editor />);
  fireEvent.change(screen.getByRole('combobox', { name: '位元數' }), {
    target: { value: '3' },
  });
  expect(screen.getByText('101（代碼 5）')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '新增組合' })).toBeNull();
});
