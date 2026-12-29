// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CommunicationData } from '../model/communication-data';
import { ModuleSection } from './ModuleSection';

afterEach(cleanup);

it('在欄位按 Enter 新增模組；資料有誤時就近提示且不送出', () => {
  const onChange = vi.fn<(next: CommunicationData, message: string) => void>();
  render(
    <ModuleSection
      connectionId="c1"
      transport="tcp"
      renderStatus={() => null}
      data={{ modules: [], addresses: [] }}
      usage={{
        usersOf: () => [],
        pointsOn: () => 0,
        boundTo: () => 0,
        decodesOf: () => [],
      }}
      onChange={onChange}
      onReject={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /新增通訊模組/ }));
  const name = () => screen.getByLabelText<HTMLInputElement>(/^模組名稱/);
  fireEvent.submit(name().form!);
  expect(screen.getByText('模組名稱不可空白')).toBeTruthy();
  expect(onChange).not.toHaveBeenCalled();

  fireEvent.change(name(), { target: { value: 'IO-1' } });
  fireEvent.submit(name().form!);
  expect(onChange.mock.lastCall?.[0].modules[0].name).toBe('IO-1');
});

const usage = {
  usersOf: () => [],
  pointsOn: () => 0,
  boundTo: () => 0,
  decodesOf: () => [],
};

it('編輯模組時保持位址展開，儲存被拒後可用原稿重試', async () => {
  const onChange = vi
    .fn<React.ComponentProps<typeof ModuleSection>['onChange']>()
    .mockImplementationOnce(async (_next, _message, reportError) => {
      reportError?.('站號已占用');
      return false;
    })
    .mockResolvedValueOnce(true);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ModuleSection
        connectionId="c1"
        transport="tcp"
        renderStatus={() => null}
        data={{
          modules: [
            {
              id: 'm1',
              connectionId: 'c1',
              name: 'IO-1',
              unitId: 1,
              online: true,
            },
          ],
          addresses: [],
        }}
        usage={usage}
        onChange={onChange}
        onReject={vi.fn()}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /0 個/ }));
  const addresses = screen.getByRole('tablist', { name: '新增位址方式' });
  fireEvent.click(screen.getByRole('button', { name: '編輯' }));
  const dialog = within(screen.getByRole('dialog', { name: /編輯通訊模組/ }));
  expect(screen.getByRole('tablist', { name: '新增位址方式' })).toBe(addresses);
  const name = dialog.getByLabelText<HTMLInputElement>(/^模組名稱/);
  fireEvent.change(name, { target: { value: 'IO-2' } });
  fireEvent.click(dialog.getByRole('button', { name: '儲存' }));
  expect((await dialog.findByRole('alert')).textContent).toBe('站號已占用');
  expect(name.value).toBe('IO-2');
  fireEvent.click(dialog.getByRole('button', { name: '儲存' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('tablist', { name: '新增位址方式' })).toBe(addresses);
  expect(onChange.mock.lastCall?.[0].modules[0].name).toBe('IO-2');
});

it('頁面可替換新增表單；建立完成後展開該模組並顯示說明', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ModuleSection
        connectionId="c1"
        transport="tcp"
        renderStatus={() => null}
        data={{
          modules: [
            {
              id: 'm1',
              connectionId: 'c1',
              name: 'B1 電表',
              unitId: 1,
              online: true,
              templateName: '三迴路電表',
            },
          ],
          addresses: [],
        }}
        usage={usage}
        onChange={vi.fn()}
        onReject={vi.fn()}
        renderActions={(id) => <button type="button">存成設定檔 {id}</button>}
        startNew
        renderNew={({ onCreated }) => (
          <tr>
            <td>
              <button
                type="button"
                onClick={() => onCreated('m1', '已一起建立 3 台設備')}
              >
                建立
              </button>
            </td>
          </tr>
        )}
      />
    </QueryClientProvider>,
  );
  expect(screen.getByRole('button', { name: '存成設定檔 m1' })).toBeTruthy();
  expect(screen.getByRole('cell', { name: '三迴路電表' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '建立' }));
  expect(screen.queryByRole('button', { name: '建立' })).toBeNull();
  expect(screen.getByText('已一起建立 3 台設備')).toBeTruthy();
  expect(
    screen.getByRole('button', { name: /^0 個/ }).getAttribute('aria-expanded'),
  ).toBe('true');
});
