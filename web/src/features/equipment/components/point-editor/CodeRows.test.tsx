// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CodeState } from '@/features/equipment/model/equipment';
import { CodeRows } from './CodeRows';

afterEach(cleanup);

function show(codes: CodeState[]) {
  const onChange = vi.fn<(next: CodeState[]) => void>();
  render(
    <CodeRows
      codes={codes}
      radix={16}
      onChange={onChange}
      onRadixChange={vi.fn()}
    />,
  );
  return onChange;
}
const codes = [
  { code: '0', text: '停' },
  { code: '10', text: '轉' },
];

describe('代碼對照表', () => {
  it('不合法的代碼只暫存並提示，合法後才寫入', () => {
    const onChange = show(codes);
    const input = screen.getAllByLabelText('代碼（16 進位）')[1]!;
    fireEvent.change(input, { target: { value: 'G' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/代碼須為 16 進位/)).toBeTruthy();
    fireEvent.change(input, { target: { value: 'B' } });
    expect(onChange.mock.lastCall?.[0][1]?.code).toBe('11');
  });

  it('新增代碼接續不重複的值，可刪除與指定開', () => {
    const onChange = show(codes);
    fireEvent.click(screen.getByRole('button', { name: '＋ 新增代碼' }));
    expect(onChange.mock.lastCall?.[0].at(-1)).toEqual({
      code: '2',
      text: '',
    });
    fireEvent.click(screen.getAllByRole('button', { name: '刪除代碼' })[0]!);
    expect(onChange.mock.lastCall?.[0]).toEqual([codes[1]]);
    fireEvent.click(screen.getAllByRole('radio', { name: '開' })[0]!);
    expect(onChange.mock.lastCall?.[0].map((row) => row.on)).toEqual([
      true,
      undefined,
    ]);
  });
});
