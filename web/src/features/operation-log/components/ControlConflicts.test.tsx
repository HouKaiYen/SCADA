// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { ControlConflicts } from './ControlConflicts';

const requested: URLSearchParams[] = [];
const command = (next: object) => ({
  at: '2026-12-26T01:00:00Z',
  source: 'manual',
  name: '王小明',
  when: null,
  value: 1,
  valueText: '開',
  ...next,
});
const conflict = (id: string, target: string) => ({
  id,
  target,
  first: command({}),
  second: command({
    at: '2026-12-26T01:00:20Z',
    source: 'rule',
    name: '火警停空調',
    when: '成立時',
    value: 0,
    valueText: '關',
  }),
  final: true,
});
const server = setupServer(
  http.get(
    new URL('/api/control-conflicts', window.location.href).href,
    ({ request }) => {
      const query = new URL(request.url).searchParams;
      requested.push(query);
      if (query.get('withinSeconds') === '60')
        return HttpResponse.json({ items: [], next: null });
      return HttpResponse.json(
        query.get('before')
          ? { items: [conflict('2', 'AHU-02－啟停')], next: null }
          : { items: [conflict('1', 'AHU-01－啟停')], next: '123_abc' },
      );
    },
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  requested.length = 0;
  cleanup();
});
afterAll(() => server.close());

const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ControlConflicts />
    </QueryClientProvider>,
  );

it('列出先後控制與原因，並可載入更早的紀錄', async () => {
  show();
  await screen.findByText('AHU-01－啟停');
  expect(requested[0]!.get('withinSeconds')).toBe('600');
  expect(
    screen.getByText(/20 秒後被連動「火警停空調」（成立時）改為「關」/),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '載入更早的紀錄' }));
  await screen.findByText('AHU-02－啟停');
  expect(requested.at(-1)!.get('before')).toBe('123_abc');
  expect(screen.getByText('共 2 筆')).toBeTruthy();
});

it('改變相隔時間後重新查詢，沒有紀錄時說明', async () => {
  show();
  await screen.findByText('AHU-01－啟停');
  fireEvent.change(screen.getByLabelText('相隔時間'), {
    target: { value: '60' },
  });
  await screen.findByText('目前條件下沒有控制衝突。');
  await waitFor(() =>
    expect(requested.at(-1)!.get('withinSeconds')).toBe('60'),
  );
});
