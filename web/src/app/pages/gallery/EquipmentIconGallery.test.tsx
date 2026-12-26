// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it } from 'vitest';
import { EquipmentIconGallery } from './EquipmentIconGallery';

afterEach(cleanup);

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <EquipmentIconGallery />
    </MemoryRouter>,
  );
const titles = () =>
  screen
    .getAllByRole('heading', { level: 2 })
    .map(({ textContent }) => textContent);

it('一次只顯示一個分區，點選上方連結切換', () => {
  open('/icons');
  expect(titles()).toEqual(['平面圖 · 設備運轉狀態']);

  const alarms = screen.getByRole('link', { name: '警報與確認' });
  fireEvent.click(alarms);
  expect(titles()).toEqual(['平面圖 · 警報與確認']);
  expect(alarms.getAttribute('aria-current')).toBe('true');
});

it('網址帶分區時直接顯示該分區', () => {
  open('/icons#subsystem-icons');
  expect(titles()).toEqual(['子系統導覽圖示']);
});
