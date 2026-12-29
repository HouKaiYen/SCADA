// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { communicationQuery } from '@/features/communication';
import { equipmentQuery } from '@/features/equipment';
import { AssignmentPage } from './AssignmentPage';

vi.mock('./EquipmentSection', () => ({
  EquipmentSection: ({
    onImported,
  }: {
    onImported: (message: string) => void;
  }) => (
    <button onClick={() => onImported('已從設定檔建立設備')}>設定檔套用</button>
  ),
}));
vi.mock('@/features/point-table', () => ({
  PointTableActions: ({
    onImported,
  }: {
    onImported: (message: string) => void;
  }) => <button onClick={() => onImported('已匯入設備點位表')}>套用</button>,
}));

afterEach(cleanup);

it.each([
  ['套用', '已匯入設備點位表'],
  ['設定檔套用', '已從設定檔建立設備'],
])('%s 後連同新建的通訊位址一起重新讀取', async (button, message) => {
  const client = new QueryClient();
  const refetch = vi.spyOn(client, 'refetchQueries').mockResolvedValue();
  render(
    <QueryClientProvider client={client}>
      <AssignmentPage />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: button }));

  expect(await screen.findByText(message)).toBeTruthy();
  const keys = refetch.mock.calls.map(([filters]) => filters?.queryKey);
  expect(keys).toContainEqual(communicationQuery.queryKey);
  expect(keys).toContainEqual(equipmentQuery.queryKey);
});
