// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SegmentedTabs } from './SegmentedTabs';

afterEach(cleanup);

const options = [
  { value: 'a', label: '甲' },
  { value: 'b', label: '乙' },
  { value: 'c', label: '丙' },
];

/** 由使用端保存選取狀態的分頁，初始可以沒有選取 */
function Tabs({ initial }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <SegmentedTabs
      tabs
      label="分類"
      options={options}
      value={value}
      onChange={setValue}
    />
  );
}
const selectedTab = () => screen.getByRole('tab', { selected: true });

describe('切換列', () => {
  it('標示目前選項，點選時通知，包含再次點選目前選項', () => {
    const onChange = vi.fn();
    render(
      <SegmentedTabs
        label="檢視"
        options={options}
        value="a"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('group', { name: '檢視' })).toBeTruthy();
    const pressed = (name: string) =>
      screen.getByRole('button', { name }).getAttribute('aria-pressed');
    expect([pressed('甲'), pressed('乙')]).toEqual(['true', 'false']);
    fireEvent.click(screen.getByRole('button', { name: '乙' }));
    fireEvent.click(screen.getByRole('button', { name: '甲' }));
    expect(onChange.mock.calls).toEqual([['b'], ['a']]);
  });

  it('停用時每個選項都不能按', () => {
    render(
      <SegmentedTabs
        label="檢視"
        options={options}
        value="a"
        disabled
        onChange={() => {}}
      />,
    );
    expect(
      screen
        .getAllByRole<HTMLButtonElement>('button')
        .every(({ disabled }) => disabled),
    ).toBe(true);
  });

  it('分頁以左右鍵切換並移動焦點，到底時回到另一端', () => {
    render(<Tabs initial="a" />);
    expect(screen.getByRole('tablist', { name: '分類' })).toBeTruthy();
    selectedTab().focus();
    fireEvent.keyDown(selectedTab(), { key: 'ArrowRight' });
    expect(selectedTab().textContent).toBe('乙');
    expect(document.activeElement).toBe(selectedTab());
    fireEvent.keyDown(selectedTab(), { key: 'ArrowLeft' });
    fireEvent.keyDown(selectedTab(), { key: 'ArrowLeft' });
    expect(selectedTab().textContent).toBe('丙');
    fireEvent.keyDown(selectedTab(), { key: 'ArrowRight' });
    expect(selectedTab().textContent).toBe('甲');
  });

  it('Tab 鍵只停在目前分頁，沒有選取時停在第一個', () => {
    const stops = () =>
      screen
        .getAllByRole('tab')
        .filter(({ tabIndex }) => tabIndex === 0)
        .map(({ textContent }) => textContent);
    render(<Tabs />);
    expect(stops()).toEqual(['甲']);
    fireEvent.click(screen.getByRole('tab', { name: '丙' }));
    expect(stops()).toEqual(['丙']);
  });

  it('全站只有這一個切換列組件', () => {
    const using = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.tsx') && !file.includes('.test.'))
      .filter((file) =>
        /className="segmented|role="tab(list)?"/.test(
          readFileSync(join('src', file), 'utf8'),
        ),
      )
      .map((file) => file.replaceAll('\\', '/'));
    expect(using).toEqual(['shared/ui/SegmentedTabs.tsx']);
  });
});
