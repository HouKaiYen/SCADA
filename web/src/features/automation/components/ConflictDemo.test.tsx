// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ConflictDemo } from './ConflictDemo';

afterEach(cleanup);

const current = (container: HTMLElement) =>
  container.querySelector('.conflict-demo__current')!.textContent;
const rows = () => screen.getAllByRole('row').slice(1);
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

describe('控制衝突示範', () => {
  it('以最後一次為準，手動很快被蓋掉時提醒', () => {
    const { container } = render(<ConflictDemo />);
    expect(current(container)).toContain('停止');
    expect(current(container)).toContain('火警停空調');
    expect(screen.getByText(/秒後就被自動控制改掉/).textContent).toBe(
      '手動操作 20 秒後就被自動控制改掉',
    );
    expect(rows()).toHaveLength(2);
  });

  it('自己送出一筆後成為目前值，重設情境後移除', () => {
    const { container } = render(<ConflictDemo />);
    change('來源', 'schedule');
    expect((screen.getByLabelText('排程名稱') as HTMLInputElement).value).toBe(
      '空調夜間運轉',
    );
    change('排程名稱', '  ');
    change('距上一筆', '0');
    click('送出');
    expect(rows()).toHaveLength(3);
    expect(current(container)).toContain('排程「空調夜間運轉」');
    expect(screen.getByText('同一秒，較晚受理')).toBeTruthy();
    click('重設情境');
    expect(rows()).toHaveLength(2);
  });

  it('切換情境換掉紀錄與可選動作', () => {
    const { container } = render(<ConflictDemo />);
    change('動作', '0');
    click('連動解除時蓋掉手動');
    expect(rows()).toHaveLength(4);
    expect((screen.getByLabelText('動作') as HTMLSelectElement).value).toBe(
      '1',
    );
    expect(current(container)).toContain('公共照明 L-3F－迴路 1 開關 目前開');
  });
});
