// @vitest-environment jsdom
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { siteQuery } from '../api/site-queries';
import { type SiteSettings } from '../api/site-source';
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

/** 與設定頁相同：名稱取自案場配置，儲存後隨之更新 */
function Section() {
  const { data } = useQuery({ ...siteQuery, staleTime: Infinity });
  return <SiteBasicsSection name={data?.name ?? ''} />;
}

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
      <Section />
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
  click('儲存');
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

it('只設定案場名稱，保存期限在資料儲存步驟', () => {
  show();
  expect(screen.queryByText(/期限/)).toBeNull();
});
