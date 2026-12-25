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
import { siteQuery, type SiteSettings } from '@/features/site';
import { SiteBasicsSection } from './SiteBasicsSection';

const settings: SiteSettings = {
  revision: 1,
  name: '中山大樓',
  pages: [],
  subsystemPages: {},
  enabled: {},
  order: [],
};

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
      if (path.endsWith('/name')) return new Response(null, { status: 204 });
      return Response.json({ ...body, revision: 5 });
    }
    return Response.json({ revision: 4, pointYears: 3, energyYears: 3 });
  });
  const client = new QueryClient();
  client.setQueryData(siteQuery.queryKey, settings);
  render(
    <QueryClientProvider client={client}>
      <SiteBasicsSection name={settings.name ?? ''} />
    </QueryClientProvider>,
  );
  return { sent, client };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

it('儲存案場名稱後頁首使用的資料立即更新', async () => {
  const { sent, client } = show();
  type('案場名稱', ' 信義大樓 ');
  click('儲存名稱');
  await screen.findByText('名稱已儲存');
  expect(sent).toEqual([
    { path: '/api/site/configuration/name', body: { name: '信義大樓' } },
  ]);
  expect(client.getQueryData(siteQuery.queryKey)?.name).toBe('信義大樓');
});

it('在名稱欄按 Enter 只儲存名稱，不送出整頁', async () => {
  const { sent } = show();
  const submitted = fireEvent.keyDown(screen.getByLabelText('案場名稱'), {
    key: 'Enter',
  });
  expect(submitted).toBe(false);
  await waitFor(() => expect(sent).toHaveLength(1));
});

it('延長期限直接儲存', async () => {
  const { sent } = show();
  await screen.findByLabelText('能源管理資料');
  type('能源管理資料', '10');
  click('儲存期限');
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
  click('儲存期限');
  expect(screen.getByRole('alert').textContent).toContain(
    '一般點位 2025-12-26 以前的讀值會永久刪除',
  );
  expect(sent).toEqual([]);
  click('取消');
  expect(screen.queryByRole('alert')).toBeNull();

  click('儲存期限');
  click('永久刪除並儲存');
  await screen.findByText('期限已儲存');
  expect(sent[0]!.body).toMatchObject({ pointYears: 1, confirmRemoval: true });
});

it('年數超出範圍時不能儲存', async () => {
  show();
  await screen.findByLabelText('一般點位');
  for (const years of ['0', '21', '1.5', '']) {
    type('一般點位', years);
    expect(
      (screen.getByRole('button', { name: '儲存期限' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  }
  expect(screen.getByText('請輸入 1 到 20 年的整數')).toBeTruthy();
});
