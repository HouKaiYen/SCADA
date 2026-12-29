// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PageSaveBar, PageSaveProvider } from '@/shared/ui';
import { answerConfirm } from '@/shared/test';
import { DataStoragePage } from './DataStoragePage';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T04:00:00Z') });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function show() {
  const sent: { path: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', async (request: Request) => {
    const path = new URL(request.url).pathname;
    if (request.method === 'PUT') {
      const body = (await request.json()) as object;
      sent.push({ path, body });
      return Response.json({ ...body, revision: 5 });
    }
    return Response.json(
      path.endsWith('/meter-sampling-defaults')
        ? { revision: 2, periodSec: 60, changeBy: 0 }
        : { revision: 4, pointYears: 3, energyYears: 3 },
    );
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PageSaveProvider>
        <PageSaveBar />
        <DataStoragePage />
      </PageSaveProvider>
    </QueryClientProvider>,
  );
  return { sent };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

it('同一頁列出保存多久與多久存一次，不必展開', async () => {
  show();
  expect(
    await screen.findByRole('heading', { name: '歷史讀值保存多久' }),
  ).toBeTruthy();
  expect(
    await screen.findByRole('heading', { name: '水電表多久存一次' }),
  ).toBeTruthy();
  expect((await screen.findByLabelText('一般點位')).closest('details')).toBe(
    null,
  );
  expect((await screen.findByLabelText(/儲存週期/)).closest('details')).toBe(
    null,
  );
});

it('延長期限直接儲存', async () => {
  const { sent } = show();
  await screen.findByLabelText('能源管理資料');
  type('能源管理資料', '10');
  click('儲存');
  await screen.findByText('期限已儲存');
  expect(sent[0]!.body).toEqual({
    revision: 4,
    pointYears: 3,
    energyYears: 10,
    confirmRemoval: false,
  });
});

it('縮短期限先說明會刪除哪一天以前的讀值，確認後才儲存', async () => {
  const { sent } = show();
  await screen.findByLabelText('一般點位');
  type('一般點位', '1');
  click('儲存');
  expect(
    await screen.findByText(/一般點位 2025-12-26 以前的讀值會永久刪除/),
  ).toBeTruthy();
  await answerConfirm(false);
  expect(sent).toEqual([]);

  click('儲存');
  await answerConfirm(true);
  await screen.findByText('期限已儲存');
  expect(sent[0]!.body).toMatchObject({ pointYears: 1, confirmRemoval: true });
});

it('年數超出範圍時不能儲存', async () => {
  show();
  await screen.findByLabelText('一般點位');
  for (const years of ['0', '21', '1.5', '']) {
    type('一般點位', years);
    expect(
      (screen.getByRole('button', { name: '儲存' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  }
  expect(screen.getByText('請輸入 1 到 20 年的整數')).toBeTruthy();
});

it('同時改了期限與水電表週期，按一次儲存兩個都存', async () => {
  const { sent } = show();
  await screen.findByLabelText('能源管理資料');
  type('能源管理資料', '10');
  fireEvent.change(await screen.findByLabelText(/儲存週期/), {
    target: { value: '120' },
  });
  click('儲存');
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent.map(({ path }) => path.split('/').pop())).toEqual(
    expect.arrayContaining(['history-retention', 'meter-sampling-defaults']),
  );
});

it('還原放棄還沒儲存的期限', async () => {
  const { sent } = show();
  const field = await screen.findByLabelText<HTMLInputElement>('一般點位');
  type('一般點位', '9');
  click('還原');
  expect(field.value).toBe('3');
  expect(sent).toEqual([]);
});
