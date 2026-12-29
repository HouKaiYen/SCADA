// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AlarmLevelBadge, CloseButton, RemoveButton } from './index';

afterEach(cleanup);

/** 正式畫面的組件原始碼；測試檔除外。 */
const using = (pattern: RegExp) =>
  readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx') && !file.includes('.test.'))
    .filter((file) => pattern.test(readFileSync(join('src', file), 'utf8')))
    .map((file) => file.replaceAll('\\', '/'))
    .sort();

describe('警報級別標籤', () => {
  it.each(['重大', '一般', '提示'] as const)(
    '%s 以圖示、文字與級別樣式顯示',
    (level) => {
      render(<AlarmLevelBadge level={level} />);
      const badge = screen.getByText(level);
      expect(badge.textContent).toBe(`⚠ ${level}`);
      expect(badge.dataset.level).toBe(level);
    },
  );

  it('沒有級別時顯示未分級', () => {
    render(<AlarmLevelBadge level={null} />);
    expect(screen.getByText('未分級').textContent).toBe('⚠ 未分級');
  });

  it('可改顯示警報則數，圖示不讀出', () => {
    render(
      <button type="button">
        <AlarmLevelBadge level="重大" text="警報 3" />
      </button>,
    );
    expect(screen.getByRole('button', { name: '警報 3' })).toBeTruthy();
  });

  it('全站只有這一個級別標籤', () => {
    expect(using(/\balarm-badge\b/)).toEqual(['shared/ui/AlarmLevelBadge.tsx']);
  });
});

describe('移除鈕與關閉鈕', () => {
  it('移除鈕讀出移除對象，按下時通知移除', () => {
    const onClick = vi.fn();
    render(<RemoveButton label="移除點位 運轉" onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: '移除點位 運轉' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('停用的移除鈕不能按', () => {
    const onClick = vi.fn();
    render(<RemoveButton label="移除點位 運轉" disabled onClick={onClick} />);
    const button = screen.getByRole<HTMLButtonElement>('button');
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('關閉鈕讀出關閉對象，按下時通知關閉', () => {
    const onClick = vi.fn();
    render(<CloseButton label="關閉通知：火警" onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: '關閉通知：火警' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('全站的 ✕ 按鈕只有這兩個', () => {
    expect(using(/>\s*(?:[✕✖×]|&times;)(?:\s*關閉)?\s*<\/button>/)).toEqual([
      'shared/ui/CloseButton.tsx',
      'shared/ui/RemoveButton.tsx',
    ]);
  });

  it('清單列的移除不再各自寫文字按鈕（只有圖塊工具列例外）', () => {
    expect(using(/>\s*移除\s*<\/button>/)).toEqual([
      'features/point-board/components/TileSettings.tsx',
    ]);
  });
});
