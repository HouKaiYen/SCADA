// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerConfirm } from '@/shared/test';
import type { AddressUsage } from '../model/address-usage';
import type { CommunicationData } from '../model/communication-data';
import { BacnetDevices } from './BacnetDevices';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const usage: AddressUsage = {
  usersOf: () => [],
  pointsOn: () => 0,
  boundTo: () => 0,
  decodesOf: () => [],
};
const data: CommunicationData = {
  modules: [
    {
      id: 'b1',
      protocol: 'bacnetIp',
      name: 'CH-01',
      host: '192.168.1.5',
      port: 47808,
      online: true,
    },
  ],
  addresses: [],
};

function show() {
  const onChange = vi.fn<(next: CommunicationData) => void>();
  render(
    <BacnetDevices
      data={data}
      usage={usage}
      onChange={onChange}
      onReject={vi.fn()}
      renderStatus={() => null}
    />,
  );
  return onChange;
}
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

describe('BacnetDevices', () => {
  it('新增設備前驗證欄位，通過後送出', () => {
    const onChange = show();
    click('＋ 新增 BACnet 設備');
    click('新增設備');
    expect(onChange).not.toHaveBeenCalled();
    type(/^設備名稱/, 'CH-02');
    type(/^IP/, '192.168.1.6');
    click('新增設備');
    expect(onChange.mock.lastCall?.[0].modules).toHaveLength(2);
  });

  it('確認後刪除設備', async () => {
    const onChange = show();
    click('刪除');
    await answerConfirm(true);
    expect(onChange.mock.lastCall?.[0].modules).toEqual([]);
    expect(screen.getByText('已刪除「CH-01」。')).toBeTruthy();
  });
});
