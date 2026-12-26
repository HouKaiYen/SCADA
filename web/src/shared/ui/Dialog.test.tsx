// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Dialog, DialogClose } from './Dialog';

// jsdom 沒有實作彈出視窗的開啟、關閉與焦點歸還
beforeAll(() => {
  const openers = new WeakMap<HTMLDialogElement, Element | null>();
  HTMLDialogElement.prototype.showModal = function () {
    openers.set(this, document.activeElement);
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    (openers.get(this) as HTMLElement | undefined)?.focus();
    this.dispatchEvent(new Event('close'));
  };
});
afterEach(cleanup);

/** 瀏覽器按 Esc 時先送出 cancel，沒有被阻擋才關閉。 */
function pressEscape(dialog: HTMLDialogElement) {
  if (fireEvent(dialog, new Event('cancel', { cancelable: true })))
    dialog.close();
}

function Harness({ closeOnBackdrop }: { closeOnBackdrop?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        設定
      </button>
      {open && (
        <Dialog
          title="選擇圖示"
          closeButton
          closeOnBackdrop={closeOnBackdrop}
          onClose={() => setOpen(false)}
        >
          <DialogClose>完成</DialogClose>
        </Dialog>
      )}
    </>
  );
}

function openDialog(closeOnBackdrop?: boolean) {
  render(<Harness closeOnBackdrop={closeOnBackdrop} />);
  const opener = screen.getByRole('button', { name: '設定' });
  opener.focus();
  fireEvent.click(opener);
  return {
    opener,
    dialog: screen.getByRole<HTMLDialogElement>('dialog', { name: '選擇圖示' }),
  };
}

describe('彈出視窗', () => {
  it('以強制回應方式開啟，標題就是視窗名稱', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    const { dialog } = openDialog();
    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(true);
    expect(screen.getByRole('heading', { name: '選擇圖示' })).toBeTruthy();
    showModal.mockRestore();
  });

  it.each(['關閉', '完成'])('按「%s」關閉，焦點回到原本的按鈕', (name) => {
    const { opener } = openDialog();
    fireEvent.click(screen.getByRole('button', { name }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('按 Esc 關閉，焦點回到原本的按鈕', () => {
    const { opener, dialog } = openDialog();
    pressEscape(dialog);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('點視窗外的背景關閉，點內容不關閉', () => {
    const { dialog } = openDialog();
    fireEvent.click(screen.getByRole('heading'));
    expect(dialog.open).toBe(true);
    fireEvent.click(dialog);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('有輸入內容的視窗點背景不關閉，按 Esc 才關閉', () => {
    const { dialog } = openDialog(false);
    fireEvent.click(dialog);
    expect(dialog.open).toBe(true);
    pressEscape(dialog);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('全站只有這一個彈出視窗組件', () => {
    const using = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.'))
      .filter((file) =>
        /<dialog\b|showModal/.test(readFileSync(join('src', file), 'utf8')),
      )
      .map((file) => file.replaceAll('\\', '/'))
      // 測試環境補上 jsdom 缺少的方法，不是視窗組件
      .filter((file) => !file.startsWith('shared/test/'));
    expect(using).toEqual(['shared/ui/Dialog.tsx']);
  });
});
