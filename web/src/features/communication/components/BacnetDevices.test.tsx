// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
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

function show(
  onChange = vi.fn<React.ComponentProps<typeof BacnetDevices>['onChange']>(),
) {
  render(
    <BacnetDevices
      data={data}
      usage={usage}
      onChange={onChange}
      onReject={vi.fn()}
      renderActions={(id) => <button type="button">存成設定檔 {id}</button>}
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
  it('在設備列顯示該設備的設定檔操作', () => {
    show();
    expect(screen.getByRole('button', { name: '存成設定檔 b1' })).toBeTruthy();
  });

  it('新增設備前驗證欄位，通過後送出', () => {
    const onChange = show();
    click('＋ 新增 BACnet 設備');
    click('儲存');
    expect(onChange).not.toHaveBeenCalled();
    type(/^設備名稱/, 'CH-02');
    type(/^IP/, '192.168.1.6');
    click('儲存');
    expect(onChange.mock.lastCall?.[0].modules).toHaveLength(2);
  });

  it('確認後刪除設備', async () => {
    const onChange = show();
    click('刪除');
    await answerConfirm(true);
    expect(onChange.mock.lastCall?.[0].modules).toEqual([]);
    expect(screen.getByText('已刪除「CH-01」。')).toBeTruthy();
  });

  it('在對話框儲存既有設備，成功後關閉', async () => {
    const onChange = show();
    click('編輯');
    const dialog = within(
      screen.getByRole('dialog', { name: /編輯 BACnet 設備/ }),
    );
    fireEvent.change(dialog.getByLabelText('設備名稱'), {
      target: { value: 'CH-02' },
    });
    fireEvent.click(dialog.getByRole('button', { name: '儲存' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onChange.mock.lastCall?.[0].modules[0].name).toBe('CH-02');
    expect(screen.getByText('已更新「CH-02」。')).toBeTruthy();
  });
});
