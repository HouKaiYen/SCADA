// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Equipment, EquipmentData } from '../model/equipment';
import { EquipmentCopyForm } from './EquipmentCopyForm';

afterEach(cleanup);

const machine = (id: string, name: string): Equipment => ({
  id,
  name,
  subsystemId: 'hvac',
  pageId: 'f1',
});

it('同頁已有相同名稱時提示並擋下，不關閉表單；改名後可複製', () => {
  const source = machine('e1', 'AHU-01');
  const data: EquipmentData = {
    modules: [],
    addresses: [],
    equipment: [source, machine('e2', 'AHU-02')],
    points: [],
  };
  const onCopied = vi.fn();
  render(
    <EquipmentCopyForm
      equipment={source}
      data={data}
      onCancel={vi.fn()}
      onCopied={onCopied}
    />,
  );

  const name = screen.getByRole('textbox', { name: /設備名稱/ });
  const submit = screen.getByRole<HTMLButtonElement>('button', {
    name: '複製設備',
  });
  fireEvent.change(name, { target: { value: 'ahu-02 ' } });
  expect(screen.getByRole('alert').textContent).toBe(
    '此頁面已有相同名稱的設備',
  );
  expect(submit.disabled).toBe(true);
  fireEvent.submit(name.closest('form')!);
  expect(onCopied).not.toHaveBeenCalled();

  fireEvent.change(name, { target: { value: 'AHU-03' } });
  fireEvent.click(submit);
  expect(onCopied).toHaveBeenCalledTimes(1);
});
