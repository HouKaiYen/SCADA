// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
import { SamplingDefaultsSection } from './SamplingDefaultsSection';

let saved = { revision: 2, periodSec: 300, changeBy: 0 };
const server = setupServer(
  http.get('*/api/meter-sampling-defaults', () => HttpResponse.json(saved)),
  http.put('*/api/meter-sampling-defaults', async ({ request }) => {
    const body = (await request.json()) as typeof saved;
    if (body.revision !== saved.revision)
      return HttpResponse.json({ code: 'conflict' }, { status: 409 });
    saved = { ...body, revision: body.revision + 1 };
    return HttpResponse.json(saved);
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  saved = { revision: 2, periodSec: 300, changeBy: 0 };
});
afterAll(() => server.close());

const open = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { staleTime: Infinity, retry: false } },
        })
      }
    >
      <SamplingDefaultsSection points={[]} />
    </QueryClientProvider>,
  );
const period = () => screen.findByLabelText<HTMLInputElement>(/儲存週期/);

it('顯示並儲存伺服器的案場預設', async () => {
  open();
  const field = await period();
  expect(field.value).toBe('300');
  fireEvent.change(field, { target: { value: '120' } });
  fireEvent.click(screen.getByRole('button', { name: '儲存預設' }));
  expect(await screen.findByText('已儲存案場預設。')).toBeTruthy();
  expect(saved).toEqual({ revision: 3, periodSec: 120, changeBy: 0 });
});

it('他人已修改時改顯示最新內容並說明', async () => {
  open();
  const field = await period();
  fireEvent.change(field, { target: { value: '120' } });
  saved = { revision: 3, periodSec: 600, changeBy: 5 };
  fireEvent.click(screen.getByRole('button', { name: '儲存預設' }));
  expect((await screen.findByRole('alert')).textContent).toContain(
    '其他人已修改',
  );
  await waitFor(async () => expect((await period()).value).toBe('600'));
});
