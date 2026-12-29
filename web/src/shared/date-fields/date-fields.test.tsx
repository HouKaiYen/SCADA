// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { DateField, DateTimeField, MonthField, TimeField } from '.';

afterEach(cleanup);

const changed = vi.fn();
function Form({
  start,
  children,
}: {
  start: string;
  children: (value: string, set: (value: string) => void) => ReactNode;
}) {
  const [value, setValue] = useState(start);
  return children(value, (next) => {
    changed(next);
    setValue(next);
  });
}
const input = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>('button', { name });

it('點欄位開啟月曆，可換月份並選日期；範圍外的日期不能選', () => {
  render(
    <Form start="2026-12-25">
      {(value, set) => (
        <DateField
          aria-label="開始"
          value={value}
          max="2026-12-26"
          onChange={set}
        />
      )}
    </Form>,
  );
  expect(input('開始').value).toBe('2026/12/25');
  fireEvent.click(input('開始'));
  expect(button(/12月27日/).disabled).toBe(true);
  expect(button('下一個月').disabled).toBe(true);

  fireEvent.click(button('2026 年 12 月'));
  fireEvent.click(button('2026 年 10 月'));
  fireEvent.click(button(/10月8日/));
  expect(changed).toHaveBeenLastCalledWith('2026-10-08');
  expect(input('開始').value).toBe('2026/10/08');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('可直接輸入；輸入到一半不送出，無法辨識時還原', () => {
  changed.mockClear();
  render(
    <Form start="2026-12-25">
      {(value, set) => (
        <DateField aria-label="開始" value={value} onChange={set} />
      )}
    </Form>,
  );
  fireEvent.change(input('開始'), { target: { value: '2026/12/2' } });
  expect(changed).not.toHaveBeenCalled();
  fireEvent.blur(input('開始'));
  expect(changed).toHaveBeenLastCalledWith('2026-12-02');

  fireEvent.change(input('開始'), { target: { value: '2026/2/30' } });
  fireEvent.blur(input('開始'));
  expect(input('開始').value).toBe('2026/12/02');
});

it('可清除的日期清成空白；按 Esc 只關閉月曆', () => {
  const outer = vi.fn();
  render(
    <div onKeyDown={outer}>
      <Form start="2026-12-25">
        {(value, set) => (
          <DateField aria-label="從" clearable value={value} onChange={set} />
        )}
      </Form>
    </div>,
  );
  fireEvent.click(input('從'));
  fireEvent.keyDown(input('從'), { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(outer).not.toHaveBeenCalled();

  fireEvent.click(input('從'));
  fireEvent.click(button('清除'));
  expect(input('從').value).toBe('');
});

it('月份以年切換，唯讀時不開啟', () => {
  const field = (readOnly: boolean) => (
    <Form start="2026-12">
      {(value, set) => (
        <MonthField
          aria-label="月份"
          readOnly={readOnly}
          value={value}
          onChange={set}
        />
      )}
    </Form>
  );
  const { rerender } = render(field(true));
  fireEvent.click(input('月份'));
  expect(screen.queryByRole('dialog')).toBeNull();

  rerender(field(false));
  fireEvent.click(input('月份'));
  fireEvent.click(button('上一年'));
  fireEvent.click(button('2025 年 3 月'));
  expect(input('月份').value).toBe('2025/03');
});

it('時間先選時再選分，選完分才關閉', () => {
  render(
    <Form start="08:00">
      {(value, set) => (
        <TimeField aria-label="時間" value={value} onChange={set} />
      )}
    </Form>,
  );
  fireEvent.click(input('時間'));
  fireEvent.click(button('18 時'));
  expect(input('時間').value).toBe('18:00');
  fireEvent.click(button('30 分'));
  expect(input('時間').value).toBe('18:30');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('日期加時間：只選日期從 00:00 起，清除日期時整個清空', () => {
  render(
    <Form start="">
      {(value, set) => (
        <label>
          從
          <DateTimeField label="從" value={value} onChange={set} />
        </label>
      )}
    </Form>,
  );
  const day = screen.getByPlaceholderText<HTMLInputElement>('年/月/日');
  expect(input('從的時間').disabled).toBe(true);
  fireEvent.change(day, { target: { value: '2026-12-25' } });
  expect(changed).toHaveBeenLastCalledWith('2026-12-25T00:00');
  fireEvent.change(input('從的時間'), { target: { value: '18:30' } });
  expect(changed).toHaveBeenLastCalledWith('2026-12-25T18:30');
  fireEvent.change(day, { target: { value: '' } });
  expect(changed).toHaveBeenLastCalledWith('');
});
