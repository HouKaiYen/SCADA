// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createQueryClient } from '@/shared/api';
import { builtVersion } from '../model/rate-fixtures';
import { billOf, plans, usesOf } from '../model/tariffs';
import { waterBillOf, waterPlans } from '../model/water-tariffs';
import { loadPeriodCharge } from './period-charge';

const at = (path: string) => new URL(path, window.location.href).href;
/** 每個月 1 日 10:00 一筆用量；5 月沒有保存用量 */
const usageOf = (month: string) => ({
  billingId: 'main',
  name: '總表',
  to: new Date(2026, Number(month.slice(5)), 0, 23, 59, 59).toISOString(),
  hours: [
    {
      at: new Date(2026, Number(month.slice(5)) - 1, 1, 10).toISOString(),
      usage: month === '2026-05' ? null : Number(month.slice(5)) * 100,
      maxKw: null,
    },
  ],
  maxDemand: null,
});
let settings: Record<string, unknown>;
let contractKw: number | null;
const server = setupServer(
  http.get(at('/api/tariff-settings/:kind'), () => HttpResponse.json(settings)),
  http.get(at('/api/tariff-plans'), () =>
    HttpResponse.json(
      [...plans, ...waterPlans].map(({ id }) => ({
        id,
        revision: 0,
        versions: [builtVersion(id)],
      })),
    ),
  ),
  http.get(at('/api/energy/demand-shedding/settings'), () =>
    HttpResponse.json({ contractKw }),
  ),
  http.get(at('/api/billing-usages/:kind'), ({ request }) =>
    HttpResponse.json(
      usageOf(new URL(request.url).searchParams.get('month') ?? ''),
    ),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const setUp = (patch: Record<string, unknown> = {}) => {
  contractKw = 100;
  settings = {
    revision: 1,
    billingId: 'main',
    effectiveBillingId: 'main',
    caliber: 25,
    shownPlanIds: ['lamp-std-two', 'lamp-flat'],
    ...patch,
  };
  return createQueryClient();
};
const electric = (month: string) => {
  const usage = usageOf(month);
  return billOf(
    plans.find(({ id }) => id === 'lamp-flat')!,
    [builtVersion('lamp-flat')],
    usesOf(usage.hours),
    100,
    Date.parse(usage.to),
  ).total;
};

it('月報採能源管理頁顯示的第一個方案，金額相同', async () => {
  const client = setUp();
  expect(await loadPeriodCharge(client, 'electric', ['2026-11'])).toEqual({
    planName: '表燈（住商） 營業用（累進）',
    total: electric('2026-11'),
    months: 1,
    withoutContract: false,
  });
});

it('年報為各月試算的加總，沒有用量的月份不計', async () => {
  const client = setUp();
  const charge = await loadPeriodCharge(client, 'electric', [
    '2026-04',
    '2026-05',
    '2026-06',
  ]);
  expect(charge?.months).toBe(2);
  expect(charge?.total).toBeCloseTo(
    electric('2026-04') + electric('2026-06'),
    6,
  );
});

it('水費依設定的口徑試算', async () => {
  const client = setUp({ shownPlanIds: ['tpe'] });
  const usage = usageOf('2026-11');
  const plan = waterPlans.find(({ id }) => id === 'tpe')!;
  expect(await loadPeriodCharge(client, 'water', ['2026-11'])).toEqual({
    planName: `${plan.group} ${plan.name}`,
    total: waterBillOf(
      plan,
      [builtVersion('tpe')],
      usesOf(usage.hours),
      25,
      Date.parse(usage.to),
    ).total,
    months: 1,
    withoutContract: false,
  });
});

it('沒有契約容量時標示；沒有計費表或用量時不試算', async () => {
  const client = setUp();
  contractKw = null;
  expect(
    (await loadPeriodCharge(client, 'electric', ['2026-11']))?.withoutContract,
  ).toBe(true);
  expect(await loadPeriodCharge(setUp(), 'electric', ['2026-05'])).toBeNull();
  expect(
    await loadPeriodCharge(
      setUp({ billingId: null, effectiveBillingId: null }),
      'electric',
      ['2026-11'],
    ),
  ).toBeNull();
});
