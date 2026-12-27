// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConflictError } from '@/shared/api';
import { useRevisionDraft } from './use-revision-draft';

/** 伺服器內容與可由測試決定何時完成的儲存。 */
function setup() {
  let finish: (error?: unknown) => void = () => undefined;
  const save = vi.fn<(content: string) => Promise<void>>(
    () =>
      new Promise((resolve, reject) => {
        finish = (error) => (error ? reject(error as Error) : resolve());
      }),
  );
  const hook = renderHook(
    ({ saved }) =>
      useRevisionDraft({
        saved,
        save,
        reload: () => Promise.resolve(),
        savedNotice: '已儲存。',
      }),
    { initialProps: { saved: '原本' } },
  );
  return { ...hook, save, finish: (error?: unknown) => finish(error) };
}

describe('useRevisionDraft', () => {
  it('儲存成功後改顯示伺服器內容', async () => {
    const { result, rerender, save, finish } = setup();
    act(() => result.current.change('修改'));
    let done = Promise.resolve();
    act(() => void (done = result.current.submit()));
    expect(result.current.saving).toBe(true);
    rerender({ saved: '修改' });
    await act(async () => {
      finish();
      await done;
    });
    expect(save).toHaveBeenCalledWith('修改');
    expect(result.current).toMatchObject({
      current: '修改',
      edited: false,
      saving: false,
      notice: '已儲存。',
    });
  });

  it('儲存途中又修改時保留為未儲存，不顯示已儲存', async () => {
    const { result, finish } = setup();
    act(() => result.current.change('送出的'));
    let done = Promise.resolve();
    act(() => void (done = result.current.submit()));
    act(() => result.current.change('後來的'));
    await act(async () => {
      finish();
      await done;
    });
    expect(result.current).toMatchObject({
      current: '後來的',
      edited: true,
      notice: '',
    });
  });

  it('他人已更新時改顯示最新內容，途中的修改也不保留，避免蓋掉他人的內容', async () => {
    const { result, rerender, finish } = setup();
    act(() => result.current.change('我的'));
    let done = Promise.resolve();
    act(() => void (done = result.current.submit()));
    act(() => result.current.change('我後來的'));
    rerender({ saved: '別人的' });
    await act(async () => {
      finish(new ConflictError('revisionConflict'));
      await done;
    });
    expect(result.current.current).toBe('別人的');
    expect(result.current.edited).toBe(false);
    expect(result.current.problem).not.toBe('');
  });

  it('其他失敗保留輸入，可再儲存', async () => {
    const { result, finish } = setup();
    act(() => result.current.change('我的'));
    let done = Promise.resolve();
    act(() => void (done = result.current.submit()));
    await act(async () => {
      finish(new Error('連線中斷'));
      await done;
    });
    expect(result.current).toMatchObject({ current: '我的', edited: true });
    act(() => result.current.revert());
    expect(result.current).toMatchObject({ current: '原本', problem: '' });
  });
});
