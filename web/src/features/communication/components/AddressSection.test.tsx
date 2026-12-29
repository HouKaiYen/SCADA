// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AddressUsage } from '../model/address-usage';
import type { CommunicationData } from '../model/communication-data';
import { AddressSection } from './AddressSection';

vi.mock('./DiagnosticReadings', () => ({
  useModuleReadings: () => ({ readings: {}, loading: false, paused: false }),
}));
afterEach(cleanup);

const module = {
  id: 'm1',
  connectionId: 'c1',
  name: 'M1',
  unitId: 1,
  online: true,
};
const data: CommunicationData = {
  modules: [module],
  addresses: [
    { id: 'a1', moduleId: 'm1', area: 'coil', offset: 0, note: '' },
    { id: 'a2', moduleId: 'm1', area: 'coil', offset: 1, note: '' },
  ],
};
const usage: AddressUsage = {
  usersOf: (id) => (id === 'a1' ? ['AHU｜啟停'] : []),
  pointsOn: () => 0,
  boundTo: () => 0,
  decodesOf: () => [],
};

function show() {
  const onChange = vi.fn<(next: CommunicationData, message: string) => void>();
  const onReject = vi.fn();
  render(
    <AddressSection
      module={module}
      data={data}
      usage={usage}
      onChange={onChange}
      onReject={onReject}
    />,
  );
  return { onChange, onReject };
}
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('AddressSection', () => {
  it('加入位址範圍並略過已存在的位址', () => {
    const { onChange } = show();
    type('起始位址', '00001');
    type('結束位址（選填）', '00003');
    fireEvent.click(screen.getByRole('button', { name: '加入' }));
    expect(onChange.mock.lastCall?.[0].addresses).toHaveLength(3);
    expect(onChange.mock.lastCall?.[1]).toBe(
      '「M1」新增 1 個位址，略過 2 個已存在的位址。',
    );
  });

  it('在欄位按 Enter 加入位址範圍', () => {
    const { onChange } = show();
    type('起始位址', '00005');
    const { form } = screen.getByLabelText<HTMLInputElement>('起始位址');
    fireEvent.submit(form!);
    expect(onChange.mock.lastCall?.[0].addresses).toHaveLength(3);
  });

  it('協定位址格式預覽參考位址', () => {
    show();
    type('位址格式', 'protocol');
    type('起始位址', '1');
    expect(screen.getByText('＝ 參考位址 40002')).toBeTruthy();
  });

  it('匯入貼上的點表', () => {
    const { onChange } = show();
    fireEvent.click(screen.getByRole('tab', { name: '匯入 CSV／貼上' }));
    type('貼上點表（可直接從 Excel 複製）或選擇 CSV 檔', '00005,DI 5');
    fireEvent.click(screen.getByRole('button', { name: '匯入' }));
    expect(onChange.mock.lastCall?.[0].addresses).toHaveLength(3);
  });

  it('使用中的位址不可刪除，未使用的可以', () => {
    const { onChange, onReject } = show();
    const [used, free] = screen.getAllByRole('button', { name: '刪除' });
    fireEvent.click(used!);
    expect(onReject).toHaveBeenCalledWith(
      '00001 已被點位使用，請先在 ③ 移除點位。',
    );
    fireEvent.click(free!);
    expect(onChange.mock.lastCall?.[0].addresses.map((a) => a.id)).toEqual([
      'a1',
    ]);
  });
});
