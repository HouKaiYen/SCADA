// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
