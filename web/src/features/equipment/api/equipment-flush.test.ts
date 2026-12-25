// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchEditCompletion } from './equipment-flush';

describe('watchEditCompletion', () => {
  let flush: ReturnType<typeof vi.fn<() => void>>;
  let stop: () => void;
  let text: HTMLInputElement;
  let select: HTMLSelectElement;
  let button: HTMLButtonElement;

  beforeEach(() => {
    vi.useFakeTimers();
    flush = vi.fn<() => void>();
    text = document.createElement('input');
    select = document.createElement('select');
    button = document.createElement('button');
    document.body.append(text, select, button);
    stop = watchEditCompletion(flush);
  });
  afterEach(() => {
    stop();
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('文字欄位輸入過程中不送出', () => {
    for (let index = 0; index < 5; index++)
      text.dispatchEvent(new Event('input', { bubbles: true }));
    vi.runAllTimers();
    expect(flush).not.toHaveBeenCalled();
  });

  it('離開文字欄位時送出', () => {
    text.dispatchEvent(new Event('input', { bubbles: true }));
    text.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    vi.runAllTimers();
    expect(flush).toHaveBeenCalled();
  });

  it('下拉選單選定的當下送出', () => {
    select.dispatchEvent(new Event('change', { bubbles: true }));
    vi.runAllTimers();
    expect(flush).toHaveBeenCalledOnce();
  });

  it('按下按鈕後送出', () => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    vi.runAllTimers();
    expect(flush).toHaveBeenCalledOnce();
  });

  it('在文字欄位按 Enter 時送出', () => {
    text.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    vi.runAllTimers();
    expect(flush).toHaveBeenCalled();
  });

  it('頁面隱藏或關閉時送出', () => {
    window.dispatchEvent(new Event('pagehide'));
    expect(flush).toHaveBeenCalledOnce();
  });

  it('停止後不再回應', () => {
    stop();
    select.dispatchEvent(new Event('change', { bubbles: true }));
    vi.runAllTimers();
    expect(flush).not.toHaveBeenCalled();
  });
});
