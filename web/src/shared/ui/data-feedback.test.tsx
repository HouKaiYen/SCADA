// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConflictError, NetworkError, ValidationError } from '@/shared/api';
import {
  ConflictNotice,
  FieldError,
  FormErrors,
  LoadError,
  LoadingBlock,
} from './DataFeedback';

afterEach(cleanup);

describe('讀取狀態', () => {
  it('載入中保留區塊高度', () => {
    render(<LoadingBlock what="案場配置" minHeight={240} />);
    const block = screen.getByRole('status');
    expect(block.textContent).toBe('正在讀取案場配置…');
    expect(block.style.minHeight).toBe('240px');
  });

  it('讀取失敗顯示原因與重新讀取', () => {
    const retry = vi.fn();
    render(
      <LoadError what="案場配置" error={new NetworkError()} onRetry={retry} />,
    );
    expect(screen.getByRole('alert').textContent).toContain('無法讀取案場配置');
    expect(screen.getByText('無法連線到伺服器')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '重新讀取' }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe('衝突提示', () => {
  it('提示已被其他人更新並可重新讀取', () => {
    const reload = vi.fn();
    render(
      <ConflictNotice
        error={new ConflictError('revisionConflict')}
        onReload={reload}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain(
      '設定已被其他人更新',
    );
    fireEvent.click(screen.getByRole('button', { name: '重新讀取' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('不是衝突時不顯示', () => {
    const { container } = render(
      <ConflictNotice error={new NetworkError()} onReload={() => {}} />,
    );
    expect(container.innerHTML).toBe('');
  });
});

describe('欄位錯誤', () => {
  const error = new ValidationError({
    'pages[1].name': ['頁面名稱重複'],
    'pages[4].name': ['頁面名稱重複'],
    '': ['取消配置的子系統頁面仍有設備'],
  });
  const labelOf = (path: string) =>
    path.replace(/^pages\[(\d+)\]\.name$/, (_, index: string) => {
      return `頁面 ${Number(index) + 1} 名稱`;
    });

  it('頂端一次列出全部問題，點選跳到欄位', () => {
    render(
      <>
        <FormErrors error={error} labelOf={labelOf} />
        <input data-error-path="pages[4].name" aria-label="頁面 5" />
      </>,
    );
    const summary = screen.getByRole('alert');
    expect(summary.textContent).toContain('請修正以下 3 個問題');
    expect(screen.getByText('取消配置的子系統頁面仍有設備')).toBeTruthy();
    const field = screen.getByLabelText('頁面 5');
    field.scrollIntoView = vi.fn();
    fireEvent.click(
      screen.getByRole('button', { name: '頁面 5 名稱：頁面名稱重複' }),
    );
    expect(document.activeElement).toBe(field);
    expect(field.scrollIntoView).toHaveBeenCalled();
  });

  it('欄位旁只顯示該欄位的訊息', () => {
    render(<FieldError error={error} path="pages[1].name" />);
    expect(screen.getByText('頁面名稱重複')).toBeTruthy();
    cleanup();
    const { container } = render(
      <FieldError error={error} path="pages[0].name" />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('沒有錯誤時不顯示', () => {
    const { container } = render(<FormErrors error={null} />);
    expect(container.innerHTML).toBe('');
  });
});
