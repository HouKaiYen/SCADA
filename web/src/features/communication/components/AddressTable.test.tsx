// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CommunicationData } from '../model/communication-data';
import { AddressTable } from './AddressTable';

afterEach(cleanup);

const data: CommunicationData = {
  modules: [],
  addresses: [
    { id: 'a1', moduleId: 'm1', area: 'coil', offset: 0, note: '原本' },
  ],
};

function show() {
  const onChange = vi.fn<(next: CommunicationData, message: string) => void>();
  render(
    <AddressTable
      addresses={data.addresses}
      bacnet={false}
      data={data}
      usage={{
        usersOf: () => [],
        pointsOn: () => 0,
        boundTo: () => 0,
        decodesOf: () => [],
      }}
      readings={{}}
      onChange={onChange}
      onReject={() => undefined}
    />,
  );
  return {
    onChange,
    input: screen.getByRole<HTMLInputElement>('textbox', { name: /備註$/ }),
  };
}

it('備註輸入途中不儲存，離開欄位才儲存一次完整內容', () => {
  const { onChange, input } = show();
  for (const value of ['一', '一樓', '一樓冰水主機'])
    fireEvent.change(input, { target: { value } });
  expect(input.value).toBe('一樓冰水主機');
  expect(onChange).not.toHaveBeenCalled();

  fireEvent.blur(input);
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.calls[0][0].addresses[0].note).toBe('一樓冰水主機');
});

it('備註沒有改變時離開欄位不儲存', () => {
  const { onChange, input } = show();
  fireEvent.change(input, { target: { value: '原本' } });
  fireEvent.blur(input);
  expect(onChange).not.toHaveBeenCalled();
});

it('按 Enter 儲存備註；選字中的 Enter 不算', () => {
  const { onChange, input } = show();
  input.focus();
  fireEvent.change(input, { target: { value: '泵浦' } });
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onChange).toHaveBeenCalledOnce();
});
