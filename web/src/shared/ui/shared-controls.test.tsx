// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Switch } from './Switch';

afterEach(cleanup);

/** 正式畫面的組件原始碼；測試檔除外。 */
const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.tsx') && !file.includes('.test.'))
  .map((file) => ({
    file: file.replaceAll('\\', '/'),
    text: readFileSync(join('src', file), 'utf8'),
  }));
const using = (pattern: RegExp) =>
  sources.filter(({ text }) => pattern.test(text)).map(({ file }) => file);

describe('開關', () => {
  it('顯示目前狀態，按下時通知切換', () => {
    const onToggle = vi.fn();
    render(
      <Switch
        label="風機"
        on={false}
        onText="運轉"
        offText="停止"
        onToggle={onToggle}
      />,
    );
    const item = screen.getByRole('switch', { name: '風機' });
    expect(item.getAttribute('aria-checked')).toBe('false');
    expect(item.textContent).toBe('停止');
    fireEvent.click(item);
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it('離線時顯示離線而且不能按', () => {
    render(<Switch label="風機" on offline onToggle={() => {}} />);
    const item = screen.getByRole<HTMLButtonElement>('switch');
    expect(item.disabled).toBe(true);
    expect(item.textContent).toBe('離線');
  });

  it('全站只有這一個開關組件', () => {
    expect(using(/role="switch"/)).toEqual(['shared/ui/Switch.tsx']);
  });
});
