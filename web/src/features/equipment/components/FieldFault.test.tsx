// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PointProblem } from '../api/equipment-source';
import { FieldFault } from './FieldFault';

afterEach(cleanup);

const problems: PointProblem[] = [
  {
    equipmentId: 'e1',
    pointId: 'p1',
    field: 'addressId',
    message: '位址已被使用',
  },
  {
    equipmentId: 'e1',
    pointId: 'p1',
    field: 'decode',
    message: '缺少後續暫存器',
  },
];

describe('FieldFault', () => {
  it('該欄位被伺服器拒絕：標成紅色並在旁邊以對話框顯示原因', () => {
    const { container } = render(
      <FieldFault problems={problems} field="addressId">
        <input aria-label="位址" />
      </FieldFault>,
    );
    expect(container.querySelector('[data-invalid]')).not.toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('位址已被使用');
    expect(screen.getByLabelText('位址')).toBeTruthy();
  });

  it('沒有對應的問題：照常顯示內容，沒有紅色與對話框', () => {
    const { container } = render(
      <FieldFault problems={problems} field="alarm">
        <input aria-label="警報" />
      </FieldFault>,
    );
    expect(container.querySelector('[data-invalid]')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('問題出現或消失時保留同一個輸入框，輸入中不會失去焦點', () => {
    const view = (list: PointProblem[]) => (
      <FieldFault problems={list} field="addressId">
        <input aria-label="位址" />
      </FieldFault>
    );
    const { rerender } = render(view(problems));
    const input = screen.getByLabelText('位址');
    input.focus();
    rerender(view([]));
    expect(screen.getByLabelText('位址')).toBe(input);
    expect(document.activeElement).toBe(input);
    rerender(view(problems));
    expect(screen.getByLabelText('位址')).toBe(input);
  });

  it('同一欄位有多個原因時逐項列出', () => {
    render(
      <FieldFault
        problems={[
          ...problems,
          {
            equipmentId: 'e1',
            pointId: 'p1',
            field: 'addressId',
            message: '需要連續暫存器',
          },
        ]}
        field="addressId"
      >
        <input />
      </FieldFault>,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      '位址已被使用；需要連續暫存器',
    );
  });
});
