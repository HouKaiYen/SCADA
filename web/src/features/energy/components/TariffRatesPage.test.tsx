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
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { answerConfirm } from '@/shared/test';
import { builtPlans, builtVersion } from '../model/rate-fixtures';
import { TariffRatesPage } from './TariffRatesPage';

const sent: { method: string; url: string; body?: unknown }[] = [];
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  sent.length = 0;
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const withTwoVersions = builtPlans.map((plan) =>
  plan.id === 'high-two'
    ? {
        ...plan,
        revision: 3,
        versions: [...plan.versions, builtVersion(plan.id, '2099-01-01')],
      }
    : plan,
);

function open(plans = withTwoVersions) {
  server.use(http.get('*/api/tariff-plans', () => HttpResponse.json(plans)));
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <TariffRatesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
/** 在左側選方案，取得右側的單價 */
const card = async (name: string) => {
  fireEvent.click(await screen.findByRole('button', { name }));
  return screen.findByRole('region', { name });
};
const record = async (request: Request) => {
  const url = new URL(request.url);
  sent.push({
    method: request.method,
    url: url.pathname + url.search,
    body: request.method === 'DELETE' ? undefined : await request.json(),
  });
};

it('每個方案列出生效版本與目前採用者，並註明公告來源', async () => {
  open();
  const high = await card('高壓電力 二段式時間電價');
  expect(within(high).getByText('2000/01/01 起')).toBeTruthy();
  expect(within(high).getByText('2099/01/01 起')).toBeTruthy();
  expect(within(high).getAllByText('目前採用')).toHaveLength(1);
  const list = screen.getByRole('complementary', { name: '選擇方案' });
  expect(within(list).getAllByRole('button')).toHaveLength(15);
  expect(screen.getByText(/台電 2025\/10\/01 起實施的電價表/)).toBeTruthy();
});

it('新增版本帶入目前單價，只改有變的部分', async () => {
  server.use(
    http.post('*/api/tariff-plans/high-two/rate-versions', async (info) => {
      await record(info.request);
      return HttpResponse.json(withTwoVersions[9], { status: 201 });
    }),
  );
  open();
  const high = await card('高壓電力 二段式時間電價');
  fireEvent.click(within(high).getByRole('button', { name: '新增版本' }));
  const peak = within(high).getByLabelText<HTMLInputElement>('尖峰 夏月');
  expect(peak.value).toBe('6.75');
  fireEvent.change(within(high).getByLabelText('生效日期'), {
    target: { value: '2027-01-01' },
  });
  fireEvent.change(peak, { target: { value: '7.5' } });
  fireEvent.click(within(high).getByRole('button', { name: '儲存版本' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].body).toEqual({
    revision: 3,
    effectiveFrom: '2027-01-01',
    rates: { ...builtVersion('high-two').rates, 'peak.summer': 7.5 },
  });
});

it('欄位錯誤一次列出全部，不送出', async () => {
  open();
  const high = await card('高壓電力 二段式時間電價');
  fireEvent.click(within(high).getByRole('button', { name: '新增版本' }));
  fireEvent.change(within(high).getByLabelText('尖峰 夏月'), {
    target: { value: '-1' },
  });
  fireEvent.change(within(high).getByLabelText('離峰 非夏月'), {
    target: { value: '' },
  });
  fireEvent.click(within(high).getByRole('button', { name: '儲存版本' }));
  const alert = within(high).getByRole('alert').textContent;
  expect(alert).toContain('請填寫生效日期');
  expect(alert).toContain('尖峰 夏月：單價不可為負');
  expect(alert).toContain('離峰 非夏月：請填寫單價');
  expect(sent).toHaveLength(0);
});

it('伺服器的驗證訊息以欄位名稱列出', async () => {
  server.use(
    http.put('*/api/tariff-plans/high-two/rate-versions/*', () =>
      HttpResponse.json(
        {
          errors: {
            effectiveFrom: ['這個方案已有相同生效日期的版本'],
            'rates.off.summer': ['單價須小於一億且最多 4 位小數'],
          },
        },
        {
          status: 400,
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
    ),
  );
  open();
  const high = await card('高壓電力 二段式時間電價');
  fireEvent.click(
    within(high).getByRole('button', { name: '修改 2099/01/01 版本' }),
  );
  fireEvent.click(within(high).getByRole('button', { name: '儲存版本' }));
  await waitFor(() =>
    expect(within(high).getByRole('alert').textContent).toContain(
      '離峰 夏月：單價須小於一億且最多 4 位小數',
    ),
  );
  expect(within(high).getByRole('alert').textContent).toContain(
    '已有相同生效日期',
  );
});

it('確認後刪除版本；只剩一個版本時不能刪除', async () => {
  server.use(
    http.delete('*/api/tariff-plans/high-two/rate-versions/*', async (info) => {
      await record(info.request);
      return HttpResponse.json(withTwoVersions[9]);
    }),
  );
  open();
  const high = await card('高壓電力 二段式時間電價');
  fireEvent.click(
    within(high).getByRole('button', { name: '刪除 2099/01/01 版本' }),
  );
  await answerConfirm(true);
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].url).toBe(
    '/api/tariff-plans/high-two/rate-versions/high-two%402099-01-01?revision=3',
  );
  const low = await card('低壓電力 非時間電價');
  expect(
    within(low).getByRole<HTMLButtonElement>('button', {
      name: '刪除 2000/01/01 版本',
    }).disabled,
  ).toBe(true);
});

it('是能源管理電表、水表之後的分頁', async () => {
  open();
  const pages = await screen.findByRole('navigation', { name: '能源管理頁面' });
  const links = within(pages).getAllByRole('link');
  expect(links.map(({ textContent }) => textContent)).toEqual([
    '電表',
    '水表',
    '費率',
  ]);
  expect(links[2].getAttribute('aria-current')).toBe('page');
});

it('右側只顯示左側選取的方案；編輯中換方案先詢問', async () => {
  open();
  const high = await card('高壓電力 二段式時間電價');
  expect(screen.getAllByRole('region')).toEqual([high]);
  fireEvent.click(within(high).getByRole('button', { name: '新增版本' }));

  const low = screen.getByRole('button', { name: '低壓電力 非時間電價' });
  fireEvent.click(low);
  await answerConfirm(false);
  expect(within(high).getByRole('button', { name: '儲存版本' })).toBeTruthy();

  fireEvent.click(low);
  await answerConfirm(true);
  expect(
    await screen.findByRole('region', { name: '低壓電力 非時間電價' }),
  ).toBeTruthy();
  expect(low.getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByRole('button', { name: '儲存版本' })).toBeNull();
});
