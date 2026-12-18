// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditLockNotice } from './EditLockNotice';

afterEach(cleanup);

describe('EditLockNotice', () => {
  it('他人編輯中：顯示編輯者與唯讀說明', () => {
    render(
      <EditLockNotice
        state={{ status: 'blocked', holder: '王先生' }}
        canTakeOver={false}
        onTakeOver={vi.fn()}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('王先生');
    expect(screen.getByRole('status').textContent).toContain('唯讀');
    expect(screen.queryByRole('button', { name: '接手編輯' })).toBeNull();
  });

  it('編輯者是自己的帳號（另一個視窗）：提示「你在另一個視窗編輯」', () => {
    render(
      <EditLockNotice
        state={{ status: 'blocked', holder: 'wang' }}
        ownName="wang"
        canTakeOver={false}
        onTakeOver={vi.fn()}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain(
      '你在另一個視窗編輯',
    );
  });

  it('管理員看得到「接手編輯」並按下後通知', () => {
    const onTakeOver = vi.fn();
    render(
      <EditLockNotice
        state={{ status: 'blocked', holder: '王先生' }}
        canTakeOver
        onTakeOver={onTakeOver}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '接手編輯' }));
    expect(onTakeOver).toHaveBeenCalledOnce();
  });

  it('自己持有、確認中、閒置釋放時不顯示他人編輯提示', () => {
    for (const state of [
      { status: 'held' },
      { status: 'checking' },
      { status: 'idle' },
    ] as const) {
      const { container } = render(
        <EditLockNotice state={state} canTakeOver onTakeOver={vi.fn()} />,
      );
      expect(container.textContent).not.toContain('編輯中');
      cleanup();
    }
  });
});
